import { describe, it, expect } from 'vitest';
import { calcDiscount, isPromoValid, type PromoRow } from './reservation.service';

function promo(overrides: Partial<PromoRow> = {}): PromoRow {
  return {
    id: 'p1',
    discount_type: 'PERCENTAGE',
    discount_value: '10',
    min_order_amount: '0',
    max_uses: 100,
    current_uses: 0,
    valid_from: new Date(Date.now() - 3_600_000),
    valid_until: new Date(Date.now() + 3_600_000),
    active: true,
    ...overrides,
  };
}

describe('calcDiscount', () => {
  it('percentage discount', () => {
    expect(calcDiscount(promo({ discount_type: 'PERCENTAGE', discount_value: '10' }), 100)).toBe(10);
  });
  it('percentage is capped at 70%', () => {
    expect(calcDiscount(promo({ discount_type: 'PERCENTAGE', discount_value: '90' }), 100)).toBe(70);
  });
  it('fixed amount below total', () => {
    expect(calcDiscount(promo({ discount_type: 'FIXED_AMOUNT', discount_value: '15' }), 100)).toBe(15);
  });
  it('fixed amount is capped at total', () => {
    expect(calcDiscount(promo({ discount_type: 'FIXED_AMOUNT', discount_value: '150' }), 100)).toBe(100);
  });
});

describe('isPromoValid', () => {
  it('valid promo', () => expect(isPromoValid(promo())).toBe(true));
  it('inactive promo', () => expect(isPromoValid(promo({ active: false }))).toBe(false));
  it('exhausted promo', () => expect(isPromoValid(promo({ current_uses: 100, max_uses: 100 }))).toBe(false));
  it('expired promo', () => expect(isPromoValid(promo({ valid_until: new Date(Date.now() - 1000) }))).toBe(false));
  it('not yet valid promo', () => expect(isPromoValid(promo({ valid_from: new Date(Date.now() + 3_600_000) }))).toBe(false));
});
