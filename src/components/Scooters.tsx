import { type CSSProperties, useCallback, useRef, useState } from 'react';
import { SKELETON_DELAY_MS, useAutoClose, useFlip, usePolling, useSkeleton } from '../hooks';
import type { Point } from '../lib/places';
import {
  directionText,
  formatDistance,
  formatRange,
  OPERATORS,
  priceText,
  fetchScooters,
  SCOOTER_RANGE_M,
  SCOOTER_RANGE_MAX_M,
  SCOOTER_RANGE_MIN_M,
  SCOOTER_RANGE_STEP_M,
  SCOOTER_REFRESH_MS,
  scooterZoom,
  type Scooter,
  walkMinutes,
} from '../lib/scooters';
import { STOP_AUTO_CLOSE_MS } from '../lib/departures';
import { WalkIcon } from './Board';
import { Icon } from './Icon';
import { PlaceMap } from './PlaceMap';
import { SkeletonCard } from './Skeleton';
import { CloseButton } from './CloseButton';

// How many scooters the list shows; the card cuts what does not fit.
const LIST_COUNT = 30;

type Props = { home: Point; place: string; onClose: () => void };

/** E-scooters near home: a map with a dot per scooter, and the nearest as a board. */
export function ScootersFull({ home, place, onClose }: Props) {
  // Only polled while the view is open: the main screen does not need it.
  const { lat, lon } = home;
  // Zoom changes the range, and the map follows it so the dots fill what you see.
  // One fetch covers the widest range; a zoom tap only filters, so it needs no new download.
  const [range, setRange] = useState(SCOOTER_RANGE_M);
  const zoom = scooterZoom(range);
  const load = useCallback(
    (signal: AbortSignal) => fetchScooters({ lat, lon }, signal, SCOOTER_RANGE_MAX_M),
    [lat, lon],
  );
  const { data, error } = usePolling<Scooter[]>(load, SCOOTER_REFRESH_MS);
  const phase = useSkeleton(!data && !error, { delay: SKELETON_DELAY_MS });
  const list = useRef<HTMLOListElement>(null);
  useFlip(list);
  // A zoom tap starts the auto-close timer again, so the view stays open while in use.
  useAutoClose(onClose, STOP_AUTO_CLOSE_MS, range);

  // A tap on an operator shows only its scooters; a second tap shows all again, like the calendar legend.
  const [only, setOnly] = useState<string | null>(null);
  const found = (data ?? []).filter((s) => s.distance <= range);
  const all = only ? found.filter((s) => s.operator === only) : found;
  const counts = Object.keys(OPERATORS).map((key) => ({ key, count: found.filter((s) => s.operator === key).length }));
  const prices = Object.keys(OPERATORS)
    .filter((key) => !only || key === only)
    .map((key) => {
      const price = priceText(all, key);
      return price ? { key, name: OPERATORS[key].name, price } : null;
    })
    .filter((p): p is { key: string; name: string; price: string } => p !== null);
  const markers = all.map((s) => ({
    id: s.id,
    point: s,
    colour: OPERATORS[s.operator].colour,
    label: OPERATORS[s.operator].name,
  }));

  return (
    <section className="overlay stop-full page" aria-label="Sparkesykler">
      <header className="overlay-head">
        <h1>
          <button type="button" className="title-button" onClick={onClose}>
            Sparkesykler
          </button>
        </h1>
        <div className="overlay-actions">
          <div className="legend" role="group" aria-label="Vis bare">
            {counts.map(({ key, count }) => (
              <button
                type="button"
                key={key}
                className={only && only !== key ? 'off' : undefined}
                style={{ '--who': OPERATORS[key].colour } as CSSProperties}
                aria-pressed={only === key}
                onClick={() => setOnly((o) => (o === key ? null : key))}
              >
                {only === key ? <Icon name="x" className="legend-x" /> : <i aria-hidden />}
                {OPERATORS[key].name}
                {data && <span className="legend-count">{count}</span>}
              </button>
            ))}
          </div>
          <CloseButton onClick={onClose} />
        </div>
      </header>
      <div className="boards stop-boards">
        {phase !== 'done' && (
          <>
            <SkeletonCard title="Nærmest" label="Henter sparkesykler" hold={phase === 'wait'} />
          </>
        )}
        {phase === 'done' && (
          <>
            <section className="card board" aria-label="Nærmest">
              <header className="card-head">
                <h2>Nærmest</h2>
                {error ? (
                  <span className="stale" title={error}>
                    Ikke oppdatert
                  </span>
                ) : (
                  <span className="walk">
                    <Icon name="scooter" className="walk-icon" /> {all.length} ledige
                  </span>
                )}
              </header>
              {all.length === 0 ? (
                <p className="muted">{error ? 'Fikk ikke hentet sparkesykler' : 'Ingen ledige i nærheten'}</p>
              ) : (
                <ol className="departures" ref={list}>
                  {all.slice(0, LIST_COUNT).map((s) => (
                    <li key={s.id} data-key={s.id}>
                      <span
                        className="line op-badge"
                        style={{ '--who': OPERATORS[s.operator].colour } as CSSProperties}
                      >
                        {OPERATORS[s.operator].name}
                      </span>
                      <span className="destination">
                        {formatDistance(s.distance)} {directionText(s.bearing)}
                        {s.rangeKm !== null && <span className="muted"> · {formatRange(s.rangeKm)}</span>}
                      </span>
                      <span className="time scooter-walk">
                        <span>
                          <WalkIcon /> {walkMinutes(s.distance)} min
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              <p className="card-foot situations" />
            </section>
          </>
        )}
        {/* The map card is there from the start: the map shows its own skeleton until the tiles and the scooters are in. */}
        <section className="card board scooter-map-card" aria-label="Kart">
          <header className="card-head">
            <h2>{place}</h2>
            <span className="walk">innen {range < 1000 ? `${range} m` : `${range / 1000} km`}</span>
          </header>
          <div className="scooter-map-wrap">
            <PlaceMap
              point={home}
              zoom={zoom}
              className="scooter-map"
              attribution
              markers={markers}
              pending={!data && !error}
            />
            <div className="map-zoom" role="group" aria-label="Zoom">
              <button
                type="button"
                className="pill round"
                disabled={range <= SCOOTER_RANGE_MIN_M}
                onClick={() => setRange((r) => Math.max(SCOOTER_RANGE_MIN_M, r - SCOOTER_RANGE_STEP_M))}
              >
                <Icon name="plus" label="Zoom inn" />
              </button>
              <button
                type="button"
                className="pill round"
                disabled={range >= SCOOTER_RANGE_MAX_M}
                onClick={() => setRange((r) => Math.min(SCOOTER_RANGE_MAX_M, r + SCOOTER_RANGE_STEP_M))}
              >
                <Icon name="minus" label="Zoom ut" />
              </button>
            </div>
          </div>
          {prices.length > 0 && (
            <ul className="scooter-prices" aria-label="Priser">
              {prices.map((p) => (
                <li key={p.key}>
                  <span>{p.name}</span>
                  <span>{p.price}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="credit">Sparkesykler fra Entur (Voi, Ryde og Bolt)</p>
    </section>
  );
}
