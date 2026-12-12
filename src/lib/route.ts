// One URL per view, so a reload or a shared link opens the same view:
//   /hjem/                       main screen
//   /hjem/vær                    full weather
//   /hjem/kalender/2026-12-10    calendar on a day
//   /hjem/kalender/2026-12-10/<event id>  one event
//   /hjem/stopp/falck-ytters-plass  all departures from one stop
//   /hjem/sparkesykler           e-scooters near home
// Uses the history API only: no router library, and it works on iOS 12.
import { useCallback, useEffect, useState } from 'react';

export type Route =
  | { view: 'home' }
  | { view: 'weather' }
  | { view: 'scooters' }
  | { view: 'calendar'; day?: string; event?: string }
  | { view: 'stop'; stop: string };

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VIEW_KEY = 'hjem.view';
const DAY_KEY = 'hjem.calendarDay';
const MODE_KEY = 'hjem.calendarMode';
// Marks the history steps this page load made. Only those are closed with a back
// step; any other step (from before a reload, or another page) could leave the app.
// depth counts our steps above the main screen, so Home can go back all of them.
const PAGE_ID = `${Date.now()}-${Math.random()}`;
type StepState = { hjem?: string; depth?: number } | null;

const ownDepth = (): number => {
  const state = window.history.state as StepState;
  return state?.hjem === PAGE_ID ? (state.depth ?? 1) : 0;
};

/** "Falck Ytters plass" → "falck-ytters-plass". */
export function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/å/g, 'a')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function parseRoute(pathname: string): Route {
  const path = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname;
  let parts: string[];
  try {
    // Each part on its own: an event id can hold an escaped "/".
    parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    // A broken escape: treat it as the main screen.
    return { view: 'home' };
  }
  const [first = '', second = '', third = ''] = parts;
  if (first === 'vær' || first === 'vaer') return { view: 'weather' };
  if (first === 'sparkesykler') return { view: 'scooters' };
  if (first === 'kalender') {
    if (!DAY.test(second)) return { view: 'calendar' };
    return third ? { view: 'calendar', day: second, event: third } : { view: 'calendar', day: second };
  }
  if (first === 'stopp' && second) return { view: 'stop', stop: second };
  return { view: 'home' };
}

export function routePath(route: Route): string {
  if (route.view === 'weather') return `${BASE}/vær`;
  if (route.view === 'scooters') return `${BASE}/sparkesykler`;
  if (route.view === 'calendar') {
    if (!route.day) return `${BASE}/kalender`;
    return `${BASE}/kalender/${route.day}${route.event ? `/${encodeURIComponent(route.event)}` : ''}`;
  }
  if (route.view === 'stop') return `${BASE}/stopp/${route.stop}`;
  return `${BASE}/`;
}

function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Private mode on old Safari: nothing is remembered, which is fine.
  }
}

/** The calendar day picked last in this tab, while it is newer than maxAgeMs. */
export function lastCalendarDay(maxAgeMs: number, now = Date.now()): string | null {
  const raw = read(DAY_KEY);
  if (!raw) return null;
  const [day, time] = raw.split('@');
  return DAY.test(day) && now - Number(time) <= maxAgeMs ? day : null;
}

export type CalendarMode = 'month' | 'week' | 'year' | 'day';

/** Day, week, month or year view. Kept on the device, so the wall iPad keeps the choice. */
export function calendarMode(): CalendarMode {
  try {
    const mode = localStorage.getItem(MODE_KEY);
    return mode === 'week' || mode === 'year' || mode === 'day' ? mode : 'month';
  } catch {
    return 'month';
  }
}

export function rememberCalendarMode(mode: CalendarMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Private mode on old Safari: the month view is the default, which is fine.
  }
}

export function rememberCalendarDay(day: string, now = Date.now()): void {
  write(DAY_KEY, `${day}@${now}`);
}

// The URL wins. Only on the bare /hjem/ (the home-screen app starts there) is
// the last view of this tab opened again.
function initialRoute(): Route {
  const route = parseRoute(window.location.pathname);
  if (route.view !== 'home') return route;
  // An unknown path ("/hjem/false") shows the main screen, so give it the main URL.
  const homePath = routePath(route);
  if (window.location.pathname !== homePath) window.history.replaceState(null, '', homePath);
  const saved = read(VIEW_KEY);
  const restored = saved ? parseRoute(saved) : route;
  // The restored view goes on top of /hjem/ as its own step, so closing it (a
  // back step) lands on the main screen and never on the page before this one.
  if (restored.view !== 'home') window.history.pushState({ hjem: PAGE_ID, depth: 1 }, '', routePath(restored));
  return restored;
}

export function useRoute() {
  const [route, setRoute] = useState<Route>(initialRoute);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    write(VIEW_KEY, routePath(route));
  }, [route]);

  /** Open a view. replace: change the URL without a new history step (a picked day). */
  const go = useCallback((next: Route, replace = false) => {
    const path = routePath(next);
    // Compare as routes: the pathname is percent-encoded ("v%C3%A6r").
    if (routePath(parseRoute(window.location.pathname)) !== path) {
      if (replace) window.history.replaceState(window.history.state, '', path);
      else window.history.pushState({ hjem: PAGE_ID, depth: ownDepth() + 1 }, '', path);
    }
    setRoute(next);
  }, []);

  /** Back to the main screen: back over all our steps, so the browser's Back stays in line. */
  const home = useCallback(() => {
    const depth = ownDepth();
    // Show the main screen at once; history.go is async and slow on old iPads.
    setRoute({ view: 'home' });
    if (depth > 0) window.history.go(-depth);
    else {
      window.history.replaceState(null, '', routePath({ view: 'home' }));
      setRoute({ view: 'home' });
    }
  }, []);

  /** One step back (an event back to its calendar), or to `fallback` when we did not open it. */
  const back = useCallback((fallback: Route) => {
    if (ownDepth() > 1) {
      setRoute(fallback);
      window.history.back();
    } else {
      window.history.replaceState(window.history.state, '', routePath(fallback));
      setRoute(fallback);
    }
  }, []);

  return { route, go, home, back };
}
