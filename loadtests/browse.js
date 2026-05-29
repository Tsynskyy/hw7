import http from 'k6/http';
import { check, sleep } from 'k6';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.1.0/index.js';

const AUTH = __ENV.AUTH_URL || 'http://localhost:3210';
const CATALOG = __ENV.CATALOG_URL || 'http://localhost:3220';
const VUS = Number(__ENV.VUS || 10);
const DURATION = __ENV.DURATION || '30s';

export const options = {
  scenarios: {
    browse: { executor: 'constant-vus', vus: VUS, duration: DURATION },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    checks: ['rate>0.99'],
  },
};

function uniq(prefix) {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
}

function jsonHeaders(token) {
  const h = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

export function setup() {
  const sellerEmail = `${uniq('seller')}@example.com`;
  const reg = http.post(
    `${AUTH}/auth/register`,
    JSON.stringify({ email: sellerEmail, password: 'password123', role: 'SELLER' }),
    { headers: jsonHeaders() }
  );
  const sellerToken = reg.json('access_token');

  const productIds = [];
  for (let i = 0; i < 5; i++) {
    const res = http.post(
      `${CATALOG}/products`,
      JSON.stringify({ name: `LoadItem ${i}`, price: 9.99 + i, stock: 1000000, category: 'load', status: 'ACTIVE' }),
      { headers: jsonHeaders(sellerToken) }
    );
    if (res.status === 201) productIds.push(res.json('id'));
  }

  const userEmail = `${uniq('user')}@example.com`;
  const ureg = http.post(
    `${AUTH}/auth/register`,
    JSON.stringify({ email: userEmail, password: 'password123', role: 'USER' }),
    { headers: jsonHeaders() }
  );
  return { userToken: ureg.json('access_token'), productIds };
}

export default function (data) {
  const auth = { headers: jsonHeaders(data.userToken) };

  const list = http.get(`${CATALOG}/products?page=0&size=20`, { ...auth, tags: { name: 'listProducts' } });
  check(list, { 'list products 200': (r) => r.status === 200 });

  if (data.productIds.length) {
    const id = data.productIds[Math.floor(Math.random() * data.productIds.length)];
    const get = http.get(`${CATALOG}/products/${id}`, { ...auth, tags: { name: 'getProduct' } });
    check(get, { 'get product 200': (r) => r.status === 200 });
  }

  sleep(0.1);
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data, { indent: ' ', enableColors: true }),
    '/scripts/summary.json': JSON.stringify(data, null, 2),
  };
}
