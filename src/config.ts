// Types and timings. The stops and the location are private: they are in
// private/config.json, encrypted into public/config.enc.json (pnpm config:encrypt).
// A hidden line is "<quay id>-<line>-<destination>", as on mon.ruter.no.

export type BoardConfig = {
  title: string;
  stopPlaceId: string;
  departures: number;
  /** Show only these quays (one side of the street). Default: the whole stop. */
  quayIds?: string[];
  hiddenLines?: string[];
  /** Walking time from home, shown in the heading. */
  walkMinutes?: number;
};

/** Private ntfy topics: a calendar place can be sent to this phone. */
export type Phones = { thay?: string; gabbie?: string };

export type HomeConfig = {
  home: { name: string; lat: number; lon: number };
  boards: BoardConfig[];
  phones?: Phones;
};

export function isHomeConfig(value: unknown): value is HomeConfig {
  const c = value as Partial<HomeConfig> | null;
  return (
    typeof c === 'object' &&
    c !== null &&
    typeof c.home?.lat === 'number' &&
    typeof c.home.lon === 'number' &&
    Array.isArray(c.boards) &&
    c.boards.every(
      (b) =>
        typeof b?.stopPlaceId === 'string' &&
        typeof b.departures === 'number' &&
        (b.quayIds === undefined || (Array.isArray(b.quayIds) && b.quayIds.every((q) => typeof q === 'string'))),
    )
  );
}

export const refresh = {
  departuresMs: 30_000,
  weatherMs: 15 * 60_000,
  // The radar nowcast changes every 5 minutes.
  nowcastMs: 5 * 60_000,
  calendarMs: 10 * 60_000,
  // Look for a new deploy this often, and reload once a night.
  versionMs: 10 * 60_000,
  nightlyReloadHour: 4,
};
