import { type RefObject, useEffect, useRef, useState } from 'react';
import { SKELETON_DELAY_MS, useSkeleton, useTheme } from '../hooks';
import { dotSize, type Point, tilesAround, worldPixel } from '../lib/places';

// Esri's dark grey base has data up to z16; closer zooms scale those tiles up.
const MAX_TILE_ZOOM = 16;

// A map that has not loaded its tiles never stays a skeleton longer than this.
const MAP_SKELETON_MAX_MS = 8000;

export type Marker = { id: string; point: Point; colour: string; label?: string };

type Props = {
  point: Point;
  zoom?: number;
  className?: string;
  attribution?: boolean;
  /** Makes the map a link (opens in a new tab). */
  href?: string;
  label?: string;
  /** Dots on the map, placed from the centre point. */
  markers?: Marker[];
  /** The dots are still loading: the map stays a skeleton until they come. */
  pending?: boolean;
  /** Where the pin goes, when the map is panned away from it. Default: the centre. */
  pin?: Point;
  /** The layer with the tiles, dots and pin: a drag or pinch moves it with a transform. */
  layerRef?: RefObject<HTMLSpanElement>;
  /** The dot drawn larger, with a white ring. */
  selected?: string | null;
};

/** Map tiles around a point, with a pin in the middle. Sized by its CSS. */
export function PlaceMap({
  point,
  zoom = 15,
  className = '',
  attribution = false,
  href,
  label,
  markers = [],
  pending = false,
  pin,
  layerRef,
  selected = null,
}: Props) {
  const box = useRef<HTMLDivElement & HTMLAnchorElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const measure = () => {
      const el = box.current;
      if (el)
        setSize((old) =>
          old.w === el.offsetWidth && old.h === el.offsetHeight ? old : { w: el.offsetWidth, h: el.offsetHeight },
        );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  // A fractional zoom loads the next whole zoom (sharper) and scales the tile layer down,
  // or z16 scaled up past it. The layer is larger than the map by 1/scale so it still covers it.
  const tileZoom = Math.min(MAX_TILE_ZOOM, Math.ceil(zoom - 1e-9));
  const scale = 2 ** (zoom - tileZoom);
  const layerW = Math.ceil(size.w / scale);
  const layerH = Math.ceil(size.h / scale);
  const theme = useTheme();
  const tiles = size.w > 0 ? tilesAround(point, tileZoom, layerW, layerH, theme) : [];
  // Tiles that loaded (or failed): the skeleton stays until all of them are in.
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const done = (url: string) => setLoaded((old) => (old.has(url) ? old : new Set(old).add(url)));
  const ready = tiles.length > 0 && tiles.every((t) => loaded.has(t.url));
  const phase = useSkeleton(!ready || pending, { delay: SKELETON_DELAY_MS, maxMs: MAP_SKELETON_MAX_MS });
  const pinAt = pin ? offset(point, pin, zoom) : null;
  const content = (
    <>
      <span className="place-layer" ref={layerRef}>
        <span
          className="place-tiles"
          style={{
            width: layerW,
            height: layerH,
            marginLeft: -layerW / 2,
            marginTop: -layerH / 2,
            transform: scale === 1 ? undefined : `scale(${scale})`,
          }}
        >
          {tiles.map((t) => (
            <img
              key={t.url}
              src={t.url}
              alt=""
              style={{ left: t.left, top: t.top }}
              draggable={false}
              onLoad={() => done(t.url)}
              onError={() => done(t.url)}
            />
          ))}
        </span>
        {phase === 'done' && markers.length > 0 && (
          <MarkerDots centre={point} zoom={zoom} markers={markers} selected={selected} />
        )}
        <span className="place-pin" style={pinAt ? { left: pinAt.left, top: pinAt.top } : undefined} />
      </span>
      {attribution && <span className="place-credit">© Esri, OpenStreetMap</span>}
      <MapCover phase={phase} />
    </>
  );
  if (href)
    return (
      <a ref={box} className={`place-map ${className}`} href={href} target="_blank" rel="noreferrer" aria-label={label}>
        {content}
        <span className="place-open">Åpne i Google Maps</span>
      </a>
    );
  return (
    <div ref={box} className={`place-map ${className}`} aria-hidden="true">
      {content}
    </div>
  );
}

/** Covers the map while it loads; fades away (opacity only) when the tiles are in. */
function MapCover({ phase }: { phase: 'wait' | 'show' | 'done' }) {
  return <span className={`map-sk ${phase}`} aria-hidden="true" />;
}

/** A map that has no place yet (still looking it up): the same skeleton, without tiles. */
export function MapSkeleton({ className = '' }: { className?: string }) {
  const phase = useSkeleton(true, { delay: SKELETON_DELAY_MS });
  return (
    <span className={`place-map ${className}`} role="status" aria-busy="true" aria-label="Henter kartet">
      <MapCover phase={phase} />
    </span>
  );
}

// calc() from the centre, so the dots need no size: they stay right when the map resizes.
function offset(centre: Point, point: Point, zoom: number): { left: string; top: string } {
  const c = worldPixel(centre, zoom);
  const p = worldPixel(point, zoom);
  return { left: `calc(50% + ${Math.round(p.x - c.x)}px)`, top: `calc(50% + ${Math.round(p.y - c.y)}px)` };
}

function MarkerDots({
  centre,
  zoom,
  markers,
  selected,
}: {
  centre: Point;
  zoom: number;
  markers: Marker[];
  selected: string | null;
}) {
  const base = dotSize(zoom);
  return (
    <>
      {markers.map((m) => {
        const on = m.id === selected;
        const size = on ? 18 : base;
        return (
          <span
            key={m.id}
            className={on ? 'place-dot selected' : 'place-dot'}
            title={m.label}
            style={{
              ...offset(centre, m.point, zoom),
              background: m.colour,
              width: size,
              height: size,
              marginLeft: -size / 2,
              marginTop: -size / 2,
              borderWidth: on ? 3 : base < 10 ? 1 : 2,
            }}
          />
        );
      })}
    </>
  );
}
