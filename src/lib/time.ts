const clock = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' });

export function formatClock(d: Date): string {
  return clock.format(d);
}

// Like the Ruter signs: "nå" under a minute, minutes under 15, then the clock.
export function formatDeparture(expected: Date, now: Date): string {
  const minutes = Math.floor((expected.getTime() - now.getTime()) / 60_000);
  if (minutes < 1) return 'nå';
  if (minutes < 15) return `${minutes} min`;
  return formatClock(expected);
}

export type RollChar = { char: string; prev?: string };

const kind = (t: string) => (/^\d+ min$/.test(t) ? 'min' : /^\d{2}:\d{2}$/.test(t) ? 'clock' : t);

/**
 * Pairs the characters of two times from the right, so "7 min" to "6 min" only changes the 7.
 * Times in another format ("nå", "12:20", "Innstilt") change as one piece.
 */
export function rollChars(prev: string | undefined, next: string): RollChar[] {
  if (prev === undefined || prev === next) return next.split('').map((char) => ({ char }));
  if (kind(prev) !== kind(next)) return [{ char: next, prev }];
  const out: RollChar[] = [];
  for (let i = 1; i <= next.length; i++) {
    const char = next[next.length - i];
    const old = prev[prev.length - i] ?? '';
    out.unshift(old === char ? { char } : { char, prev: old });
  }
  return out;
}

/** "up" when the time grows (6 to 7 min, or a later clock time), else "down". */
export function rollDirection(prev: string, next: string): 'up' | 'down' {
  const value = (t: string) => {
    const clock = /^(\d{2}):(\d{2})$/.exec(t);
    if (clock) return 1000 + Number(clock[1]) * 60 + Number(clock[2]);
    const min = /^(\d+) min$/.exec(t);
    return min ? Number(min[1]) : 0;
  };
  return value(next) > value(prev) ? 'up' : 'down';
}

export function delayMinutes(aimed: Date, expected: Date): number {
  return Math.round((expected.getTime() - aimed.getTime()) / 60_000);
}

const weekday = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', timeZone: 'Europe/Oslo' });
const dayMonth = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', timeZone: 'Europe/Oslo' });
/** "fredag": the weekday at the top of the main screen. */
export const formatWeekday = (d: Date) => weekday.format(d);
/** "11. desember": the date under the weekday. */
export const formatDayMonth = (d: Date) => dayMonth.format(d);
