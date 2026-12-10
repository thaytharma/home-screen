// Fetches the iCloud calendar, keeps the next months and seals it with the
// data key into out/calendar.enc.json. Runs in .github/workflows/calendar.yml.
// ICAL_URL (the public calendar link) and HOME_DATA_KEY are secrets: never printed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseIcs } from '../src/lib/ics.ts';
import { seal } from '../src/lib/vault.ts';

const url = process.env.ICAL_URL?.trim().replace(/^webcal:/i, 'https:');
const key = process.env.HOME_DATA_KEY?.trim();
if (!url || !key) {
  console.error('Set ICAL_URL and HOME_DATA_KEY.');
  process.exit(1);
}

const res = await fetch(url);
if (!res.ok) {
  console.error(`Calendar: HTTP ${res.status}`);
  process.exit(1);
}
const text = await res.text();
if (!text.includes('BEGIN:VCALENDAR')) {
  console.error('Calendar: the link does not give an iCalendar file.');
  process.exit(1);
}

const now = new Date();
const from = new Date(now.getTime() - 2 * 86_400_000);
const to = new Date(now.getTime() + 120 * 86_400_000);
const events = parseIcs(text, from, to);
const file = await seal({ updated: now.toISOString(), events }, key);
mkdirSync('out', { recursive: true });
writeFileSync('out/calendar.enc.json', `${JSON.stringify(file)}\n`);
console.log(`Sealed ${events.length} events.`);
