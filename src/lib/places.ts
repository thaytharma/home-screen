// Places in the calendar: map points, map tiles, Google Maps links and a push
// to a phone. Map data © OpenStreetMap contributors.
import type { CalendarEvent } from './calendar';

export type Point = { lat: number; lon: number };

const SEARCH = 'https://nominatim.openstreetmap.org/search';
const CACHE_KEY = 'home-screen:places:v1';
// A place that was not found is asked again after a week.
const MISS_MS = 7 * 86_400_000;
// Nominatim allows one request a second.
const GAP_MS = 1100;

/** The lines of a calendar place: "SATS Bislett", "Pilestredet 75C, 0354 Oslo". */
export function placeLines(location: string): string[] {
  return location
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** The first line, the name people know the place by. */
export function placeName(location: string): string {
  return (placeLines(location)[0] ?? location).split(',')[0].trim();
}

export function mapsUrl(location: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeLines(location).join(', '))}`;
}

/** What to search for, best first: the whole text, the address alone, the name in Oslo. */
export function searchTexts(location: string): string[] {
  const lines = placeLines(location);
  const list = [lines.join(', ')];
  if (lines.length > 1) list.push(lines.slice(1).join(', '));
  list.push(`${placeName(location)}, Oslo`);
  return list.filter((t, i) => list.indexOf(t) === i);
}

type Cache = Record<string, { p: [number, number] | null; t: number }>;

function readCache(): Cache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') as Cache;
  } catch {
    return {};
  }
}

function writeCache(text: string, point: Point | null) {
  try {
    const cache = readCache();
    cache[text] = { p: point ? [point.lat, point.lon] : null, t: Date.now() };
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Full or private mode: search again next time.
  }
}

let queue: Promise<unknown> = Promise.resolve();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function search(text: string): Promise<Point | null> {
  const url =
    `${SEARCH}?format=jsonv2&limit=1&countrycodes=no&accept-language=nb` +
    `&viewbox=10.4,60.1,11.1,59.8&q=${encodeURIComponent(text)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const list = (await res.json()) as { lat: string; lon: string }[];
  return list.length > 0 ? { lat: Number(list[0].lat), lon: Number(list[0].lon) } : null;
}

const pending = new Map<string, Promise<Point | null>>();

/** The map point of a place: from the calendar, the cache, or a search. */
export function locate(location: string): Promise<Point | null> {
  const hit = readCache()[location];
  if (hit && (hit.p || Date.now() - hit.t < MISS_MS)) {
    return Promise.resolve(hit.p ? { lat: hit.p[0], lon: hit.p[1] } : null);
  }
  const running = pending.get(location);
  if (running) return running;
  const job = queue.then(async () => {
    let found: Point | null = null;
    for (const text of searchTexts(location)) {
      found = await search(text);
      await wait(GAP_MS);
      if (found) break;
    }
    writeCache(location, found);
    return found;
  });
  queue = job.catch(() => undefined);
  const done = job.finally(() => pending.delete(location));
  pending.set(location, done);
  return done;
}

// Map tiles: the standard OpenStreetMap "slippy map" numbers.
export const TILE = 256;

export function worldPixel(point: Point, zoom: number): { x: number; y: number } {
  const size = TILE * 2 ** zoom;
  const lat = (point.lat * Math.PI) / 180;
  return {
    x: ((point.lon + 180) / 360) * size,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * size,
  };
}

export type Tile = { url: string; left: number; top: number };

/** The tiles that cover a box of width × height with the point in the middle. */
export function tilesAround(point: Point, zoom: number, width: number, height: number): Tile[] {
  const c = worldPixel(point, zoom);
  const x0 = c.x - width / 2;
  const y0 = c.y - height / 2;
  const tiles: Tile[] = [];
  const max = 2 ** zoom;
  for (let tx = Math.floor(x0 / TILE); tx * TILE < x0 + width; tx++) {
    for (let ty = Math.floor(y0 / TILE); ty * TILE < y0 + height; ty++) {
      if (ty < 0 || ty >= max) continue;
      const wx = ((tx % max) + max) % max;
      tiles.push({
        url: `https://tile.openstreetmap.org/${zoom}/${wx}/${ty}.png`,
        left: Math.round(tx * TILE - x0),
        top: Math.round(ty * TILE - y0),
      });
    }
  }
  return tiles;
}

/** A push to a phone with the ntfy app. Tapping it opens Google Maps. */
export async function sendToPhone(topic: string, title: string, when: string, event: CalendarEvent): Promise<void> {
  const location = event.location ?? '';
  const url = mapsUrl(location);
  // A plain-text body keeps it a simple request: no CORS preflight.
  const res = await fetch('https://ntfy.sh/', {
    method: 'POST',
    body: JSON.stringify({
      topic,
      title,
      message: `${when}\n${placeLines(location).join(', ')}`,
      click: url,
      tags: ['round_pushpin'],
      actions: [{ action: 'view', label: 'Åpne i Google Maps', url }],
    }),
  });
  if (!res.ok) throw new Error(`ntfy ${res.status}`);
}
