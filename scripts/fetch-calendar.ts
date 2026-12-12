// Fetches the iCloud calendar and the public feeds, keeps the next months and
// seals them with the data key into out/calendar.enc.json. Runs in
// .github/workflows/calendar.yml. ICAL_URL (the private calendar link) and
// HOME_DATA_KEY are secrets: never printed.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { type CalendarEvent, eventIcon, PAST_URL, type PastFile, whoOf } from '../src/lib/calendar.ts';
import {
  ESPN,
  type EspnEvent,
  findMatch,
  leagueName,
  MAN_UTD,
  matchNotes,
  NORWAY,
  type Summary,
} from '../src/lib/football.ts';
import { parseIcs } from '../src/lib/ics.ts';
import {
  type Movie,
  MATCH_VERSION,
  type MovieCache,
  MOVIES_URL,
  movieKey,
  movieQuery,
  pickMovie,
  pinnedFilm,
  queryVariants,
  type TmdbResult,
  toMovie,
  TMDB_API,
} from '../src/lib/movies.ts';
import { type Photos, PHOTOS_URL, photoSearch, pickPhoto } from '../src/lib/photos.ts';
import { isSealedFile, seal, unseal } from '../src/lib/vault.ts';

const url = process.env.ICAL_URL?.trim().replace(/^webcal:/i, 'https:');
const key = process.env.HOME_DATA_KEY?.trim();
if (!url || !key) {
  console.error('Set ICAL_URL and HOME_DATA_KEY.');
  process.exit(1);
}

// Public feeds. The prefix tells the page whose events they are (see whoOf).
// `match` turns the feed's title into "Home vs Away" and the competition.
type Feed = { prefix: string; url: string; link: string; match: (title: string) => [string, string?] };

const FEEDS: Feed[] = [
  {
    prefix: 'MU',
    url: 'https://calendar.manutd.com/Manchester_United.ics',
    link: 'https://www.manutd.com/en/matches/mens-team/fixtures',
    // "Palace vs Man Utd - Premier League"
    match: (t) => t.split(/\s+-\s+(?=[^-]+$)/) as [string, string?],
  },
  {
    // The official feed. It only has matches when the football association has set them up.
    prefix: 'NOR',
    url: 'https://www.fotball.no/footballapi/Calendar/GetCalendar?tournamentId=39899',
    link: 'https://www.fotball.no/landslag/norge-a-herrer/',
    // "Norge Menn Senior A - Wales Menn Senior A"
    match: (t) => [t.replace(/\s+Menn Senior A/g, '').replace(/\s+-\s+/, ' vs ')],
  },
  {
    // Fills in the matches the official feed does not have yet.
    prefix: 'NOR',
    url: 'https://ics.fixtur.es/v2/no.ics',
    link: 'https://www.fotball.no/landslag/norge-a-herrer/',
    // "Norway - England (2-1)"
    match: (t) => [
      t
        .replace(/\s*\(\d+-\d+\)$/, '')
        .replace(/\bNorway\b/, 'Norge')
        .replace(/\s+-\s+/, ' vs '),
    ],
  },
];

// The same match from two feeds starts at about the same time.
const SAME_MATCH_MS = 3 * 60 * 60_000;

async function getIcs(link: string, name: string): Promise<string> {
  const res = await fetch(link);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const text = await res.text();
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error(`${name}: the link does not give an iCalendar file.`);
  return text;
}

const now = new Date();
// All past events, so you can look back in the calendar.
const from = new Date(0);
const to = new Date(now.getTime() + 120 * 86_400_000);

