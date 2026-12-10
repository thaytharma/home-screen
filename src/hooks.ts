import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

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
