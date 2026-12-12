// Departure helpers for the boards and the stop view.
import type { Departure } from './entur';

// The full view of one stop closes by itself, so the iPad goes back to the boards.
export const STOP_AUTO_CLOSE_MS = 2 * 60_000;
// How many departures the full view asks for.
export const STOP_FULL_COUNT = 40;

export type Side = { key: string; title: string; departures: Departure[] };

/** "Mot Tjuvholmen, Helsfyr": the most common destinations, in order of the next bus. */
function sideTitle(list: Departure[]): string {
  const names: string[] = [];
  for (const d of list) if (!names.includes(d.destination)) names.push(d.destination);
  return `Mot ${names.slice(0, 2).join(', ')}`;
}

/**
 * Two boards from one stop: one per side of the street (quay). A stop with one
 * quay is split by destination instead: the first one, and the rest.
 */
export function splitSides(list: Departure[]): Side[] {
  const quays: string[] = [];
  for (const d of list) if (!quays.includes(d.quayId)) quays.push(d.quayId);
  let groups: Departure[][];
  if (quays.length >= 2) {
    groups = [list.filter((d) => d.quayId === quays[0]), list.filter((d) => d.quayId !== quays[0])];
  } else {
    const first = list[0]?.destination;
    groups = [list.filter((d) => d.destination === first), list.filter((d) => d.destination !== first)];
  }
  return groups
    .filter((g) => g.length > 0)
    .map((g, i) => ({ key: `${i}-${g[0].quayId}`, title: sideTitle(g), departures: g }));
}

export const isAirportBus = (d: Departure) => /^FB/i.test(d.line);

export function pinAirport(list: Departure[], count = 2): Departure[] {
  const airport = list.filter(isAirportBus).slice(0, count);
  return [...airport, ...list.filter((d) => !airport.includes(d))];
}

/** Minutes late against the timetable, rounded down; 0 when on time or early. */
export function delayMinutes(d: Pick<Departure, 'aimed' | 'expected' | 'cancelled'>): number {
  if (d.cancelled) return 0;
  return Math.max(0, Math.floor((d.expected.getTime() - d.aimed.getTime()) / 60_000));
}

/** Late enough to mark on the board. */
export const DELAY_SHOWN_MIN = 2;

export type Reach = {
  /** Departures you cannot walk to in time. */
  missed: Set<string>;
  /** The next one you can reach, and the whole minutes left before you must go. */
  next: { id: string; leaveIn: number } | null;
};

/** Which buses you can still reach with the walk to the stop. */
export function reach(list: Departure[], walkMinutes: number | undefined, now: Date): Reach {
  const missed = new Set<string>();
  if (walkMinutes === undefined) return { missed, next: null };
  let next: Reach['next'] = null;
  for (const d of list) {
    if (d.cancelled) continue;
    const spare = (d.expected.getTime() - now.getTime()) / 60_000 - walkMinutes;
    if (spare < 0) missed.add(d.id);
    else if (!next) next = { id: d.id, leaveIn: Math.floor(spare) };
  }
  return { missed, next };
}

/** "Gå nå" or "Gå om 3 min". */
export function leaveText(minutes: number): string {
  return minutes < 1 ? 'Gå nå' : `Gå om ${minutes} min`;
}

/** Evening and night, when the last bus matters: 22:00 to 04:00. */
export function isLate(now: Date): boolean {
  const h = now.getHours();
  return h >= 22 || h < 4;
}
