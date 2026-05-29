import { describe, it, expect } from 'vitest';
import { parseDays } from './auth.service';

describe('parseDays', () => {
  it('parses days', () => expect(parseDays('7d')).toBe(7));
  it('parses hours rounded up to days', () => expect(parseDays('48h')).toBe(2));
  it('parses minutes rounded up to days', () => expect(parseDays('30m')).toBe(1));
  it('falls back to 7 on unknown format', () => expect(parseDays('weird')).toBe(7));
});
