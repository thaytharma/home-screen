import { memo, useMemo } from 'react';
import { particles } from '../lib/precipitation';
import type { PrecipitationNow } from '../lib/weather';

/** A quiet rain or snow layer behind the boards, only while it falls now. */
export const Precipitation = memo(function Precipitation({ now }: { now: PrecipitationNow | null }) {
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
});
