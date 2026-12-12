import { type RefObject, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CalendarEvent } from './lib/calendar';
import { fetchJourney, type Journey, wantsJourney } from './lib/journey';
import { locate, type MapMove, type Point } from './lib/places';
import { keepSame } from './lib/keepSame';
import { livePending, onPending, type Pending, readPending } from './lib/calendarEdit';
import { applyTheme, currentTheme, subscribeTheme, type Theme } from './lib/theme';
import { fetchTripPages, savedTripPages, type TripPage } from './lib/trips';
import { fetchEventWeather, type WeatherPoint, wantsEventWeather } from './lib/weather';

/**
 * The device time, updated on each whole step of intervalMs (10 s steps fall on :00, :10 ...),
 * so the clock turns with the device clock, not up to a step late. Safari pauses timers in the
 * background and while the iPad sleeps, so the time also updates at once when the page shows again.
 */
/** The local calendar changes the feed (made at `updated`) does not have yet. */
export function usePending(updated: string | undefined): Pending[] {
  const [list, setList] = useState(readPending);
  useEffect(() => onPending(() => setList(readPending())), []);
  // Each minute: old changes drop out on their own.
  const minute = Math.floor(useNow(60_000).getTime() / 60_000);
  const [live, setLive] = useState<Pending[]>([]);
  useEffect(() => {
    const next = livePending(list, updated, minute * 60_000 + 59_999);
    setLive((prev) => (prev.length === next.length && prev.every((p, i) => p === next[i]) ? prev : next));
  }, [list, updated, minute]);
  return live;
}

export function useNow(intervalMs = 10_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      clearTimeout(timer);
      setNow(new Date());
      // A small margin, so the timer never fires just before the step.
      timer = setTimeout(tick, intervalMs - (Date.now() % intervalMs) + 25);
    };
    const onShow = () => {
      if (document.visibilityState !== 'hidden') tick();
    };
    tick();
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('focus', onShow);
    };
  }, [intervalMs]);
  return now;
}

// Touch and mouse events, not pointer events: Safari 12 has none.
const ACTIVITY = ['touchstart', 'mousedown', 'mousemove', 'wheel', 'keydown', 'scroll'];

/**
 * True after ms with no touch, mouse, key or scroll on the page. Any activity makes it false at once,
 * except on elements that match ignore: those call wake() themselves.
 */
export function useIdle(ms: number, ignore?: string): [boolean, () => void] {
  const [idle, setIdle] = useState(false);
  const wakeRef = useRef(() => {});
  useEffect(() => {
    let last = Date.now();
    let isIdle = false;
    const wake = () => {
      last = Date.now();
      if (isIdle) {
        isIdle = false;
        setIdle(false);
      }
    };
    wakeRef.current = wake;
    const onActivity = (e: Event) => {
      const target = e.target;
      if (ignore && target instanceof Element && target.closest(ignore)) return;
      wake();
    };
    // Capture, so a scroll inside a list counts too (scroll does not bubble).
    for (const type of ACTIVITY) window.addEventListener(type, onActivity, { capture: true, passive: true });
    const id = setInterval(() => {
      if (!isIdle && Date.now() - last >= ms) {
        isIdle = true;
        setIdle(true);
      }
    }, 1000);
    return () => {
      clearInterval(id);
      for (const type of ACTIVITY) window.removeEventListener(type, onActivity, { capture: true });
    };
  }, [ms, ignore]);
  return [idle, () => wakeRef.current()];
}

/** True while the media query matches. addListener, not addEventListener: Safari 12. */
export function useMedia(query: string): boolean {
  const get = () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addListener(onChange);
    return () => list.removeListener(onChange);
  }, [query]);
  return matches;
}

/**
 * Closes a full view after ms, and on Escape. restartOn restarts the timer
 * (a tap in the calendar), so it does not close while you look around.
 */
export function useAutoClose(onClose: () => void, ms: number, restartOn: unknown = null): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: restartOn only restarts the timer.
  useEffect(() => {
    const id = setTimeout(onClose, ms);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, ms, restartOn]);
}

