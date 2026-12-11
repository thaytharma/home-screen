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

const cache = new Map<number, Map<string, Holiday>>();

/** All holidays of a year, by date. */
export function holidaysOf(year: number): Map<string, Holiday> {
  const hit = cache.get(year);
  if (hit) return hit;
  const e = easter(year);
  const day = (key: string, name: string, icon: IconName, red = true): [string, Holiday] => [key, { name, red, icon }];
  const list = new Map<string, Holiday>([
    day(`${year}-01-01`, 'Første nyttårsdag', 'sparkles'),
    day(addDays(e, -7), 'Palmesøndag', 'egg'),
    day(addDays(e, -3), 'Skjærtorsdag', 'egg'),
    day(addDays(e, -2), 'Langfredag', 'egg'),
    day(e, 'Første påskedag', 'egg'),
    day(addDays(e, 1), 'Andre påskedag', 'egg'),
    day(`${year}-05-01`, 'Arbeidernes dag', 'hammer'),
    day(`${year}-05-17`, 'Grunnlovsdag', 'flag'),
    day(addDays(e, 39), 'Kristi himmelfartsdag', 'church'),
    day(addDays(e, 49), 'Første pinsedag', 'bird'),
    day(addDays(e, 50), 'Andre pinsedag', 'bird'),
    day(`${year}-12-24`, 'Julaften', 'tree-pine', false),
    day(`${year}-12-25`, 'Første juledag', 'tree-pine'),
    day(`${year}-12-26`, 'Andre juledag', 'tree-pine'),
    day(`${year}-12-31`, 'Nyttårsaften', 'party-popper', false),
  ]);
  cache.set(year, list);
  return list;
}

export function holidayOn(key: string): Holiday | null {
  return holidaysOf(Number(key.slice(0, 4))).get(key) ?? null;
}
