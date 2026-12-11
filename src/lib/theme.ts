// Light by day, dark the rest of the time (the wall iPad lights the hallway less at night).

const osloHour = new Intl.DateTimeFormat('nb-NO', { hour: 'numeric', hour12: false, timeZone: 'Europe/Oslo' });

// Light from 09:00 to 19:59. index.html has the same hours, so the first frame is right.
export const LIGHT = { from: 9, to: 20 };

export type Theme = 'light' | 'dark';

export function themeAt(now: Date): Theme {
  const hour = Number(osloHour.format(now)) % 24;
  return hour >= LIGHT.from && hour < LIGHT.to ? 'light' : 'dark';
}

// The status bar and browser chrome follow the page background.
const THEME_COLOR: Record<Theme, string> = { light: '#eef1f5', dark: '#0b0f14' };

// One timer for the whole page, however many maps ask: it runs only while someone listens.
let current: Theme = themeAt(new Date());
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

const check = () => {
  const next = themeAt(new Date());
  if (next === current) return;
  current = next;
  for (const l of listeners) l();
};

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
  }
  check();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
      document.removeEventListener('visibilitychange', check);
    }
  };
}

export const currentTheme = (): Theme => current;

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (root.classList.contains('light') !== (theme === 'light')) root.classList.toggle('light', theme === 'light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', THEME_COLOR[theme]);
}
