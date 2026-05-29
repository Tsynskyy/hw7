import pg from 'pg';

export const AUTH = process.env.AUTH_URL || 'http://localhost:3210';
export const CATALOG = process.env.CATALOG_URL || 'http://localhost:3220';
export const ORDER = process.env.ORDER_URL || 'http://localhost:3230';

const dbConf = (database) => ({
  host: process.env.PGHOST || 'localhost',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || 'postgres',
  database,
});

export const catalogDb = new pg.Pool(dbConf('catalog_db'));
export const orderDb = new pg.Pool(dbConf('order_db'));

export function uniq(prefix) {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e9)}`;
}

export async function api(method, url, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }
  return { status: res.status, body: json };
}

export async function register(role) {
  const email = `${uniq(role.toLowerCase())}@example.com`;
  const res = await api('POST', `${AUTH}/auth/register`, { body: { email, password: 'password123', role } });
  return { email, token: res.body?.access_token, res };
}

export async function createProduct(token, overrides = {}) {
  const body = { name: uniq('Product'), price: 19.99, stock: 50, category: 'test', status: 'ACTIVE', ...overrides };
  return api('POST', `${CATALOG}/products`, { token, body });
}

export async function getStock(productId) {
  const r = await catalogDb.query('SELECT stock FROM products WHERE id = $1', [productId]);
  return r.rows[0]?.stock ?? null;
}

export async function cleanup({ orderIds = [], productIds = [] } = {}) {
  for (const id of orderIds) {
    await orderDb.query('DELETE FROM order_items WHERE order_id = $1', [id]).catch(() => {});
    await orderDb.query('DELETE FROM orders WHERE id = $1', [id]).catch(() => {});
  }
  for (const id of productIds) {
    await catalogDb.query('DELETE FROM products WHERE id = $1', [id]).catch(() => {});
  }
}

export async function closePools() {
  await catalogDb.end().catch(() => {});
  await orderDb.end().catch(() => {});
}
