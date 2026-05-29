import type { PoolClient } from 'pg';
import { config } from '../config';
import { pool } from '../db/pool';
import { AppError } from '../errors';
import type { components } from '../generated/api';
import * as catalog from '../clients/catalog.client';

type OrderResponse = components['schemas']['OrderResponse'];
type OrderItemResponse = components['schemas']['OrderItemResponse'];
type OrderItem = components['schemas']['OrderItem'];
type OrderStatus = components['schemas']['OrderStatus'];

interface OrderRow {
  id: string;
  user_id: string;
  status: OrderStatus;
  promo_code_id: string | null;
  total_amount: string;
  discount_amount: string;
  created_at: Date;
  updated_at: Date;
}
interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  price_at_order: string;
}

function rowToItem(row: OrderItemRow): OrderItemResponse {
  return { id: row.id, product_id: row.product_id, quantity: row.quantity, price_at_order: parseFloat(row.price_at_order) };
}

function rowToOrder(row: OrderRow, items: OrderItemRow[]): OrderResponse {
  return {
    id: row.id,
    user_id: row.user_id,
    status: row.status,
    promo_code_id: row.promo_code_id ?? null,
    total_amount: parseFloat(row.total_amount),
    discount_amount: parseFloat(row.discount_amount),
    items: items.map(rowToItem),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

async function assertRateLimit(userId: string, opType: 'CREATE_ORDER' | 'UPDATE_ORDER'): Promise<void> {
  const res = await pool.query<{ created_at: Date }>(
    `SELECT created_at FROM user_operations WHERE user_id = $1 AND operation_type = $2 ORDER BY created_at DESC LIMIT 1`,
    [userId, opType]
  );
  if (res.rows[0]) {
    const elapsed = (Date.now() - res.rows[0].created_at.getTime()) / 1000 / 60;
    if (elapsed < config.orderRateLimitMinutes) {
      throw new AppError(
        'ORDER_LIMIT_EXCEEDED',
        `Too many requests. Try again in ${Math.ceil(config.orderRateLimitMinutes - elapsed)} minute(s).`
      );
    }
  }
}

async function loadOrderRow(orderId: string): Promise<OrderRow> {
  const res = await pool.query<OrderRow>('SELECT * FROM orders WHERE id = $1', [orderId]);
  if (!res.rows[0]) throw new AppError('ORDER_NOT_FOUND', `Order ${orderId} not found`);
  return res.rows[0];
}

async function loadItems(orderId: string): Promise<OrderItemRow[]> {
  const res = await pool.query<OrderItemRow>('SELECT * FROM order_items WHERE order_id = $1', [orderId]);
  return res.rows;
}

function toReserveItems(items: Array<{ product_id: string; quantity: number }>): catalog.ReserveItem[] {
  return items.map((i) => ({ product_id: i.product_id, quantity: i.quantity }));
}

async function insertItems(orderId: string, items: catalog.PricedItem[], client: PoolClient): Promise<OrderItemRow[]> {
  const rows: OrderItemRow[] = [];
  for (const item of items) {
    const res = await client.query<OrderItemRow>(
      `INSERT INTO order_items (order_id, product_id, quantity, price_at_order) VALUES ($1, $2, $3, $4) RETURNING *`,
      [orderId, item.product_id, item.quantity, item.price_at_order]
    );
    rows.push(res.rows[0]!);
  }
  return rows;
}

function assertOwnership(order: OrderRow, requesterId: string, requesterRole: string): void {
  if (requesterRole !== 'ADMIN' && order.user_id !== requesterId)
    throw new AppError('ORDER_OWNERSHIP_VIOLATION', 'This order belongs to another user');
}

async function withCompensatedTx<T>(
  work: (client: PoolClient) => Promise<T>,
  compensate: () => Promise<unknown>,
  label: string
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    await compensate().catch((e) => console.error(`compensation (${label}) failed:`, e));
    throw err;
  } finally {
    client.release();
  }
}

export async function createOrder(userId: string, items: OrderItem[], promoCode?: string | null): Promise<OrderResponse> {
  await assertRateLimit(userId, 'CREATE_ORDER');

  const active = await pool.query(
    `SELECT id FROM orders WHERE user_id = $1 AND status IN ('CREATED', 'PAYMENT_PENDING') LIMIT 1`,
    [userId]
  );
  if (active.rows[0]) throw new AppError('ORDER_HAS_ACTIVE', 'You already have an active order');

  const reserveItems = toReserveItems(items);
  const reservation = await catalog.reserve(reserveItems, promoCode ?? null);

  return withCompensatedTx(
    async (client) => {
      const recheck = await client.query(
        `SELECT id FROM orders WHERE user_id = $1 AND status IN ('CREATED', 'PAYMENT_PENDING') LIMIT 1`,
        [userId]
      );
      if (recheck.rows[0]) throw new AppError('ORDER_HAS_ACTIVE', 'You already have an active order');

      const orderRes = await client.query<OrderRow>(
        `INSERT INTO orders (user_id, status, promo_code_id, total_amount, discount_amount)
         VALUES ($1, 'CREATED', $2, $3, $4) RETURNING *`,
        [userId, reservation.promo_code_id, reservation.total_amount, reservation.discount_amount]
      );
      const order = orderRes.rows[0]!;
      const itemRows = await insertItems(order.id, reservation.items, client);
      await client.query(`INSERT INTO user_operations (user_id, operation_type) VALUES ($1, 'CREATE_ORDER')`, [userId]);
      return rowToOrder(order, itemRows);
    },
    () => catalog.release(reserveItems, reservation.promo_code_id),
    'release'
  );
}

export async function getOrder(orderId: string, requesterId: string, requesterRole: string): Promise<OrderResponse> {
  const order = await loadOrderRow(orderId);
  assertOwnership(order, requesterId, requesterRole);
  const items = await loadItems(orderId);
  return rowToOrder(order, items);
}

export async function updateOrder(
  orderId: string,
  newItems: OrderItem[],
  requesterId: string,
  requesterRole: string
): Promise<OrderResponse> {
  const order = await loadOrderRow(orderId);
  assertOwnership(order, requesterId, requesterRole);
  if (order.status !== 'CREATED')
    throw new AppError('INVALID_STATE_TRANSITION', `Order can only be updated in CREATED state, current: ${order.status}`);
  await assertRateLimit(requesterId, 'UPDATE_ORDER');

  const oldItems = toReserveItems(await loadItems(orderId));
  const reserveNew = toReserveItems(newItems);
  const repriced = await catalog.reprice(oldItems, reserveNew, order.promo_code_id);

  return withCompensatedTx(
    async (client) => {
      await client.query('DELETE FROM order_items WHERE order_id = $1', [orderId]);
      const itemRows = await insertItems(orderId, repriced.items, client);
      const updated = await client.query<OrderRow>(
        `UPDATE orders SET total_amount = $1, discount_amount = $2, promo_code_id = $3 WHERE id = $4 RETURNING *`,
        [repriced.total_amount, repriced.discount_amount, repriced.promo_code_id, orderId]
      );
      await client.query(`INSERT INTO user_operations (user_id, operation_type) VALUES ($1, 'UPDATE_ORDER')`, [requesterId]);
      return rowToOrder(updated.rows[0]!, itemRows);
    },
    () => catalog.reprice(reserveNew, oldItems, order.promo_code_id),
    'reverse reprice'
  );
}

export async function cancelOrder(orderId: string, requesterId: string, requesterRole: string): Promise<OrderResponse> {
  const order = await loadOrderRow(orderId);
  assertOwnership(order, requesterId, requesterRole);
  if (order.status !== 'CREATED' && order.status !== 'PAYMENT_PENDING')
    throw new AppError('INVALID_STATE_TRANSITION', `Cannot cancel order in state: ${order.status}`);

  const items = toReserveItems(await loadItems(orderId));
  await catalog.release(items, order.promo_code_id);

  return withCompensatedTx(
    async (client) => {
      const updated = await client.query<OrderRow>(`UPDATE orders SET status = 'CANCELED' WHERE id = $1 RETURNING *`, [
        orderId,
      ]);
      const itemsRes = await client.query<OrderItemRow>('SELECT * FROM order_items WHERE order_id = $1', [orderId]);
      return rowToOrder(updated.rows[0]!, itemsRes.rows);
    },
    () => catalog.reserve(items, null),
    're-reserve'
  );
}
