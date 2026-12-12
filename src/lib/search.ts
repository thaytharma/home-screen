import { type CalendarEvent, span, whoOf } from './calendar';

// Search in all events, the old ones too: title, place and notes. Case and accents are
// ignored ("Malaga" finds "Málaga"); every word must match.

export const MAX_RESULTS = 60;

/** Lower case, without accents. Keeps æ, ø and å: they are letters of their own in Norwegian. */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/[àáâãä]/g, 'a')
    .replace(/[èéêë]/g, 'e')
    .replace(/[ìíîï]/g, 'i')
    .replace(/[òóôõö]/g, 'o')
    .replace(/[ùúûü]/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/ñ/g, 'n');
}

export type SearchHit = { event: CalendarEvent; day: string };

/** Events whose title (without the name tag), place or notes hold every word; newest first. */
export function searchEvents(
  events: CalendarEvent[],
  query: string,
  today: string,
  /** Football feeds to show without their tag in the query (the Man Utd or Norge filter is on). */
  feeds: readonly string[] = [],
): SearchHit[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0 || words.join('').length < 2) return [];
  const hits: SearchHit[] = [];
  for (const e of events) {
    const who = whoOf(e.title);
    // The football feeds are hundreds of matches; they show only when the tag is a word
    // of the query ("mu arsenal"). The tag word itself is not matched against the text.
    const feed = who.who === 'mu' || who.who === 'nor' ? who.who : null;
    if (feed && !words.includes(feed) && !feeds.includes(feed)) continue;
    const rest = feed ? words.filter((w) => w !== feed) : words;
    const text = fold(`${who.title} ${e.location ?? ''} ${e.notes ?? ''}`);
    if (rest.every((w) => text.includes(w))) hits.push({ event: e, day: span(e)[0] });
  }
  // Coming events first (soonest first), then the past (newest first).
  const coming = hits.filter((h) => h.day >= today).sort((a, b) => a.day.localeCompare(b.day));
  const past = hits.filter((h) => h.day < today).sort((a, b) => b.day.localeCompare(a.day));
  return [...coming, ...past].slice(0, MAX_RESULTS);
}
