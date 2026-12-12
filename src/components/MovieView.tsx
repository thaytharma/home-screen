import { useLayoutEffect, useRef, useState } from 'react';
import { type CastMember, imdbUrl, type Movie, runtimeText, TMDB_SITE, tmdbImage, tmdbUrl } from '../lib/movies';
import { Icon } from './Icon';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('');

/** A film: poster, year, length, score, plot, the cast with photos, and a link to IMDb (TMDB when IMDb is missing). */
export function MovieView({ movie }: { movie: Movie }) {
  const facts = [movie.year, movie.runtime ? runtimeText(movie.runtime) : null, movie.genres?.slice(0, 3).join(', ')]
    .filter(Boolean)
    .join(' · ');
  return (
    <section className="movie" aria-label={`Filmen ${movie.title}`}>
      <div className="movie-head">
        {movie.poster && (
          <img className="movie-poster" src={tmdbImage(movie.poster, 'w185')} alt="" width={92} height={138} />
        )}
        <div className="movie-info">
          <h3>{movie.title}</h3>
          {facts && <p className="movie-facts">{facts}</p>}
          {movie.rating !== undefined && (
            <p className="movie-rating">
              <Icon name="star" />
              {movie.rating.toFixed(1).replace('.', ',')}
              <span className="movie-of">/ 10</span>
            </p>
          )}
          <p className="movie-links">
            {movie.imdb ? (
              <a className="movie-imdb" href={imdbUrl(movie.imdb)} target="_blank" rel="noreferrer">
                IMDb
              </a>
            ) : (
              <a href={tmdbUrl(movie.id)} target="_blank" rel="noreferrer">
                TMDB ›
              </a>
            )}
          </p>
        </div>
      </div>
      {movie.overview && <p className="movie-overview">{movie.overview}</p>}
      {movie.cast.length > 0 && <Cast cast={movie.cast} />}
      <a className="movie-credit" href={TMDB_SITE} target="_blank" rel="noreferrer">
        Filmdata fra TMDB
      </a>
    </section>
  );
}

/** Cast width per person: 5.2rem and a 10px space (see .movie-cast li). */
const perRowFor = (ul: HTMLElement) => {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return Math.max(1, Math.floor((ul.clientWidth + 10) / (5.2 * rem + 10)));
};

/** One row of the cast; the last place is "+N" when more do not fit. A tap shows them all, in rows. */
function Cast({ cast }: { cast: CastMember[] }) {
  const ref = useRef<HTMLUListElement>(null);
  const [perRow, setPerRow] = useState(6);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const measure = () => ref.current && setPerRow(perRowFor(ref.current));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  const folded = !open && cast.length > perRow;
  const shown = folded ? cast.slice(0, perRow - 1) : cast;
  return (
    <ul ref={ref} className="movie-cast" aria-label="Skuespillere">
      {shown.map((c) => (
        <li key={`${c.name}-${c.character ?? ''}`}>
          {c.photo ? (
            <img className="cast-photo" src={tmdbImage(c.photo, 'w185')} alt="" width={56} height={56} loading="lazy" />
          ) : (
            <span className="cast-photo none" aria-hidden="true">
              {initials(c.name)}
            </span>
          )}
          <span className="cast-name">{c.name}</span>
          {c.character && <span className="cast-role">{c.character}</span>}
        </li>
      ))}
      {folded && (
        <li>
          <button type="button" className="cast-more" onClick={() => setOpen(true)}>
            <span className="cast-photo">+{cast.length - shown.length}</span>
            <span className="cast-name">Vis alle</span>
          </button>
        </li>
      )}
    </ul>
  );
}
