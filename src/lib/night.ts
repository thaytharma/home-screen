// Night mode for the wall iPad.

const osloHour = new Intl.DateTimeFormat('nb-NO', { hour: 'numeric', hour12: false, timeZone: 'Europe/Oslo' });

// Night mode from 22 to 08: a black layer dims the page 95%, so the iPad does
// not light up the hallway. Safari cannot change the backlight itself.
export const NIGHT = { from: 22, to: 8 };
// A tap dims it only 50% for this long. The page stays the same under it.
export const NIGHT_WAKE_MS = 60_000;

export function isNight(now: Date): boolean {
  const hour = Number(osloHour.format(now)) % 24;
  return hour >= NIGHT.from || hour < NIGHT.to;
}
