import { describe, expect, it } from 'vitest';
import {
  movieKey,
  movieQuery,
  pickMovie,
  pinnedFilm,
  queryVariants,
  runtimeText,
  type TmdbResult,
  toMovie,
} from './movies';

// Made-up film names: real calendar titles stay out of the repo.
describe('movieQuery', () => {
  it('keeps the film name only', () => {
    expect(movieQuery('Testfilm')).toBe('Testfilm');
    expect(movieQuery('Kino (Blå Planet)')).toBe('Blå Planet');
    expect(movieQuery('Se Testfilm del 2')).toBe('Testfilm');
    expect(movieQuery('Testfilm med Ola')).toBe('Testfilm');
    expect(movieQuery('Kino: Testfilm')).toBe('Testfilm');
    expect(movieQuery('Testfilm @ Kinoen')).toBe('Testfilm');
    expect(movieQuery('Testfilm på kino')).toBe('Testfilm');
    expect(movieQuery('Kino')).toBe('');
    expect(movieQuery('Film')).toBe('');
  });
});

describe('queryVariants', () => {
  it('writes small numbers as words and tries an article', () => {
    expect(queryVariants('Stille Sted day 1')).toEqual([
      'Stille Sted day 1',
      'Stille Sted day one',
      'A Stille Sted day 1',
      'The Stille Sted day 1',
      'A Stille Sted day one',
      'The Stille Sted day one',
    ]);
    expect(queryVariants('The Film')).toEqual(['The Film']);
  });
});

describe('pinnedFilm', () => {
  it('reads an IMDb or TMDB link in the notes', () => {
    expect(pinnedFilm('se https://www.imdb.com/title/tt0000001/')).toEqual({ imdb: 'tt0000001' });
    expect(pinnedFilm('https://www.themoviedb.org/movie/42-testfilm')).toEqual({ tmdb: 42 });
    expect(pinnedFilm('ingen lenke')).toBeNull();
    expect(pinnedFilm()).toBeNull();
  });
});

describe('pickMovie', () => {
  const r = (id: number, title: string, date: string): TmdbResult => ({ id, title, release_date: date });

  it('takes the newest film with the same name, not one out after the event', () => {
    const list = [r(1, 'Testfilm', '1999-05-01'), r(2, 'Testfilm', '2025-04-10'), r(3, 'Testfilm', '2031-01-01')];
    expect(pickMovie(list, 'Testfilm', 2025)?.id).toBe(2);
    expect(pickMovie(list, 'Testfilm', 2010)?.id).toBe(1);
    // Not a film that came out the year after.
    expect(pickMovie([r(9, 'Testfilm', '2024-02-01')], 'Testfilm', 2023)).toBeNull();
  });

  it('allows a longer official name only for a new film', () => {
    const list = [r(1, 'Testfilm: Et Mysterium', '2025-11-20'), r(2, 'Testfilmen Før', '2001-01-01')];
    expect(pickMovie(list, 'Testfilm', 2025)?.id).toBe(1);
    expect(pickMovie(list, 'Testfilm', 2015)).toBeNull();
  });

  it('gives nothing when no name is close', () => {
    expect(pickMovie([r(1, 'Noe Helt Annet', '2025-01-01')], 'Testfilm', 2025)).toBeNull();
    expect(pickMovie([], 'Testfilm', 2025)).toBeNull();
  });
});

describe('toMovie', () => {
  it('keeps the useful parts and the Norwegian plot', () => {
    const m = toMovie({
      id: 7,
      title: 'Testfilm',
      release_date: '2025-04-10',
      imdb_id: 'tt0000007',
      poster_path: '/p.jpg',
      overview: 'English plot',
      runtime: 137,
      vote_average: 7.46,
      vote_count: 500,
      genres: [{ name: 'Drama' }],
      translations: { translations: [{ iso_639_1: 'no', data: { overview: 'Norsk handling' } }] },
      credits: {
        cast: [
          { name: 'B Second', order: 1 },
          { name: 'A First', character: 'Hero', profile_path: '/a.jpg', order: 0 },
        ],
      },
    });
    expect(m).toEqual({
      id: 7,
      title: 'Testfilm',
      year: '2025',
      imdb: 'tt0000007',
      poster: '/p.jpg',
      overview: 'Norsk handling',
      runtime: 137,
      rating: 7.5,
      genres: ['Drama'],
      cast: [{ name: 'A First', character: 'Hero', photo: '/a.jpg' }, { name: 'B Second' }],
    });
  });

  it('leaves out a score from few votes', () => {
    expect(toMovie({ id: 1, title: 'X', vote_average: 9, vote_count: 3 }).rating).toBeUndefined();
  });
});

describe('helpers', () => {
  it('formats the length and the cache key', () => {
    expect(runtimeText(137)).toBe('2 t 17 min');
    expect(runtimeText(120)).toBe('2 t');
    expect(runtimeText(45)).toBe('45 min');
    expect(movieKey('Testfilm', 2025)).toBe('testfilm|2025');
  });
});