let events: CalendarEvent[];
try {
  events = parseIcs(await getIcs(url, 'Calendar'), from, to);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

// A feed that fails is left out; the own calendar still updates.
for (const feed of FEEDS) {
  try {
    const known = events.filter((e) => e.id.startsWith(`${feed.prefix}-`)).map((e) => Date.parse(e.start));
    const items = parseIcs(await getIcs(feed.url, feed.prefix), from, to)
      .filter((e) => !known.some((t) => Math.abs(Date.parse(e.start) - t) < SAME_MATCH_MS))
      .map(({ notes, alarms, ...e }): CalendarEvent => {
        // The match as the title, the competition as the category.
        const [match, competition] = feed.match(e.title);
        return {
          ...e,
          id: `${feed.prefix}-${e.id}`,
          title: `${feed.prefix}: ${match}`,
          ...(competition ? { categories: [competition] } : {}),
          url: feed.link,
        };
      });
    events.push(...items);
    console.log(`${feed.prefix}: ${items.length} events.`);
  } catch (e) {
    console.warn(`::warning title=${feed.prefix} skipped::${(e as Error).message}`);
  }
}

const PHOTO_LOOKUPS = 40;
let writePhotos: Photos | null = null;

// Football (Man Utd and the Norway men's team): competition, ground, and for played matches the
// score and the goals, from ESPN. The next matches get the table, the form, the last meetings and
// the referee. Summaries are fetched only for the latest played and the next matches, to keep the
// calls few. Each event also gets the ESPN match id, for the match view on the page.
const SUMMARIES = 8;
const PREVIEWS = 4;
async function getJson<T>(link: string): Promise<T> {
  const res = await fetch(link);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function addFootball(prefix: string, team: string): Promise<Summary[]> {
  const lists = await Promise.all(
    ['', '?fixture=true'].map((q) =>
      getJson<{ events?: EspnEvent[] }>(`${ESPN}/all/teams/${team}/schedule${q}`).then((j) => j.events ?? []),
    ),
  );
  const espn = lists.flat();
  const ours = events.filter((e) => e.id.startsWith(`${prefix}-`));
  const played = ours
    .map((e) => ({ e, m: findMatch(espn, e.start) }))
    .filter((x) => x.m && x.m.competitions[0].status.type.state !== 'pre')
    .sort((a, b) => b.e.start.localeCompare(a.e.start))
    .slice(0, SUMMARIES);
  const coming = ours
    .map((e) => ({ e, m: findMatch(espn, e.start) }))
    .filter((x) => x.m && x.m.competitions[0].status.type.state === 'pre')
    .sort((a, b) => a.e.start.localeCompare(b.e.start))
    .slice(0, PREVIEWS);
  const summaries = new Map<string, Summary>();
  for (const { m } of [...played, ...coming]) {
    if (!m?.league?.slug) continue;
    try {
      summaries.set(m.id, await getJson<Summary>(`${ESPN}/${m.league.slug}/summary?event=${m.id}`));
    } catch {
      // No goals or preview then; the ground and the score still show.
    }
  }
  let added = 0;
  for (const e of ours) {
    const m = findMatch(espn, e.start);
    if (!m) continue;
    const sum = summaries.get(m.id);
    e.notes = matchNotes(m, sum?.keyEvents, sum);
    if (m.league?.slug) e.match = { league: m.league.slug, id: m.id };
    const league = leagueName(m);
    if (league) e.categories = [league];
    added++;
  }
  console.log(`${prefix}: details for ${added} of ${ours.length} matches.`);
  return [...summaries.values()];
}

const footballSums: Summary[] = [];
for (const [prefix, team] of [
  ['MU', MAN_UTD],
  ['NOR', NORWAY],
] as const) {
  try {
    footballSums.push(...(await addFootball(prefix, team)));
  } catch (e) {
    console.warn(`::warning title=${prefix} details skipped::${(e as Error).message}`);
  }
}
await updatePhotos(footballSums);

// Films (the clapperboard events): details and cast from TMDB, put on the event. The lookups
// are kept in a sealed cache, so each film is looked up once; films not found are tried again
// after a few days (a new film may not be on TMDB yet). No TMDB_KEY: no film details.
const tmdbKey = process.env.TMDB_KEY?.trim();
const MOVIE_LOOKUPS = 15;
const MISS_RETRY_MS = 3 * 86_400_000;
let writeMovies: MovieCache | null = null;

async function tmdb<T>(path: string): Promise<T> {
  // A v4 read token (a JWT) goes in the header; a v3 key in the query.
  const bearer = tmdbKey?.startsWith('eyJ');
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${TMDB_API}${path}${bearer ? '' : `${sep}api_key=${tmdbKey}`}`, {
    headers: bearer ? { Authorization: `Bearer ${tmdbKey}` } : {},
  });
  if (!res.ok) throw new Error(`TMDB HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function lookUpMovie(e: CalendarEvent, query: string, year: number): Promise<Movie | null> {
  const pin = pinnedFilm(e.notes);
  let id: number | null = null;
  if (pin && 'tmdb' in pin) id = pin.tmdb;
  else if (pin) {
    const found = await tmdb<{ movie_results?: TmdbResult[] }>(`/find/${pin.imdb}?external_source=imdb_id`);
    id = found.movie_results?.[0]?.id ?? null;
  } else {
    for (const q of queryVariants(query)) {
      const res = await tmdb<{ results?: TmdbResult[] }>(
        `/search/movie?query=${encodeURIComponent(q)}&include_adult=false&language=en-US`,
      );
      const hit = pickMovie(res.results ?? [], q, year);
      if (hit) {
        id = hit.id;
        break;
      }
    }
  }
  if (id === null) return null;
  return toMovie(await tmdb(`/movie/${id}?append_to_response=credits,translations&language=en-US`));
}

async function addMovies() {
  if (!tmdbKey) return;
  let cache: MovieCache = {};
  try {
    const res = await fetch(MOVIES_URL, { cache: 'no-store' });
    if (res.ok) {
      const file = await res.json();
      if (isSealedFile(file)) cache = await unseal<MovieCache>(file, key as string);
    }
  } catch {
    // No cache yet, or another key: look them up again.
  }
  let looked = 0;
  let found = 0;
  let films = 0;
  for (const e of events) {
    if (eventIcon(e)?.icon !== 'clapperboard') continue;
    const query = movieQuery(whoOf(e.title).title);
    if (!query) continue;
    films++;
    const year = Number(e.start.slice(0, 4));
    const pin = pinnedFilm(e.notes);
    const k = pin ? JSON.stringify(pin) : movieKey(query, year);
    const known = cache[k];
    const stale =
      known && !known.movie && (known.v !== MATCH_VERSION || now.getTime() - Date.parse(known.checked) > MISS_RETRY_MS);
    if ((!known || stale) && looked < MOVIE_LOOKUPS) {
      looked++;
      try {
        cache[k] = { movie: await lookUpMovie(e, query, year), checked: now.toISOString(), v: MATCH_VERSION };
      } catch (err) {
        console.warn(`::warning title=Film details skipped::${(err as Error).message}`);
        break;
      }
    }
    const movie = cache[k]?.movie;
    if (movie) {
      e.movie = movie;
      found++;
    }
  }
  writeMovies = cache;
  console.log(`Films: details for ${found} of ${films}, ${looked} looked up.`);
}
await addMovies();

events.sort((a, b) => a.start.localeCompare(b.start));

// Player photos for the match view, from TheSportsDB (free key 123, about 30
// calls a minute). Public pictures, so the file is not sealed. Each round
// looks up at most PHOTO_LOOKUPS new players and keeps what it found before.
async function updatePhotos(sums: Summary[]) {
  let photos: Photos = {};
  try {
    const res = await fetch(PHOTOS_URL, { cache: 'no-store' });
    if (res.ok) photos = (await res.json()) as Photos;
  } catch {
    // No file yet.
  }
  const wanted = new Map<string, { name: string; team: string }>();
  for (const sum of sums) {
    for (const r of sum.rosters ?? []) {
      for (const p of r.roster ?? []) {
        if (!(p.athlete.id in photos))
          wanted.set(p.athlete.id, { name: p.athlete.displayName, team: r.team.displayName });
      }
    }
  }
  let looked = 0;
  for (const [id, who] of wanted) {
    if (looked >= PHOTO_LOOKUPS) break;
    looked++;
    try {
      const res = await fetch(photoSearch(who.name));
      if (res.status === 429) break;
      if (!res.ok) continue;
      photos[id] = pickPhoto(await res.json(), who.team);
    } catch {
      // Try again next round.
    }
    await new Promise((r) => setTimeout(r, 2_100));
  }
  writePhotos = photos;
  console.log(
    `Photos: ${Object.values(photos).filter(Boolean).length} found, ${looked} looked up, ${wanted.size - looked} left.`,
  );
}

// Two files. The small one has the last month and what comes; the page reads it
// often. The past file has the older events and stays the same (same version)
// until an old event changes, so the page can keep it in its cache.
const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString();
const past = events.filter((e) => e.end <= cutoff);
const recent = events.filter((e) => e.end > cutoff);

async function pastFile(): Promise<PastFile> {
  // Keep the published file when nothing in it changed: the version then stays.
  try {
    const res = await fetch(PAST_URL, { cache: 'no-store' });
    if (res.ok) {
      const old = (await res.json()) as PastFile;
      if (isSealedFile(old) && typeof old.version === 'string') {
        const before = await unseal<{ events: CalendarEvent[] }>(old, key as string);
        if (JSON.stringify(before.events) === JSON.stringify(past)) return old;
      }
    }
  } catch {
    // No old file, or another key: write a new one.
  }
  const sealed = await seal({ events: past }, key as string);
  return { ...sealed, version: createHash('sha256').update(sealed.data).digest('hex').slice(0, 16) };
}
const pastSealed = await pastFile();

const file = await seal(
  { updated: now.toISOString(), events: recent, past: { before: cutoff, version: pastSealed.version } },
  key,
);
mkdirSync('out', { recursive: true });
writeFileSync('out/calendar.enc.json', `${JSON.stringify(file)}\n`);
writeFileSync('out/calendar-past.enc.json', `${JSON.stringify(pastSealed)}\n`);
if (writePhotos) writeFileSync('out/photos.json', `${JSON.stringify(writePhotos)}\n`);
if (writeMovies) writeFileSync('out/movies.enc.json', `${JSON.stringify(await seal(writeMovies, key))}\n`);
console.log(`Sealed ${recent.length} events, and ${past.length} past events (version ${pastSealed.version}).`);
