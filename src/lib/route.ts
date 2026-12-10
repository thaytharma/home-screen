// One URL per view, so a reload or a shared link opens the same view:
//   /hjem/                       main screen
//   /hjem/vær                    full weather
//   /hjem/kalender/2026-12-10    calendar on a day
//   /hjem/stopp/falck-ytters-plass  all departures from one stop
// Uses the history API only: no router library, and it works on iOS 12.
import { useCallback, useEffect, useState } from 'react';

export type Route =
  | { view: 'home' }
  | { view: 'weather' }
  | { view: 'calendar'; day?: string }
  | { view: 'stop'; stop: string };

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const VIEW_KEY = 'hjem.view';
const DAY_KEY = 'hjem.calendarDay';
const MODE_KEY = 'hjem.calendarMode';
// Marks the history steps this page load made. Only those are closed with a back
// step; any other step (from before a reload, or another page) could leave the app.
const PAGE_ID = `${Date.now()}-${Math.random()}`;
type StepState = { hjem?: string } | null;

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
  let path = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // A broken escape: treat it as the main screen.
    return { view: 'home' };
  }
  const [first = '', second = ''] = path.split('/').filter(Boolean);
  if (first === 'vær' || first === 'vaer') return { view: 'weather' };
  if (first === 'kalender') return DAY.test(second) ? { view: 'calendar', day: second } : { view: 'calendar' };
  if (first === 'stopp' && second) return { view: 'stop', stop: second };
  return { view: 'home' };
}

export function routePath(route: Route): string {
  if (route.view === 'weather') return `${BASE}/vær`;
  if (route.view === 'calendar') return `${BASE}/kalender${route.day ? `/${route.day}` : ''}`;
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

export type CalendarMode = 'month' | 'week';

/** Month or week view. Kept on the device, so the wall iPad keeps the choice. */
export function calendarMode(): CalendarMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'week' ? 'week' : 'month';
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
  if (restored.view !== 'home') window.history.pushState({ hjem: PAGE_ID }, '', routePath(restored));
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
    // pathname is percent-encoded ("v%C3%A6r"), so compare the encoded form.
    if (encodeURI(path) !== window.location.pathname) {
      if (replace) window.history.replaceState(window.history.state, '', path);
      else window.history.pushState({ hjem: PAGE_ID }, '', path);
    }
    setRoute(next);
  }, []);

  /** Back to the main screen: a browser back step when we opened the view, so Back works too. */
  const home = useCallback(() => {
    const state = window.history.state as StepState;
    if (state?.hjem === PAGE_ID) window.history.back();
    else {
      window.history.replaceState(null, '', routePath({ view: 'home' }));
      setRoute({ view: 'home' });
    }
  }, []);

  return { route, go, home };
}
