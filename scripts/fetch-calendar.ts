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
// Which fields the feed has, by name only (no values), to see what can be shown.
const names = new Map<string, number>();
for (const block of text.split('BEGIN:VEVENT').slice(1)) {
  const body = block.split('END:VEVENT')[0].replace(/\r?\n[ \t]/g, '');
  const seen = new Set(
    body
      .split(/\r?\n/)
      .map((l) => l.split(/[;:]/)[0].trim().toUpperCase())
      .filter((n) => /^[A-Z-]+$/.test(n)),
  );
  for (const n of seen) names.set(n, (names.get(n) ?? 0) + 1);
}
console.log(`Feed fields: ${[...names].map(([n, c]) => `${n}=${c}`).join(' ')}`);
// Link schemes only (https, empty …), to see why few links are kept.
const schemes = new Map<string, number>();
for (const m of text.replace(/\r?\n[ \t]/g, '').matchAll(/^URL[^:]*:(.*)$/gim)) {
  const scheme = m[1].trim()
    ? (m[1]
        .trim()
        .match(/^([a-z][a-z0-9+.-]*):/i)?.[1]
        .toLowerCase() ?? 'none')
    : 'empty';
  schemes.set(scheme, (schemes.get(scheme) ?? 0) + 1);
}
console.log(`URL schemes: ${[...schemes].map(([n, c]) => `${n}=${c}`).join(' ')}`);
