import type { TripLeg, TripPage } from '../lib/trips';
import { Icon } from './Icon';

const day = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayText = (key: string) => day.format(new Date(`${key}T12:00:00Z`));
const nightsText = (n: number) => (n === 1 ? '1 natt' : `${n} netter`);
const LEG_ICON = { flight: 'plane', train: 'train', car: 'car' } as const;

function legTime(leg: TripLeg): string {
  if (leg.departs && leg.arrives) return `${leg.departs}–${leg.arrives}`;
  return leg.departs ?? (leg.arrives ? `fram ${leg.arrives}` : '');
}

/** The legs out and the legs home: split at the longest time between two legs (the stay). */
export function splitLegs(legs: TripLeg[], page: TripPage): [TripLeg[], TripLeg[]] {
  const sorted = [...legs].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 1) {
    const d = Date.parse(sorted[0].date);
    const nearStart = d - Date.parse(page.start) <= Date.parse(page.end) - d;
    return nearStart ? [sorted, []] : [[], sorted];
  }
  let cut = sorted.length;
  let gap = -1;
  for (let i = 1; i < sorted.length; i++) {
    const g = Date.parse(sorted[i].date) - Date.parse(sorted[i - 1].date);
    if (g > gap) {
      gap = g;
      cut = i;
    }
  }
  return [sorted.slice(0, cut), sorted.slice(cut)];
}

/** The trip page's route: the legs out, the stops with their nights, the legs home. */
export function TripDetails({ page }: { page: TripPage }) {
  const legs = page.legs ?? [];
  const stops = page.stops ?? [];
  const [out, home] = splitLegs(legs, page);
  const nights = stops.reduce((sum, s) => sum + s.nights, 0);
  const legRow = (leg: TripLeg) => (
    <li key={`${leg.date}-${leg.from}-${leg.to}`} className="trip-leg">
      <Icon name={LEG_ICON[leg.mode] ?? 'plane'} className="trip-row-icon" />
      <span className="trip-row-main">
        <span className="trip-row-title">
          {leg.from} – {leg.to}
        </span>
        <span className="trip-row-sub">{[dayText(leg.date), leg.number, leg.carrier].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="trip-row-right">{legTime(leg)}</span>
    </li>
  );
  if (!stops.length && !legs.length) return null;
  return (
    <section className="trip-details" aria-label="Reiserute">
      {page.countries && page.countries.length > 0 && (
        <p className="trip-summary">
          {page.countries.join(', ')}
          {nights > 0 && ` · ${nightsText(nights)}`}
          {stops.length > 1 && ` · ${stops.length} stopp`}
        </p>
      )}
      <ol className="trip-route">
        {out.map(legRow)}
        {stops.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a stop can come twice (Colombo at both ends)
          <li key={`${s.name}-${i}`} className="trip-stop">
            <Icon name="house" className="trip-row-icon" />
            <span className="trip-row-main">
              <span className="trip-row-title">{s.name}</span>
            </span>
            <span className="trip-row-right">{nightsText(s.nights)}</span>
          </li>
        ))}
        {home.map(legRow)}
      </ol>
    </section>
  );
}
