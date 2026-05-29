import { config } from '../config';
import { AppError, type ErrorCode } from '../errors';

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

const FORWARDABLE: ReadonlySet<string> = new Set([
  'PRODUCT_NOT_FOUND',
  'PRODUCT_INACTIVE',
  'INSUFFICIENT_STOCK',
  'PROMO_CODE_INVALID',
  'PROMO_CODE_MIN_AMOUNT',
  'VALIDATION_ERROR',
]);

async function post<T>(pathname: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${config.catalogUrl}${pathname}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': config.internalToken },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AppError('INTERNAL_ERROR', 'catalog-service is unavailable');
  }

  if (res.ok) {
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  type CatalogError = { error_code?: string; message?: string; details?: unknown };
  let errBody: CatalogError | null;
  try {
    errBody = (await res.json()) as CatalogError;
  } catch {
    errBody = null;
  }

  const code = errBody?.error_code;
  if (code && FORWARDABLE.has(code)) {
    throw new AppError(code as ErrorCode, errBody?.message ?? 'catalog error', errBody?.details ?? null);
  }
  throw new AppError('INTERNAL_ERROR', `catalog error (HTTP ${res.status})`);
}

export function reserve(items: ReserveItem[], promoCode: string | null): Promise<ReservationResult> {
  return post<ReservationResult>('/internal/reservations', { items, promo_code: promoCode });
}

export function reprice(
  releaseItems: ReserveItem[],
  reserveItems: ReserveItem[],
  promoCodeId: string | null
): Promise<ReservationResult> {
  return post<ReservationResult>('/internal/repricings', {
    release_items: releaseItems,
    reserve_items: reserveItems,
    promo_code_id: promoCodeId,
  });
}

export function release(items: ReserveItem[], promoCodeId: string | null): Promise<void> {
  return post<void>('/internal/releases', { items, promo_code_id: promoCodeId });
}
