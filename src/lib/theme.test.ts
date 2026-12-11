import { describe, expect, it } from 'vitest';
import { themeAt } from './theme';

// Oslo is UTC+1 in December, UTC+2 in July.
describe('themeAt', () => {
  it('is light from 09:00 to 19:59 in Oslo', () => {
    expect(themeAt(new Date('2026-12-12T07:59:00Z'))).toBe('dark');
    expect(themeAt(new Date('2026-12-12T08:00:00Z'))).toBe('light');
    expect(themeAt(new Date('2026-12-12T18:59:00Z'))).toBe('light');
    expect(themeAt(new Date('2026-12-12T19:00:00Z'))).toBe('dark');
  });

  it('follows summer time', () => {
    expect(themeAt(new Date('2026-07-01T07:00:00Z'))).toBe('light');
    expect(themeAt(new Date('2026-07-01T18:00:00Z'))).toBe('dark');
  });
});
