import { describe, it, expect, vi, afterEach } from 'vitest';
import { reserve } from './catalog.client';

afterEach(() => vi.unstubAllGlobals());

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  );
}

describe('catalog client error mapping', () => {
  it('forwards a known catalog error code with its status', async () => {
    mockFetch(404, { error_code: 'PRODUCT_NOT_FOUND', message: 'not found' });
    await expect(reserve([{ product_id: 'x', quantity: 1 }], null)).rejects.toMatchObject({
      errorCode: 'PRODUCT_NOT_FOUND',
      statusCode: 404,
    });
  });

  it('maps an unknown catalog error code to INTERNAL_ERROR', async () => {
    mockFetch(418, { error_code: 'WEIRD', message: 'teapot' });
    await expect(reserve([{ product_id: 'x', quantity: 1 }], null)).rejects.toMatchObject({
      errorCode: 'INTERNAL_ERROR',
    });
  });

  it('returns the parsed body on success', async () => {
    const payload = { items: [], total_amount: 0, discount_amount: 0, promo_code_id: null };
    mockFetch(200, payload);
    await expect(reserve([], null)).resolves.toEqual(payload);
  });

  it('maps a network failure to INTERNAL_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      })
    );
    await expect(reserve([], null)).rejects.toMatchObject({ errorCode: 'INTERNAL_ERROR' });
  });
});
