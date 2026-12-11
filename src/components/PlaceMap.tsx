import { useEffect, useRef, useState } from 'react';
import { type Point, tilesAround, worldPixel } from '../lib/places';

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
};

/** OpenStreetMap tiles around a point, with a pin in the middle. Sized by its CSS. */
export function PlaceMap({ point, zoom = 15, className = '', attribution = false, href, label, markers = [] }: Props) {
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
  const tiles = size.w > 0 ? tilesAround(point, zoom, size.w, size.h) : [];
  const content = (
    <>
      {tiles.map((t) => (
        <img key={t.url} src={t.url} alt="" style={{ left: t.left, top: t.top }} draggable={false} />
      ))}
      {markers.length > 0 && <MarkerDots centre={point} zoom={zoom} markers={markers} />}
      <span className="place-pin" />
      {attribution && <span className="place-credit">© OpenStreetMap</span>}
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

// calc() from the centre, so the dots need no size: they stay right when the map resizes.
function MarkerDots({ centre, zoom, markers }: { centre: Point; zoom: number; markers: Marker[] }) {
  const c = worldPixel(centre, zoom);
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
            }}
          />
        );
      })}
    </>
  );
}
