import { type CSSProperties, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { SKELETON_DELAY_MS, useAutoClose, useFlip, useMapGestures, usePolling, useSkeleton } from '../hooks';
import { clampCentre, type MapMove, movedCentre, type Point, worldPixel } from '../lib/places';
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

const clampRange = (r: number) => Math.min(SCOOTER_RANGE_MAX_M, Math.max(SCOOTER_RANGE_MIN_M, r));

/** A zoom button tap: to the next 50 m step (a pinch can leave the range between steps). */
function step(range: number, dir: 1 | -1): number {
  const s = SCOOTER_RANGE_STEP_M;
  const next = dir > 0 ? Math.floor(range / s + 1e-6) * s + s : Math.ceil(range / s - 1e-6) * s - s;
  return clampRange(next);
}

/** "250 m" or "1 km", rounded to 10 m. */
function rangeText(range: number): string {
  const m = Math.round(range / 10) * 10;
  return m < 1000 ? `${m} m` : `${(m / 1000).toString().replace('.', ',')} km`;
}

/** E-scooters near home: a map with a dot per scooter, and the nearest as a board. */
export function ScootersFull({ home, place, onClose }: Props) {
  // Only polled while the view is open: the main screen does not need it.
  const { lat, lon } = home;
  // Zoom changes the range, and the map follows it so the dots fill what you see.
  // One fetch covers the widest range; a zoom tap only filters, so it needs no new download.
  const [range, setRange] = useState(SCOOTER_RANGE_M);
  const zoom = scooterZoom(range);
  // Drag to move the map (kept within the fetched 1 km), pinch or wheel to zoom, tap a dot for details.
  const [centre, setCentre] = useState<Point>(home);
  const [picked, setPicked] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const moved = centre.lat !== home.lat || centre.lon !== home.lon;
  const load = useCallback(
    (signal: AbortSignal) => fetchScooters({ lat, lon }, signal, SCOOTER_RANGE_MAX_M),
    [lat, lon],
  );
  const { data, error } = usePolling<Scooter[]>(load, SCOOTER_REFRESH_MS);
  const phase = useSkeleton(!data && !error, { delay: SKELETON_DELAY_MS });
  const list = useRef<HTMLOListElement>(null);
  useFlip(list);
  // A zoom tap starts the auto-close timer again, so the view stays open while in use.
  useAutoClose(onClose, STOP_AUTO_CLOSE_MS, `${range} ${centre.lat} ${centre.lon} ${picked}`);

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
  // The map shows every scooter fetched (1 km), so a drag finds more; the list and counts keep the range.
  const onMap = only ? (data ?? []).filter((s) => s.operator === only) : (data ?? []);
  const pick = onMap.find((s) => s.id === picked) ?? null;

  // The new view is drawn in the same frame as the layer's gesture transform is cleared: no jump.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the view changes.
  useLayoutEffect(() => {
    if (layer.current) layer.current.style.transform = '';
  }, [centre, range]);

  useMapGestures(wrap, layer, {
    onMove: (m: MapMove) => {
      const el = wrap.current;
      if (!el) return;
      const next = clampRange(range / m.scale);
      // Keep the pinch point under the fingers: the scale the map really made, after the clamp.
      const real = { ...m, scale: range / next };
      setCentre(
        clampCentre(movedCentre(centre, zoom, real, el.offsetWidth, el.offsetHeight), home, SCOOTER_RANGE_MAX_M),
      );
      setRange(next);
    },
    onTap: (x, y) => {
      const el = wrap.current;
      if (!el) return;
      // The nearest dot within a finger's reach (22 px), else the tap clears the details.
      const c = worldPixel(centre, zoom);
      let best: { id: string; d: number } | null = null;
      for (const s of onMap) {
        const p = worldPixel(s, zoom);
        const d = Math.hypot(p.x - c.x + el.offsetWidth / 2 - x, p.y - c.y + el.offsetHeight / 2 - y);
        if (d < 22 && (!best || d < best.d)) best = { id: s.id, d };
      }
      setPicked(best ? best.id : null);
    },
  });

  const markers = onMap.map((s) => ({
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
            <span className="walk">innen {rangeText(range)}</span>
          </header>
          <div className="scooter-map-wrap" ref={wrap}>
            <PlaceMap
              point={centre}
              pin={moved ? home : undefined}
              layerRef={layer}
              selected={picked}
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
                onClick={() => setRange((r) => step(r, -1))}
              >
                <Icon name="plus" label="Zoom inn" />
              </button>
              <button
                type="button"
                className="pill round"
                disabled={range >= SCOOTER_RANGE_MAX_M}
                onClick={() => setRange((r) => step(r, 1))}
              >
                <Icon name="minus" label="Zoom ut" />
              </button>
              {moved && (
                <button type="button" className="pill round" onClick={() => setCentre(home)}>
                  <Icon name="locate-fixed" label="Tilbake til hjemme" />
                </button>
              )}
            </div>
            {pick && (
              <p className="map-info" aria-live="polite">
                <span className="line op-badge" style={{ '--who': OPERATORS[pick.operator].colour } as CSSProperties}>
                  {OPERATORS[pick.operator].name}
                </span>
                <span className="map-info-text">
                  {formatDistance(pick.distance)} {directionText(pick.bearing)}
                  {pick.rangeKm !== null && <span className="muted"> · {formatRange(pick.rangeKm)}</span>}
                </span>
                <span className="map-info-walk">
                  <WalkIcon /> {walkMinutes(pick.distance)} min
                </span>
              </p>
            )}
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
