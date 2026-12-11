// Local check of the event icons against the real calendar. `pnpm icons` lists every
// event whose icon changed since `pnpm icons:save` (private/icons.json, gitignored), and
// the events of the last year with no icon. Needs HOME_DATA_KEY in .env.local; the titles
// stay on this machine. Skipped in CI and in `pnpm test`.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { CALENDAR_URL, type CalendarEvent, eventIcon, PAST_URL, whoOf } from './calendar';
import { type SealedFile, unseal } from './vault';

const MODE = process.env.ICON_CHECK;
const BASELINE = 'private/icons.json';

function dataKey(): string {
  let value = process.env.HOME_DATA_KEY ?? '';
  if (!value && existsSync('.env.local'))
    value = /^HOME_DATA_KEY=(.*)$/m.exec(readFileSync('.env.local', 'utf8'))?.[1]?.trim() ?? '';
  return value.replace(/^["']|["']$/g, '');
}

async function events(key: string): Promise<CalendarEvent[]> {
  const all: CalendarEvent[] = [];
  for (const url of [CALENDAR_URL, PAST_URL]) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    all.push(...(await unseal<{ events: CalendarEvent[] }>((await res.json()) as SealedFile, key)).events);
  }
  // The football feeds have their own icon; only our own events matter here.
  return all.filter((e) => {
    const who = whoOf(e.title).who;
    return who !== 'mu' && who !== 'nor';
  });
}

describe.skipIf(!MODE)('event icons on the real calendar', () => {
  it('lists the changes and the events without an icon', async () => {
    const key = dataKey();
    expect(key, 'Set HOME_DATA_KEY in .env.local').not.toBe('');
    const list = await events(key);
    const now: Record<string, string> = {};
    for (const e of list) now[`${e.title.trim()}${e.location ? ` @ ${e.location}` : ''}`] = eventIcon(e)?.icon ?? '-';

    if (MODE === 'save' || !existsSync(BASELINE)) {
      mkdirSync('private', { recursive: true });
      writeFileSync(BASELINE, `${JSON.stringify(now, null, 1)}\n`);
      console.log(`Saved ${Object.keys(now).length} titles to ${BASELINE}.`);
      return;
    }
    const before = JSON.parse(readFileSync(BASELINE, 'utf8')) as Record<string, string>;
    const changed = Object.keys(now)
      .filter((t) => t in before && before[t] !== now[t])
      .map((t) => `${before[t].padStart(13)} → ${now[t].padEnd(13)} ${t}`)
      .sort();
    const yearAgo = new Date(Date.now() - 365 * 864e5).toISOString();
    const missing = [...new Set(list.filter((e) => e.start >= yearAgo && !eventIcon(e)).map((e) => e.title.trim()))];
    const none = list.filter((e) => !eventIcon(e)).length;
    console.log(
      [
        `${list.length} events, ${none} without an icon (${Math.round((none / list.length) * 100)} %).`,
        `\nChanged since ${BASELINE} (${changed.length}):`,
        ...changed,
        `\nNo icon in the last year (${missing.length}):`,
        missing.join(' | '),
      ].join('\n'),
    );
  }, 60_000);
});
