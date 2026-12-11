import { type CalendarEvent, span, WHO_LABEL, whoOf } from './calendar';
import { placeName } from './places';

// The year view: how busy each day was, and the year in a few numbers.

export type YearStats = {
  total: number;
  perMonth: number[];
  /** 1-4 per day with events: a quarter of the busiest day each. */
  heat: Map<string, number>;
  facts: { label: string; value: string }[];
};

const monthLong = new Intl.DateTimeFormat('nb-NO', { month: 'long', timeZone: 'UTC' });

const isFeed = (e: CalendarEvent) => {
  const who = whoOf(e.title).who;
  return who === 'mu' || who === 'nor';
};

export function yearStats(events: CalendarEvent[], byDay: Map<string, CalendarEvent[]>, year: string): YearStats {
  // Our own events, by the day they start; the football feeds and the made-up trips do not count.
  const own = events.filter((e) => !isFeed(e) && !e.trip && span(e)[0].startsWith(year));
  const perMonth = Array.from({ length: 12 }, () => 0);
  for (const e of own) perMonth[Number(span(e)[0].slice(5, 7)) - 1]++;

  const counts = new Map<string, number>();
  for (const [key, list] of byDay) {
    if (!key.startsWith(year)) continue;
    const n = list.filter((e) => !isFeed(e) && !e.trip).length;
    if (n) counts.set(key, n);
  }
  const max = Math.max(1, ...counts.values());
  const heat = new Map([...counts].map(([key, n]) => [key, Math.max(1, Math.ceil((n / max) * 4))] as [string, number]));

  const facts: { label: string; value: string }[] = [];
  const trips = events.filter((e) => e.trip && e.start.startsWith(year));
  if (trips.length) {
    const days = trips.reduce((sum, t) => sum + Math.round((Date.parse(t.end) - Date.parse(t.start)) / 864e5), 0);
    facts.push({
      label: 'Reiser',
      value: `${trips.length} (${days} dager): ${trips.map((t) => whoOf(t.title).title).join(', ')}`,
    });
  }
  const busiest = perMonth.indexOf(Math.max(...perMonth));
  if (perMonth[busiest] > 0)
    facts.push({ label: 'Travleste måned', value: `${monthLong.format(new Date(Date.UTC(2000, busiest, 1)))}` });
  const people = (['thay', 'both', 'gabbie'] as const)
    .map((w) => `${WHO_LABEL[w]} ${own.filter((e) => whoOf(e.title).who === w).length}`)
    .join(' · ');
  facts.push({ label: 'Per person', value: people });
  const places = new Map<string, number>();
  for (const e of own) {
    if (!e.location) continue;
    const name = placeName(e.location);
    places.set(name, (places.get(name) ?? 0) + 1);
  }
  const top = [...places].sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (top.length) facts.push({ label: 'Mest besøkt', value: top.map(([p, n]) => `${p} (${n})`).join(', ') });
  return { total: own.length, perMonth, heat, facts };
}
