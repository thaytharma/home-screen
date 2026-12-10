import { useMemo } from 'react';
import { qrShape } from '../lib/qr';

const QUIET = 2;

/** A QR code in the page style: round dots, rounded corner markers and a pin in the middle. */
export function QrCode({ text, className = '' }: { text: string; className?: string }) {
  const { size, dots, eyes, hole } = useMemo(() => qrShape(text), [text]);
  const box = size + QUIET * 2;
  const mid = QUIET + hole.start + hole.side / 2;
  return (
    <svg className={`qr ${className}`} viewBox={`0 0 ${box} ${box}`} role="img" aria-label="QR-kode til Google Maps">
      <g transform={`translate(${QUIET} ${QUIET})`} className="qr-ink">
        {dots.map(([r, c]) => (
          <circle key={`${r}-${c}`} cx={c + 0.5} cy={r + 0.5} r={0.47} />
        ))}
        {eyes.map(([r, c]) => (
          <g key={`${r}-${c}`}>
            <rect
              x={c + 0.5}
              y={r + 0.5}
              width={6}
              height={6}
              rx={1.8}
              fill="none"
              strokeWidth={1}
              className="qr-eye"
            />
            <rect x={c + 2} y={r + 2} width={3} height={3} rx={0.9} />
          </g>
        ))}
      </g>
      {/* The pin, in the colour of whose event it is. */}
      <g transform={`translate(${mid} ${mid})`}>
        <circle r={hole.side / 2 - 0.3} className="qr-badge" />
        <path
          className="qr-pin"
          transform={`scale(${(hole.side - 1.6) / 24}) translate(-12 -12)`}
          d="M12 2.5c-3.9 0-7 3-7 6.9 0 5 7 12.1 7 12.1s7-7.1 7-12.1c0-3.9-3.1-6.9-7-6.9zm0 9.6a2.7 2.7 0 1 1 0-5.4 2.7 2.7 0 0 1 0 5.4z"
        />
      </g>
    </svg>
  );
}
