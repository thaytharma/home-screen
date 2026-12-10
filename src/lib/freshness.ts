import { useEffect } from 'react';
import { refresh } from '../config';

// The script file name has a content hash, so a new deploy gives a new name.
export function scriptHash(html: string): string | null {
  return html.match(/assets\/index-([\w-]+)\.js/)?.[1] ?? null;
}

// Hours until the next nightly reload, in local time.
export function msUntilHour(now: Date, hour: number): number {
  const next = new Date(now);
  next.setHours(hour, 0, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

// The iPad runs this page for weeks. Reload when a new version is deployed,
// and once a night to clear any stuck state.
export function useStayFresh() {
  useEffect(() => {
    const current = scriptHash(document.documentElement.innerHTML);
    const check = async () => {
      try {
        const res = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' });
        const latest = scriptHash(await res.text());
        if (current && latest && latest !== current) location.reload();
      } catch {
        // Offline: try again later.
      }
    };
    const id = setInterval(check, refresh.versionMs);
    const nightly = setTimeout(() => location.reload(), msUntilHour(new Date(), refresh.nightlyReloadHour));
    return () => {
      clearInterval(id);
      clearTimeout(nightly);
    };
  }, []);
}

type WakeLockSentinelLike = { release: () => Promise<void> };
type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
};

// Keeps the screen on where Safari allows it. On older iPadOS, set
// Settings → Display & Brightness → Auto-Lock → Never instead.
export function useWakeLock() {
  useEffect(() => {
    const nav = navigator as WakeLockNavigator;
    if (!nav.wakeLock) return;
    let lock: WakeLockSentinelLike | null = null;
    const request = () => {
      if (document.visibilityState !== 'visible') return;
      nav.wakeLock
        ?.request('screen')
        .then((l) => {
          lock = l;
        })
        .catch(() => {});
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      document.removeEventListener('visibilitychange', request);
      lock?.release().catch(() => {});
    };
  }, []);
}
