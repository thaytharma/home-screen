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
const FEEDS = [
  {
    prefix: 'MU',
    url: 'https://calendar.manutd.com/Manchester_United.ics',
    link: 'https://www.manutd.com/en/matches/mens-team/fixtures',
  },
];

async function getIcs(link: string, name: string): Promise<string> {
  const res = await fetch(link);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const text = await res.text();
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error(`${name}: the link does not give an iCalendar file.`);
  return text;
}

const now = new Date();
const from = new Date(now.getTime() - 2 * 86_400_000);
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
    const items = parseIcs(await getIcs(feed.url, feed.prefix), from, to).map(
      ({ notes, alarms, ...e }): CalendarEvent => {
        // "Palace vs Man Utd - Premier League": the match as the title, the competition as the category.
        const [match, competition] = e.title.split(/\s+-\s+(?=[^-]+$)/);
        return {
          ...e,
          id: `${feed.prefix}-${e.id}`,
          title: `${feed.prefix}: ${match}`,
          ...(competition ? { categories: [competition] } : {}),
          url: feed.link,
        };
      },
    );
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
