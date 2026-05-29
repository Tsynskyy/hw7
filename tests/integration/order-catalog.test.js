import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ORDER, api, register, createProduct, getStock, cleanup, closePools } from '../helpers.js';


describe('order -> catalog integration', () => {
  let sellerToken;
  const created = { orderIds: [], productIds: [] };

  beforeAll(async () => {
    const seller = await register('SELLER');
    sellerToken = seller.token;
    expect(sellerToken).toBeTruthy();
  });

  afterAll(async () => {
    await cleanup(created);
    await closePools();
  });

  it('reserves stock in catalog_db when an order is created', async () => {
    const prod = await createProduct(sellerToken, { stock: 50, price: 10 });
    expect(prod.status).toBe(201);
    const productId = prod.body.id;
    created.productIds.push(productId);

    const user = await register('USER');

    const order = await api('POST', `${ORDER}/orders`, {
      token: user.token,
      body: { items: [{ product_id: productId, quantity: 3 }] },
    });
    expect(order.status).toBe(201);
    created.orderIds.push(order.body.id);

    expect(order.body.items).toHaveLength(1);
    expect(order.body.items[0].quantity).toBe(3);
    expect(order.body.total_amount).toBe(30);

    expect(await getStock(productId)).toBe(47);
  });

  it('returns 409 INSUFFICIENT_STOCK and leaves stock unchanged', async () => {
    const prod = await createProduct(sellerToken, { stock: 2, price: 10 });
    const productId = prod.body.id;
    created.productIds.push(productId);

    const user = await register('USER');
    const order = await api('POST', `${ORDER}/orders`, {
      token: user.token,
      body: { items: [{ product_id: productId, quantity: 5 }] },
    });

    expect(order.status).toBe(409);
    expect(order.body.error_code).toBe('INSUFFICIENT_STOCK');
    expect(await getStock(productId)).toBe(2);
  });
});
