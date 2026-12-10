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
