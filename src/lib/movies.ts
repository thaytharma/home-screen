// Film details from TMDB (free key, secret TMDB_KEY). The calendar job looks up
// the film events and puts the film on the event, inside the sealed calendar,
// so which films we see stays private. Only image paths are stored.

export const TMDB_API = 'https://api.themoviedb.org/3';
export const TMDB_IMG = 'https://image.tmdb.org/t/p';
export const TMDB_SITE = 'https://www.themoviedb.org';

export type CastMember = { name: string; character?: string; photo?: string };

export type Movie = {
  id: number;
  title: string;
  year?: string;
  imdb?: string;
  poster?: string;
  overview?: string;
  runtime?: number;
  rating?: number;
  genres?: string[];
  cast: CastMember[];
};

export const CAST_MAX = 8;

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** The film name in an event title: no "Kino", "Se", "med Ola", "del 1" or the place. */
export function movieQuery(title: string): string {
  let t = title.trim();
  // "Kino (GOAT)": the film is in the brackets.
  const inBrackets = /^(kino|film|odeon|colosseum)\s*\(([^)]+)\)\s*$/i.exec(t);
  if (inBrackets) return inBrackets[2].trim();
  t = t
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s+@\s+.*$/, '')
    .replace(/^(kino|film(en)?|se)\s*[:\-–]?\s+/i, '')
    .replace(/\s+(på|i)\s+kino(en)?\b.*$/i, '')
    .replace(/\s+(kino|film)$/i, '')
    .replace(/\s+med\s+\S.*$/i, '')
    .replace(/\s+del\s+\d+$/i, '')
    .replace(/\s*[:\-–]\s*$/, '');
  // A bare "Kino" or "Film" names no film.
  if (/^(kino|kinoen|film|filmen|odeon|colosseum)$/i.test(t.trim())) return '';
  return t.trim();
}

/** Other ways to write the name, for when the first search finds nothing: "day 1" is "Day One". */
export function queryVariants(query: string): string[] {
  const words = query.replace(/\b\d\b/g, (d) => NUMBER_WORDS[Number(d)]);
  const bases = words === query ? [query] : [query, words];
  const out = [...bases];
  if (!/^(the|a|an)\s/i.test(query)) for (const b of bases) out.push(`A ${b}`, `The ${b}`);
  return out;
}

/** An IMDb or TMDB link in the notes picks the film by hand. */
export function pinnedFilm(notes = ''): { imdb: string } | { tmdb: number } | null {
  const imdb = /imdb\.com\/title\/(tt\d+)/i.exec(notes);
  if (imdb) return { imdb: imdb[1] };
  const tmdb = /themoviedb\.org\/movie\/(\d+)/i.exec(notes);
  return tmdb ? { tmdb: Number(tmdb[1]) } : null;
}

export type TmdbResult = {
  id: number;
  title: string;
  original_title?: string;
  release_date?: string;
  popularity?: number;
};

const plain = (s = '') =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');

/**
 * The film we most likely saw: the same name (or one name inside the other), out
 * by the year of the event, the newest such film first. With no
 * close name, nothing: a wrong film is worse than none.
 */
export function pickMovie(results: TmdbResult[], query: string, eventYear: number): TmdbResult | null {
  const q = plain(query);
  if (!q) return null;
  const yearOf = (r: TmdbResult) => Number((r.release_date ?? '').slice(0, 4)) || null;
  const fits = (r: TmdbResult) => {
    const y = yearOf(r);
    return y !== null && y <= eventYear;
  };
  const names = (r: TmdbResult) => [plain(r.title), plain(r.original_title)];
  const byYear = (a: TmdbResult, b: TmdbResult) => (yearOf(b) ?? 0) - (yearOf(a) ?? 0);
  const exact = results.filter((r) => fits(r) && names(r).includes(q)).sort(byYear);
  if (exact.length) return exact[0];
  // A longer official name ("Wake Up Dead Man: A Knives Out Mystery"): only when the film is new
  // at the event, so an old film with a word in common does not slip in.
  const near = results
    .filter((r) => fits(r) && Math.abs((yearOf(r) ?? 0) - eventYear) <= 1)
    .filter((r) => names(r).some((n) => n.length > 3 && q.length > 3 && (n.startsWith(q) || q.startsWith(n))))
    .sort(byYear);
  return near[0] ?? null;
}

/** The sealed lookup cache the calendar job keeps next to the calendar, so it asks TMDB once per film. */
export const MOVIES_URL = 'https://raw.githubusercontent.com/thaytharma/home-screen/calendar/movies.enc.json';
export type MovieCache = Record<string, { movie: Movie | null; checked: string; v?: number }>;

/** Raise when the matching changes: the misses are then looked up again at once. */
export const MATCH_VERSION = 2;

/** The cache key: the film name and the year of the event. */
export const movieKey = (query: string, year: number) => `${query.toLowerCase()}|${year}`;

type TmdbDetails = {
  id: number;
  title: string;
  release_date?: string;
  imdb_id?: string | null;
  poster_path?: string | null;
  overview?: string;
  runtime?: number | null;
  vote_average?: number;
  vote_count?: number;
  genres?: { name: string }[];
  translations?: { translations?: { iso_639_1: string; data?: { overview?: string; title?: string } }[] };
  credits?: { cast?: { name: string; character?: string; profile_path?: string | null; order?: number }[] };
};

/** The parts of TMDB's film we keep. */
export function toMovie(d: TmdbDetails): Movie {
  const cast = [...(d.credits?.cast ?? [])]
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .slice(0, CAST_MAX)
    .map((c) => ({
      name: c.name,
      ...(c.character ? { character: c.character } : {}),
      ...(c.profile_path ? { photo: c.profile_path } : {}),
    }));
  // The Norwegian plot when TMDB has one, else the English.
  const nb = d.translations?.translations?.find((t) => ['nb', 'no', 'nn'].includes(t.iso_639_1) && t.data?.overview);
  const overview = nb?.data?.overview || d.overview;
  return {
    id: d.id,
    title: d.title,
    ...(d.release_date ? { year: d.release_date.slice(0, 4) } : {}),
    ...(d.imdb_id ? { imdb: d.imdb_id } : {}),
    ...(d.poster_path ? { poster: d.poster_path } : {}),
    ...(overview ? { overview } : {}),
    ...(d.runtime ? { runtime: d.runtime } : {}),
    // A score from a handful of votes says little.
    ...(d.vote_average && (d.vote_count ?? 0) >= 20 ? { rating: Math.round(d.vote_average * 10) / 10 } : {}),
    ...(d.genres?.length ? { genres: d.genres.map((g) => g.name) } : {}),
    cast,
  };
}

/** "2 t 14 min" */
export function runtimeText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} t ${m} min` : `${h} t`;
}

export const imdbUrl = (id: string) => `https://www.imdb.com/title/${id}/`;
export const tmdbUrl = (id: number) => `${TMDB_SITE}/movie/${id}`;
export const tmdbImage = (path: string, size: 'w92' | 'w185' | 'w342') => `${TMDB_IMG}/${size}${path}`;