export type Polled<T> = { data: T | null; error: string | null; updated: Date | null };

// Loads now, then again every intervalMs and when the tab becomes visible.
// Keeps the last good data when a refresh fails.
// Parts that did not change keep their old objects (keepSame), so memos and effects that
// depend on them do not run again, and a poll with nothing new does not render at all.
export function usePolling<T>(load: (signal: AbortSignal) => Promise<T>, intervalMs: number): Polled<T> {
  const [state, setState] = useState<Polled<T>>({ data: null, error: null, updated: null });

  useEffect(() => {
    let controller = new AbortController();
    const run = () => {
      controller.abort();
      controller = new AbortController();
      load(controller.signal)
        .then((fresh) =>
          setState((s) => {
            const data = keepSame(s.data, fresh);
            return data === s.data && s.error === null ? s : { data, error: null, updated: new Date() };
          }),
        )
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          setState((s) => ({ ...s, error: e instanceof Error ? e.message : String(e) }));
        });
    };
    run();
    // No fetches while the page is hidden (a phone in the pocket); it loads again when shown.
    const id = setInterval(() => document.visibilityState !== 'hidden' && run(), intervalMs);
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load, intervalMs]);

  return state;
}

const reducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Smooth list updates: rows that stay slide to their new place, new rows fade in.
// Rows need a data-key. offsetTop ignores transforms, so a running slide does not
// disturb the next measure. Only transform and opacity move: cheap on the old iPad.
export function useFlip(ref: RefObject<HTMLElement | null>): void {
  const last = useRef<Map<string, { x: number; y: number }> | null>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const before = last.current;
    const now = new Map<string, { x: number; y: number }>();
    const animate = before !== null && !reducedMotion();
    const rows = list.children;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] as HTMLElement;
      const key = row.getAttribute('data-key');
      if (!key) continue;
      const pos = { x: row.offsetLeft, y: row.offsetTop };
      now.set(key, pos);
      if (!animate || !before) continue;
      const old = before.get(key);
      // New here, or moved in from the hidden overflow column: fade in.
      if (!old || old.x !== pos.x) {
        if (!old) {
          row.classList.remove('row-enter');
          void row.offsetWidth;
          row.classList.add('row-enter');
        }
        continue;
      }
      const dy = old.y - pos.y;
      if (dy === 0) continue;
      row.style.transition = 'none';
      row.style.transform = `translateY(${dy}px)`;
      void row.offsetWidth;
      row.style.transition = 'transform 0.5s ease';
      row.style.transform = '';
    }
    last.current = now;
  });
}

/** The trip pages of tharmapalan.com/trips: the saved list at once, then a fresh one. */
export function useTripPages(): TripPage[] {
  const [pages, setPages] = useState<TripPage[]>(savedTripPages);
  useEffect(() => {
    const ctrl = new AbortController();
    fetchTripPages(ctrl.signal)
      .then(setPages)
      .catch(() => {
        // Offline or not deployed: keep the saved list.
      });
    return () => ctrl.abort();
  }, []);
  return pages;
}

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

const JOURNEY_REFRESH_MS = 2 * 60_000;

