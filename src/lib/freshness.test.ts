import { msUntilHour, scriptHash } from './freshness';

it('reads the script hash from the page', () => {
  expect(scriptHash('<script type="module" src="/buss/assets/index-C7IzvFYU.js"></script>')).toBe('C7IzvFYU');
  expect(scriptHash('<p>none</p>')).toBeNull();
});

it('counts time to the next nightly reload', () => {
  const now = new Date(2026, 11, 10, 3, 30);
  expect(msUntilHour(now, 4)).toBe(30 * 60_000);
  expect(msUntilHour(new Date(2026, 11, 10, 4, 0), 4)).toBe(24 * 60 * 60_000);
});
