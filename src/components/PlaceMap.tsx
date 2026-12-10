import { useEffect, useRef, useState } from 'react';
import type { CalendarEvent } from '../lib/calendar';
import { locate, type Point, tilesAround } from '../lib/places';

/** The map point of an event: from the calendar app, else a search for the place. */
export function usePlace(event: CalendarEvent): { point: Point | null; done: boolean } {
  const [state, setState] = useState<{ point: Point | null; done: boolean }>(() =>
    event.geo ? { point: event.geo, done: true } : { point: null, done: !event.location },
  );
  const { geo, location } = event;
  useEffect(() => {
    if (geo) {
      setState({ point: geo, done: true });
      return;
    }
    if (!location) return;
    let alive = true;
    locate(location)
      .then((point) => alive && setState({ point, done: true }))
      .catch(() => alive && setState({ point: null, done: true }));
    return () => {
      alive = false;
    };
  }, [geo, location]);
  return state;
}

type Props = { point: Point; zoom?: number; className?: string; attribution?: boolean };

/** OpenStreetMap tiles around a point, with a pin in the middle. Sized by its CSS. */
export function PlaceMap({ point, zoom = 15, className = '', attribution = false }: Props) {
  const box = useRef<HTMLDivElement>(null);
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
  return (
    <div ref={box} className={`place-map ${className}`} aria-hidden="true">
      {tiles.map((t) => (
        <img key={t.url} src={t.url} alt="" style={{ left: t.left, top: t.top }} draggable={false} />
      ))}
      <span className="place-pin" />
      {attribution && <span className="place-credit">© OpenStreetMap</span>}
    </div>
  );
}
