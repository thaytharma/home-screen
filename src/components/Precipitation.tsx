import { useMemo } from 'react';
import type { PrecipitationKind, PrecipitationLevel, PrecipitationNow } from '../lib/weather';

// How many drops or flakes at a time. Few on purpose: the iPad Air 1 is slow,
// and the boards must stay easy to read.
const COUNT: Record<PrecipitationKind, Record<PrecipitationLevel, number>> = {
  rain: { light: 18, moderate: 45, heavy: 90 },
  sleet: { light: 16, moderate: 36, heavy: 70 },
  snow: { light: 16, moderate: 40, heavy: 80 },
};

// The same "random" layout on every render, so drops do not jump.
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

type Particle = { left: number; delay: number; duration: number; size: number; opacity: number; snow: boolean };

export function particles(kind: PrecipitationKind, level: PrecipitationLevel): Particle[] {
  const random = seeded(42);
  const list: Particle[] = [];
  const count = COUNT[kind][level];
  for (let i = 0; i < count; i++) {
    // Sleet: every other particle is a flake.
    const snow = kind === 'snow' || (kind === 'sleet' && i % 2 === 0);
    const duration = snow ? 7 + random() * 7 : 0.6 + random() * 0.5;
    list.push({
      left: random() * 100,
      delay: -random() * duration,
      duration,
      size: snow ? 3 + random() * 3 : 12 + random() * 12,
      opacity: snow ? 0.25 + random() * 0.35 : 0.15 + random() * 0.25,
      snow,
    });
  }
  return list;
}

/** A quiet rain or snow layer behind the boards, only while it falls now. */
export function Precipitation({ now }: { now: PrecipitationNow | null }) {
  const kind = now?.kind;
  const level = now?.level;
  const list = useMemo(() => (kind && level ? particles(kind, level) : []), [kind, level]);
  if (list.length === 0) return null;
  return (
    <div className={`precipitation ${kind} ${level}`} aria-hidden="true">
      {list.map((p, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list that never reorders
          key={i}
          className={p.snow ? 'flake' : 'drop'}
          style={{
            left: `${p.left}%`,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            opacity: p.opacity,
            ...(p.snow ? { width: p.size, height: p.size } : { height: p.size }),
          }}
        />
      ))}
    </div>
  );
}
