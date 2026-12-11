import { addDays } from './calendar';
import type { IconName } from './icons';

// Norwegian public holidays (red days), and two special days that are not red.
// Calculated here: Easter by the Gregorian rule, the rest are fixed or follow Easter.

export type Holiday = { name: string; red: boolean; icon: IconName };

/** Easter Sunday of a year, as YYYY-MM-DD (anonymous Gregorian algorithm). */
export function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// Every red day (day off) has the same icon.
const OFF: IconName = 'calendar-star';

const cache = new Map<number, Map<string, Holiday>>();

/** All holidays of a year, by date. */
export function holidaysOf(year: number): Map<string, Holiday> {
  const hit = cache.get(year);
  if (hit) return hit;
  const e = easter(year);
  const red = (key: string, name: string): [string, Holiday] => [key, { name, red: true, icon: OFF }];
  const other = (key: string, name: string, icon: IconName): [string, Holiday] => [key, { name, red: false, icon }];
  const list = new Map<string, Holiday>();
  // Two holidays on one date (17 May and Andre pinsedag in 2027): one entry with both names.
  for (const [key, h] of [
    red(`${year}-01-01`, 'Første nyttårsdag'),
    red(addDays(e, -7), 'Palmesøndag'),
    red(addDays(e, -3), 'Skjærtorsdag'),
    red(addDays(e, -2), 'Langfredag'),
    red(e, 'Første påskedag'),
    red(addDays(e, 1), 'Andre påskedag'),
    red(`${year}-05-01`, 'Arbeidernes dag'),
    red(`${year}-05-17`, 'Grunnlovsdag'),
    red(addDays(e, 39), 'Kristi himmelfartsdag'),
    red(addDays(e, 49), 'Første pinsedag'),
    red(addDays(e, 50), 'Andre pinsedag'),
    other(`${year}-12-24`, 'Julaften', 'tree-pine'),
    red(`${year}-12-25`, 'Første juledag'),
    red(`${year}-12-26`, 'Andre juledag'),
    other(`${year}-12-31`, 'Nyttårsaften', 'party-popper'),
  ]) {
    const had = list.get(key);
    list.set(
      key,
      had ? { name: `${had.name} · ${h.name}`, red: had.red || h.red, icon: had.red ? had.icon : h.icon } : h,
    );
  }
  cache.set(year, list);
  return list;
}

export function holidayOn(key: string): Holiday | null {
  return holidaysOf(Number(key.slice(0, 4))).get(key) ?? null;
}
