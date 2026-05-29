import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import { AppError } from '../errors';

export interface ReserveItem {
  product_id: string;
  quantity: number;
}
export interface PricedItem {
  product_id: string;
  quantity: number;
  price_at_order: number;
}
export interface ReservationResult {
  items: PricedItem[];
  total_amount: number;
  discount_amount: number;
  promo_code_id: string | null;
}

interface ProductSnapshot {
  price: number;
  stock: number;
}
export interface PromoRow {
  id: string;
  discount_type: 'PERCENTAGE' | 'FIXED_AMOUNT';
  discount_value: string;
  min_order_amount: string;
  max_uses: number;
  current_uses: number;
  valid_from: Date;
  valid_until: Date;
  active: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function validateAndLockProducts(items: ReserveItem[], client: PoolClient): Promise<Map<string, ProductSnapshot>> {
  const ids = [...new Set(items.map((i) => i.product_id))];
  const res = await client.query<{ id: string; status: string; price: string; stock: number }>(
    `SELECT id, status, price, stock FROM products WHERE id = ANY($1) FOR UPDATE`,
    [ids]
  );
  const byId = new Map(res.rows.map((r) => [r.id, r]));

  for (const item of items) {
    const product = byId.get(item.product_id);
    if (!product) throw new AppError('PRODUCT_NOT_FOUND', `Product ${item.product_id} not found`);
    if (product.status !== 'ACTIVE') throw new AppError('PRODUCT_INACTIVE', `Product ${item.product_id} is not active`);
  }

  const needed = new Map<string, number>();
  for (const item of items) needed.set(item.product_id, (needed.get(item.product_id) ?? 0) + item.quantity);

  const stockErrors: Array<{ product_id: string; requested: number; available: number }> = [];
  for (const [productId, qty] of needed) {
    const product = byId.get(productId)!;
    if (product.stock < qty) stockErrors.push({ product_id: productId, requested: qty, available: product.stock });
  }
  if (stockErrors.length)
    throw new AppError('INSUFFICIENT_STOCK', 'Insufficient stock for one or more products', { items: stockErrors });

  return new Map(res.rows.map((r) => [r.id, { price: parseFloat(r.price), stock: r.stock }]));
}

async function reserveStock(items: ReserveItem[], client: PoolClient): Promise<void> {
  const needed = new Map<string, number>();
  for (const item of items) needed.set(item.product_id, (needed.get(item.product_id) ?? 0) + item.quantity);
  for (const [productId, qty] of needed)
    await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [qty, productId]);
}

async function returnStock(items: ReserveItem[], client: PoolClient): Promise<void> {
  const back = new Map<string, number>();
  for (const item of items) back.set(item.product_id, (back.get(item.product_id) ?? 0) + item.quantity);
  for (const [productId, qty] of back)
    await client.query('UPDATE products SET stock = stock + $1 WHERE id = $2', [qty, productId]);
}

export function isPromoValid(promo: PromoRow): boolean {
  const now = new Date();
  return promo.active && promo.current_uses < promo.max_uses && now >= promo.valid_from && now <= promo.valid_until;
}

export function calcDiscount(promo: PromoRow, totalAmount: number): number {
  const value = parseFloat(promo.discount_value);
  if (promo.discount_type === 'PERCENTAGE') return Math.round(totalAmount * Math.min(value, 70)) / 100;
  return Math.min(value, totalAmount);
}

function pricedItems(items: ReserveItem[], products: Map<string, ProductSnapshot>): PricedItem[] {
  return items.map((i) => ({
    product_id: i.product_id,
    quantity: i.quantity,
    price_at_order: products.get(i.product_id)!.price,
  }));
}

export async function reserve(items: ReserveItem[], promoCode?: string | null): Promise<ReservationResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const products = await validateAndLockProducts(items, client);
    await reserveStock(items, client);

    let totalAmount = round2(items.reduce((sum, i) => sum + products.get(i.product_id)!.price * i.quantity, 0));
    let discountAmount = 0;
    let promoCodeId: string | null = null;

    if (promoCode) {
      const res = await client.query<PromoRow>(`SELECT * FROM promo_codes WHERE code = $1 FOR UPDATE`, [promoCode]);
      const promo = res.rows[0];
      if (!promo || !isPromoValid(promo))
        throw new AppError('PROMO_CODE_INVALID', `Promo code "${promoCode}" is invalid, expired, or exhausted`);

      const minAmount = parseFloat(promo.min_order_amount);
      if (totalAmount < minAmount)
        throw new AppError(
          'PROMO_CODE_MIN_AMOUNT',
          `Order total ${totalAmount} is below minimum ${minAmount} for this promo code`
        );

      await client.query('UPDATE promo_codes SET current_uses = current_uses + 1 WHERE id = $1', [promo.id]);
      promoCodeId = promo.id;
      discountAmount = calcDiscount(promo, totalAmount);
      totalAmount = round2(totalAmount - discountAmount);
    }

    await client.query('COMMIT');
    return {
      items: pricedItems(items, products),
      total_amount: totalAmount,
      discount_amount: discountAmount,
      promo_code_id: promoCodeId,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function reprice(
  releaseItems: ReserveItem[],
  reserveItems: ReserveItem[],
  promoCodeId?: string | null
): Promise<ReservationResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await returnStock(releaseItems, client);
    const products = await validateAndLockProducts(reserveItems, client);
    await reserveStock(reserveItems, client);

    let totalAmount = round2(reserveItems.reduce((sum, i) => sum + products.get(i.product_id)!.price * i.quantity, 0));
    let discountAmount = 0;
    let resultPromoId: string | null = promoCodeId ?? null;

    if (resultPromoId) {
      const res = await client.query<PromoRow>('SELECT * FROM promo_codes WHERE id = $1 FOR UPDATE', [resultPromoId]);
      const promo = res.rows[0];
      if (!promo || !isPromoValid(promo) || totalAmount < parseFloat(promo.min_order_amount)) {
        if (promo)
          await client.query('UPDATE promo_codes SET current_uses = current_uses - 1 WHERE id = $1', [resultPromoId]);
        resultPromoId = null;
      } else {
        discountAmount = calcDiscount(promo, totalAmount);
        totalAmount = round2(totalAmount - discountAmount);
      }
    }

    await client.query('COMMIT');
    return {
      items: pricedItems(reserveItems, products),
      total_amount: totalAmount,
      discount_amount: discountAmount,
      promo_code_id: resultPromoId,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function release(items: ReserveItem[], promoCodeId?: string | null): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await returnStock(items, client);
    if (promoCodeId)
      await client.query('UPDATE promo_codes SET current_uses = current_uses - 1 WHERE id = $1', [promoCodeId]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
