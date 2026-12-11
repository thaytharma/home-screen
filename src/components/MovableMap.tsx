import { useLayoutEffect, useRef, useState } from 'react';
import { useMapGestures } from '../hooks';
import { clampCentre, type MapMove, movedCentre, type Point } from '../lib/places';
import { Icon } from './Icon';
import { PlaceMap } from './PlaceMap';

// From the city around the place (z13) to the house (z18, z16 tiles scaled up).
const MIN_ZOOM = 13;
const MAX_ZOOM = 18;
const START_ZOOM = 16;
// The map stays within this distance of the place, so it cannot get lost.
const MAX_PAN_M = 5000;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

type Props = { point: Point; className: string; href: string; label: string };

/** A place map you can drag and pinch, with zoom buttons, back to the place, and a Google Maps link. */
export function MovableMap({ point, className, href, label }: Props) {
  const [centre, setCentre] = useState(point);
  const [zoom, setZoom] = useState(START_ZOOM);
  const wrap = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const moved = centre.lat !== point.lat || centre.lon !== point.lon || zoom !== START_ZOOM;

  // A new place (another event in the same panel) starts at the place again.
  const [shownPoint, setShownPoint] = useState(point);
  if (shownPoint !== point) {
    setShownPoint(point);
    setCentre(point);
    setZoom(START_ZOOM);
  }

  // The new view is drawn in the same frame as the gesture transform is cleared: no jump.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the view changes.
  useLayoutEffect(() => {
    if (layer.current) layer.current.style.transform = '';
  }, [centre, zoom]);

  useMapGestures(wrap, layer, {
    onMove: (m: MapMove) => {
      const el = wrap.current;
      if (!el) return;
      const next = clampZoom(zoom + Math.log2(m.scale));
      const real = { ...m, scale: 2 ** (next - zoom) };
      setCentre(clampCentre(movedCentre(centre, zoom, real, el.offsetWidth, el.offsetHeight), point, MAX_PAN_M));
      setZoom(next);
    },
    onTap: () => {},
  });

  // A button tap goes to the next whole zoom (a pinch can stop between two).
  const step = (dir: 1 | -1) => setZoom((z) => clampZoom(dir > 0 ? Math.floor(z + 1e-6) + 1 : Math.ceil(z - 1e-6) - 1));

  return (
    <div className={`movable-map ${className}`} ref={wrap}>
      <PlaceMap point={centre} zoom={zoom} pin={point} layerRef={layer} className="movable-tiles" attribution />
      <a className="place-open" href={href} target="_blank" rel="noreferrer" aria-label={label}>
        Åpne i Google Maps
      </a>
      <div className="map-zoom">
        <button type="button" className="pill round" disabled={zoom >= MAX_ZOOM} onClick={() => step(1)}>
          <Icon name="plus" label="Zoom inn" />
        </button>
        <button type="button" className="pill round" disabled={zoom <= MIN_ZOOM} onClick={() => step(-1)}>
          <Icon name="minus" label="Zoom ut" />
        </button>
        {moved && (
          <button
            type="button"
            className="pill round"
            onClick={() => {
              setCentre(point);
              setZoom(START_ZOOM);
            }}
          >
            <Icon name="locate-fixed" label="Tilbake til stedet" />
          </button>
        )}
      </div>
    </div>
  );
}
