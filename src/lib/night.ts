// Night mode for the wall iPad.

const osloHour = new Intl.DateTimeFormat('nb-NO', { hour: 'numeric', hour12: false, timeZone: 'Europe/Oslo' });

// Night mode from 22 to 08: a black layer dims the page 95%, so the iPad does
// not light up the hallway. Safari cannot change the backlight itself.
export const NIGHT = { from: 22, to: 8 };
// It only comes on after this long with no touch, mouse, key or scroll, so it never
// dims the page while someone uses it.
export const NIGHT_IDLE_MS = 120_000;

export function isNight(now: Date): boolean {
  const hour = Number(osloHour.format(now)) % 24;
  return hour >= NIGHT.from || hour < NIGHT.to;
}
