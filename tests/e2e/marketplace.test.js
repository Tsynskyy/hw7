import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { AUTH, CATALOG, ORDER, api, register, createProduct, getStock, cleanup, closePools, orderDb } from '../helpers.js';


describe('marketplace E2E', () => {
  const created = { orderIds: [], productIds: [] };

  afterAll(async () => {
    await cleanup(created);
    await closePools();
  });

  it('register -> create product -> create order -> verify -> cancel restores stock', async () => {
    const seller = await register('SELLER');
    expect(seller.res.status).toBe(201);

    const prod = await createProduct(seller.token, { stock: 10, price: 100, category: 'books' });
    expect(prod.status).toBe(201);
    const productId = prod.body.id;
    created.productIds.push(productId);

    const user = await register('USER');

    const order = await api('POST', `${ORDER}/orders`, {
      token: user.token,
      body: { items: [{ product_id: productId, quantity: 2 }] },
    });
    expect(order.status).toBe(201);
    const orderId = order.body.id;
    created.orderIds.push(orderId);

    expect(typeof order.body.id).toBe('string');
    expect(order.body.status).toBe('CREATED');
    expect(order.body.total_amount).toBe(200);
    expect(order.body.items[0].price_at_order).toBe(100);

    const got = await api('GET', `${ORDER}/orders/${orderId}`, { token: user.token });
    expect(got.status).toBe(200);
    expect(got.body.id).toBe(orderId);

    const dbOrder = await orderDb.query('SELECT status FROM orders WHERE id = $1', [orderId]);
    expect(dbOrder.rows[0].status).toBe('CREATED');
    expect(await getStock(productId)).toBe(8);

    const cancel = await api('POST', `${ORDER}/orders/${orderId}/cancel`, { token: user.token });
    expect(cancel.status).toBe(200);
    expect(cancel.body.status).toBe('CANCELED');
    expect(await getStock(productId)).toBe(10);
  });

  it('USER cannot create products (403 ACCESS_DENIED)', async () => {
    const user = await register('USER');
    const res = await createProduct(user.token);
    expect(res.status).toBe(403);
    expect(res.body.error_code).toBe('ACCESS_DENIED');
  });

  it('rejects an order for a non-existent product (404 PRODUCT_NOT_FOUND)', async () => {
    const user = await register('USER');
    const res = await api('POST', `${ORDER}/orders`, {
      token: user.token,
      body: { items: [{ product_id: '00000000-0000-0000-0000-000000000000', quantity: 1 }] },
    });
    expect(res.status).toBe(404);
    expect(res.body.error_code).toBe('PRODUCT_NOT_FOUND');
  });

  it('login right after register returns a working token (no refresh-token collision)', async () => {
    const seller = await register('SELLER');
    expect(seller.res.status).toBe(201);

    const login = await api('POST', `${AUTH}/auth/login`, {
      body: { email: seller.email, password: 'password123' },
    });
    expect(login.status).toBe(200);
    expect(typeof login.body.access_token).toBe('string');
    expect(login.body.access_token).not.toBe(seller.token);

    const prod = await createProduct(login.body.access_token);
    expect(prod.status).toBe(201);
    created.productIds.push(prod.body.id);
  });
});
