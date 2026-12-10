import { useEffect, useState } from 'react';

export function useNow(intervalMs = 10_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export type Polled<T> = { data: T | null; error: string | null; updated: Date | null };

// Loads now, then again every intervalMs and when the tab becomes visible.
// Keeps the last good data when a refresh fails.
export function usePolling<T>(load: (signal: AbortSignal) => Promise<T>, intervalMs: number): Polled<T> {
  const [state, setState] = useState<Polled<T>>({ data: null, error: null, updated: null });

  useEffect(() => {
    let controller = new AbortController();
    const run = () => {
      controller.abort();
      controller = new AbortController();
      load(controller.signal)
        .then((data) => setState({ data, error: null, updated: new Date() }))
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          setState((s) => ({ ...s, error: e instanceof Error ? e.message : String(e) }));
        });
    };
    run();
    const id = setInterval(run, intervalMs);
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

/** How many rows fit: the first row has no top border, the others do. */
export function rowsThatFit(height: number, first: number, next: number): number {
  if (first <= 0 || height < first) return 0;
  return 1 + Math.floor((height - first) / Math.max(next, 1));
}

// Every card shows the same number of rows: the most that fit in the tightest
// card. Measured every second and on resize, because notes come and go.
// iOS 12 has no ResizeObserver, so this polls.
export function useEqualRows(selector: string): number | null {
  const [rows, setRows] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      let least: number | null = null;
      const lists = document.querySelectorAll<HTMLElement>(selector);
      for (let i = 0; i < lists.length; i++) {
        const items = lists[i].children;
        if (items.length === 0) continue;
        const first = (items[0] as HTMLElement).offsetHeight;
        const next = items.length > 1 ? (items[1] as HTMLElement).offsetHeight : first + 1;
        const fit = rowsThatFit(lists[i].clientHeight, first, next);
        least = least === null ? fit : Math.min(least, fit);
      }
      setRows((old) => (old === least ? old : least));
    };
    measure();
    const id = setInterval(measure, 1000);
    window.addEventListener('resize', measure);
    return () => {
      clearInterval(id);
      window.removeEventListener('resize', measure);
    };
  }, [selector]);
  return rows;
}