/** The trip from home to an open event, updated every 2 min (delays change). Null: no trip to show. */
export function useJourney(event: CalendarEvent, home: Point | undefined, to: Point | null): Journey | null {
  const [journey, setJourney] = useState<Journey | null>(null);
  const want = !!home && !!to && wantsJourney(event, home, to, new Date());
  const { start } = event;
  // Plain numbers as deps: the point and home objects can be new on each render.
  const toLat = to?.lat;
  const toLon = to?.lon;
  const homeLat = home?.lat;
  const homeLon = home?.lon;
  useEffect(() => {
    setJourney(null);
    if (!want || homeLat === undefined || homeLon === undefined || toLat === undefined || toLon === undefined) return;
    let controller = new AbortController();
    const run = () => {
      controller.abort();
      controller = new AbortController();
      fetchJourney({ lat: homeLat, lon: homeLon }, { lat: toLat, lon: toLon }, new Date(start), controller.signal)
        .then(setJourney)
        // No trip is fine: the event shows without it.
        .catch(() => undefined);
    };
    run();
    const id = setInterval(run, JOURNEY_REFRESH_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [want, homeLat, homeLon, toLat, toLon, start]);
  return journey;
}

/** The forecast at the event's place and start, once per open event. Null: none to show. */
export function useEventWeather(event: CalendarEvent, at: Point | null): WeatherPoint | null {
  const [point, setPoint] = useState<WeatherPoint | null>(null);
  const { start, end, allDay } = event;
  const want = !!at && wantsEventWeather({ start, end, allDay }, new Date());
  const lat = at?.lat;
  const lon = at?.lon;
  useEffect(() => {
    setPoint(null);
    if (!want || lat === undefined || lon === undefined) return;
    const controller = new AbortController();
    // An event that runs now gets the weather for now, not for its start.
    const when = new Date(Math.max(Date.now(), new Date(start).getTime()));
    fetchEventWeather(lat, lon, when, controller.signal)
      .then(setPoint)
      .catch(() => undefined);
    return () => controller.abort();
  }, [want, lat, lon, start]);
  return point;
}

// Skeleton timing. Below about 300 ms a load feels instant, so an opened view
// waits that long before it shows bars. A skeleton that shows stays at least
// 500 ms, so it never flashes. A first load with an empty screen shows it at once.
export const SKELETON_DELAY_MS = 300;
const SKELETON_MIN_MS = 500;
/** The main screen waits for all sections, but never longer than this. */
export const SKELETON_MAX_MS = 5000;

/** 'wait': frames only, no bars yet. 'show': the skeleton. 'done': the content. */
export type SkeletonPhase = 'wait' | 'show' | 'done';

type SkeletonTiming = { delay?: number; minMs?: number; maxMs?: number };

/** Only for the first load: after 'done' it never goes back, refreshes keep the old data. */
export function useSkeleton(
  loading: boolean,
  { delay = 0, minMs = SKELETON_MIN_MS, maxMs }: SkeletonTiming = {},
): SkeletonPhase {
  const [phase, setPhase] = useState<SkeletonPhase>(() => (!loading ? 'done' : delay > 0 ? 'wait' : 'show'));
  const shownAt = useRef(phase === 'show' ? Date.now() : 0);

  useEffect(() => {
    if (phase === 'done') return;
    if (phase === 'wait') {
      if (!loading) {
        setPhase('done');
        return;
      }
      const id = setTimeout(() => {
        shownAt.current = Date.now();
        setPhase('show');
      }, delay);
      return () => clearTimeout(id);
    }
    if (loading) return;
    const left = shownAt.current + minMs - Date.now();
    if (left <= 0) {
      setPhase('done');
      return;
    }
    const id = setTimeout(() => setPhase('done'), left);
    return () => clearTimeout(id);
  }, [phase, loading, delay, minMs]);

  useEffect(() => {
    if (maxMs === undefined) return;
    const id = setTimeout(() => setPhase('done'), maxMs);
    return () => clearTimeout(id);
  }, [maxMs]);

  // Loaded within the delay: straight to the content, without one frame of skeleton.
  return phase === 'wait' && !loading ? 'done' : phase;
}

type GestureHandlers = { onMove: (move: MapMove) => void; onTap: (x: number, y: number) => void };

// Drag, pinch and wheel on a map. While the fingers move, only the layer moves (a transform, no
// React render: smooth on the old iPad); on release onMove gets the whole move once. A short touch
// that hardly moves is a tap. Touch and mouse events, not pointer events: iOS 12 has none.
// Native listeners with passive: false, so the page does not scroll or zoom under the map.
export function useMapGestures(
  box: RefObject<HTMLElement | null>,
  layer: RefObject<HTMLElement | null>,
  handlers: GestureHandlers,
): void {
  const latest = useRef(handlers);
  latest.current = handlers;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let origin = { x: 0, y: 0 };
    let startDist = 0;
    let startAt = 0;
    let fingers = 0;
    let move: MapMove | null = null;
    let rect = el.getBoundingClientRect();
    const local = (x: number, y: number) => ({ x: x - rect.left, y: y - rect.top });
    const centreOf = (list: TouchList) => {
      const a = local(list[0].clientX, list[0].clientY);
      if (list.length < 2) return { ...a, dist: 0 };
      const b = local(list[1].clientX, list[1].clientY);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, dist: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    const show = (m: MapMove) => {
      const l = layer.current;
      if (!l) return;
      l.style.transformOrigin = `${m.ox}px ${m.oy}px`;
      l.style.transform = `translate(${m.dx}px, ${m.dy}px) scale(${m.scale})`;
    };
    const start = (list: TouchList) => {
      rect = el.getBoundingClientRect();
      const c = centreOf(list);
      origin = { x: c.x, y: c.y };
      startDist = c.dist;
      fingers = list.length;
      move = null;
    };
    const commit = () => {
      if (move && (Math.abs(move.dx) > 1 || Math.abs(move.dy) > 1 || Math.abs(move.scale - 1) > 0.01)) {
        latest.current.onMove(move);
      }
      move = null;
    };
    const onStart = (e: TouchEvent) => {
      if ((e.target as Element).closest('button, a')) return;
      e.preventDefault();
      if (move) commit();
      start(e.touches);
      if (e.touches.length === 1) startAt = Date.now();
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!fingers) return;
      e.preventDefault();
      if (e.touches.length !== fingers) {
        commit();
        start(e.touches);
        return;
      }
      const c = centreOf(e.touches);
      const scale = startDist > 0 && c.dist > 0 ? c.dist / startDist : 1;
      move = { dx: c.x - origin.x, dy: c.y - origin.y, scale, ox: origin.x, oy: origin.y };
      show(move);
    };
    const onEnd = (e: TouchEvent) => {
      if (!fingers) return;
      if (e.touches.length > 0) {
        commit();
        start(e.touches);
        return;
      }
      const tap =
        fingers === 1 && Date.now() - startAt < 500 && (!move || (Math.abs(move.dx) < 8 && Math.abs(move.dy) < 8));
      fingers = 0;
      if (tap) {
        move = null;
        latest.current.onTap(origin.x, origin.y);
      } else commit();
    };
    // Mouse: drag with the button down, a click is a tap, the wheel zooms around the cursor.
    let mouse = false;
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0 || (e.target as Element).closest('button, a')) return;
      e.preventDefault();
      rect = el.getBoundingClientRect();
      origin = local(e.clientX, e.clientY);
      move = null;
      mouse = true;
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!mouse) return;
      const p = local(e.clientX, e.clientY);
      move = { dx: p.x - origin.x, dy: p.y - origin.y, scale: 1, ox: origin.x, oy: origin.y };
      show(move);
    };
    const onUp = () => {
      if (!mouse) return;
      mouse = false;
      if (!move || (Math.abs(move.dx) < 4 && Math.abs(move.dy) < 4)) {
        move = null;
        latest.current.onTap(origin.x, origin.y);
      } else commit();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      rect = el.getBoundingClientRect();
      const p = local(e.clientX, e.clientY);
      latest.current.onMove({ dx: 0, dy: 0, scale: Math.exp(-e.deltaY / 300), ox: p.x, oy: p.y });
    };
    const opts = { passive: false };
    el.addEventListener('touchstart', onStart, opts);
    el.addEventListener('touchmove', onTouchMove, opts);
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onUp);
    el.addEventListener('wheel', onWheel, opts);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onUp);
      el.removeEventListener('wheel', onWheel);
    };
  }, [box, layer]);
}

/** Light by day, dark at night: checked every minute, and set on <html> for the CSS. */
export function useTheme(): Theme {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme);
  useLayoutEffect(() => applyTheme(theme), [theme]);
  return theme;
}
