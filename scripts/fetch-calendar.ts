// Fetches the iCloud calendar and the public feeds, keeps the next months and
// seals them with the data key into out/calendar.enc.json. Runs in
// .github/workflows/calendar.yml. ICAL_URL (the private calendar link) and
// HOME_DATA_KEY are secrets: never printed.
import { mkdirSync, writeFileSync } from 'node:fs';
import type { CalendarEvent } from '../src/lib/calendar.ts';
import { parseIcs } from '../src/lib/ics.ts';
import { seal } from '../src/lib/vault.ts';

const url = process.env.ICAL_URL?.trim().replace(/^webcal:/i, 'https:');
const key = process.env.HOME_DATA_KEY?.trim();
if (!url || !key) {
  console.error('Set ICAL_URL and HOME_DATA_KEY.');
  process.exit(1);
}

// Public feeds. The prefix tells the page whose events they are (see whoOf).
// `match` turns the feed's title into "Home vs Away" and the competition.
type Feed = { prefix: string; url: string; link: string; match: (title: string) => [string, string?] };

const FEEDS: Feed[] = [
  {
    prefix: 'MU',
    url: 'https://calendar.manutd.com/Manchester_United.ics',
    link: 'https://www.manutd.com/en/matches/mens-team/fixtures',
    // "Palace vs Man Utd - Premier League"
    match: (t) => t.split(/\s+-\s+(?=[^-]+$)/) as [string, string?],
  },
  {
    // The official feed. It only has matches when the football association has set them up.
    prefix: 'NOR',
    url: 'https://www.fotball.no/footballapi/Calendar/GetCalendar?tournamentId=39899',
    link: 'https://www.fotball.no/landslag/norge-a-herrer/',
    // "Norge Menn Senior A - Wales Menn Senior A"
    match: (t) => [t.replace(/\s+Menn Senior A/g, '').replace(/\s+-\s+/, ' vs ')],
  },
  {
    // Fills in the matches the official feed does not have yet.
    prefix: 'NOR',
    url: 'https://ics.fixtur.es/v2/no.ics',
    link: 'https://www.fotball.no/landslag/norge-a-herrer/',
    // "Norway - England (2-1)"
    match: (t) => [
      t
        .replace(/\s*\(\d+-\d+\)$/, '')
        .replace(/\bNorway\b/, 'Norge')
        .replace(/\s+-\s+/, ' vs '),
    ],
  },
];

// The same match from two feeds starts at about the same time.
const SAME_MATCH_MS = 3 * 60 * 60_000;

async function getIcs(link: string, name: string): Promise<string> {
  const res = await fetch(link);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const text = await res.text();
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error(`${name}: the link does not give an iCalendar file.`);
  return text;
}

const now = new Date();
// All past events, so you can look back in the calendar.
const from = new Date(0);
const to = new Date(now.getTime() + 120 * 86_400_000);

let events: CalendarEvent[];
try {
  events = parseIcs(await getIcs(url, 'Calendar'), from, to);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

// A feed that fails is left out; the own calendar still updates.
for (const feed of FEEDS) {
  try {
    const known = events.filter((e) => e.id.startsWith(`${feed.prefix}-`)).map((e) => Date.parse(e.start));
    const items = parseIcs(await getIcs(feed.url, feed.prefix), from, to)
      .filter((e) => !known.some((t) => Math.abs(Date.parse(e.start) - t) < SAME_MATCH_MS))
      .map(({ notes, alarms, ...e }): CalendarEvent => {
        // The match as the title, the competition as the category.
        const [match, competition] = feed.match(e.title);
        return {
          ...e,
          id: `${feed.prefix}-${e.id}`,
          title: `${feed.prefix}: ${match}`,
          ...(competition ? { categories: [competition] } : {}),
          url: feed.link,
        };
      });
    events.push(...items);
    console.log(`${feed.prefix}: ${items.length} events.`);
  } catch (e) {
    console.warn(`::warning title=${feed.prefix} skipped::${(e as Error).message}`);
  }
}
events.sort((a, b) => a.start.localeCompare(b.start));

const file = await seal({ updated: now.toISOString(), events }, key);
mkdirSync('out', { recursive: true });
writeFileSync('out/calendar.enc.json', `${JSON.stringify(file)}\n`);
console.log(`Sealed ${events.length} events.`);
