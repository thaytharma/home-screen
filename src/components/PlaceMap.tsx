import { useEffect, useRef, useState } from 'react';
import { SKELETON_DELAY_MS, useSkeleton } from '../hooks';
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
  const tiles = size.w > 0 ? tilesAround(point, tileZoom, layerW, layerH) : [];
  // Tiles that loaded (or failed): the skeleton stays until all of them are in.
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  const done = (url: string) => setLoaded((old) => (old.has(url) ? old : new Set(old).add(url)));
  const ready = tiles.length > 0 && tiles.every((t) => loaded.has(t.url));
  const phase = useSkeleton(!ready || pending, { delay: SKELETON_DELAY_MS, maxMs: MAP_SKELETON_MAX_MS });
  const content = (
    <>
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
      {phase === 'done' && markers.length > 0 && <MarkerDots centre={point} zoom={zoom} markers={markers} />}
      <span className="place-pin" />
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
function MarkerDots({ centre, zoom, markers }: { centre: Point; zoom: number; markers: Marker[] }) {
  const c = worldPixel(centre, zoom);
  const size = dotSize(zoom);
  const ring = size < 10 ? 1 : 2;
  return (
    <>
      {markers.map((m) => {
        const p = worldPixel(m.point, zoom);
        return (
          <span
            key={m.id}
            className="place-dot"
            title={m.label}
            style={{
              left: `calc(50% + ${Math.round(p.x - c.x)}px)`,
              top: `calc(50% + ${Math.round(p.y - c.y)}px)`,
              background: m.colour,
              width: size,
              height: size,
              marginLeft: -size / 2,
              marginTop: -size / 2,
              borderWidth: ring,
            }}
          />
        );
      })}
    </>
  );
}
