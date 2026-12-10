import { useEffect, useRef, useState } from 'react';
import { type Point, tilesAround } from '../lib/places';

type Props = {
  point: Point;
  zoom?: number;
  className?: string;
  attribution?: boolean;
  /** Makes the map a link (opens in a new tab). */
  href?: string;
  label?: string;
};

/** OpenStreetMap tiles around a point, with a pin in the middle. Sized by its CSS. */
export function PlaceMap({ point, zoom = 15, className = '', attribution = false, href, label }: Props) {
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
