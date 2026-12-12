import type { Movie } from './movies';
import type { TripPage } from './trips';
import { formatClock } from './time';
import type { IconName } from './icons';
import { readItem, writeItem } from './storage';
import { isSealedFile, type SealedFile, type StoredKey, unseal } from './vault';

// Timed events have ISO times. All-day events have dates (YYYY-MM-DD) and an
// end date that is not part of the event, as in iCalendar.
export type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location?: string;
  /** From the calendar app, when the place was picked on a map. */
  geo?: { lat: number; lon: number };
  /** The address the calendar app has for a picked place. */
  address?: string;
  notes?: string;
  url?: string;
  /** Not confirmed yet in the calendar app. */
  tentative?: true;
  /** Shown as free, not busy. */
  free?: true;
  private?: true;
  categories?: string[];
  /** A football match: ESPN's league and match id, for the match view. */
  match?: { league: string; id: string };
  /** A film: details and cast from TMDB (lib/movies.ts). */
  movie?: Movie;
  organizer?: string;
  /** Status: accepted, declined, tentative or needs-action. */
  attendees?: { name: string; status: string }[];
  /** Minutes before the start, or an exact ISO time. */
  alarms?: (number | string)[];
  /** Made by the app: one trip from the leg out to the leg home (lib/trips.ts). */
  trip?: true;
  /** The trip's page on tharmapalan.com/trips, with its stops and legs. */
  tripPage?: TripPage;
  travelMinutes?: number;
  /** How it repeats, in Norwegian ("Hver uke på fredag"). */
  repeat?: string;
  /** Only when it is not Oslo time. */
  timeZone?: string;
  created?: string;
  modified?: string;
};

/** The small file: the last month and what comes. `past` tells where the older events are. */
export type CalendarData = { updated: string; events: CalendarEvent[]; past?: PastInfo };
/** Events that end before `before` are in the past file, at this version. */
export type PastInfo = { before: string; version: string };
/** The past file: sealed, with its version in the open. */
export type PastFile = SealedFile & { version: string };

// The calendar job (.github/workflows/calendar.yml) pushes this file to the
// calendar branch. GitHub serves raw files with CORS open, at no cost.
export const CALENDAR_URL = 'https://raw.githubusercontent.com/thaytharma/home-screen/calendar/calendar.enc.json';
export const NOT_SET_UP = 'not-set-up';

export async function fetchCalendar(key: StoredKey, signal?: AbortSignal): Promise<CalendarData> {
  const res = await fetch(CALENDAR_URL, { cache: 'no-cache', signal });
  if (res.status === 404) throw new Error(NOT_SET_UP);
  if (!res.ok) throw new Error(`Kalender: HTTP ${res.status}`);
  const file: unknown = await res.json();
  if (!isSealedFile(file)) throw new Error('calendar.enc.json has the wrong format');
  return unseal<CalendarData>(file, key);
}

export const PAST_URL = 'https://raw.githubusercontent.com/thaytharma/home-screen/calendar/calendar-past.enc.json';
const PAST_CACHE = 'calendar-past';
let pastMemo: { version: string; events: Promise<CalendarEvent[]>; done?: CalendarEvent[] } | null = null;

/** The older events when they are already loaded, so the calendar can open with them. */
export function pastNow(info: PastInfo | undefined): CalendarEvent[] | null {
  return info && pastMemo?.version === info.version ? (pastMemo.done ?? null) : null;
}

/**
 * The older events. Fetched once per version: kept in memory and in
 * localStorage, so the calendar opens at once and the page does not download
 * years of events every 10 minutes.
 */
export function fetchPast(key: StoredKey, info: PastInfo): Promise<CalendarEvent[]> {
  if (pastMemo?.version === info.version) return pastMemo.events;
  const events = (async () => {
    let file: unknown = null;
    try {
      const cached = JSON.parse(readItem(PAST_CACHE) ?? 'null') as PastFile | null;
      if (cached?.version === info.version) file = cached;
    } catch {
      // A broken cache: fetch again.
    }
    if (!file) {
      // The version in the URL: a new version is never an old cached copy.
      const res = await fetch(`${PAST_URL}?v=${info.version}`);
      if (!res.ok) throw new Error(`Kalender: HTTP ${res.status}`);
      file = await res.json();
      if ((file as PastFile).version === info.version) {
        writeItem(PAST_CACHE, null);
        writeItem(PAST_CACHE, JSON.stringify(file));
      }
    }
    if (!isSealedFile(file)) throw new Error('calendar-past.enc.json has the wrong format');
    return (await unseal<{ events: CalendarEvent[] }>(file, key)).events;
  })();
  const memo: NonNullable<typeof pastMemo> = { version: info.version, events };
  pastMemo = memo;
  events.then((done) => {
    memo.done = done;
  });
  events.catch(() => {
    if (pastMemo?.events === events) pastMemo = null;
  });
  return events;
}

const osloDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' });

/** The Oslo date of a moment, as YYYY-MM-DD. */
export const dayKey = (d: Date) => osloDay.format(d);

function utc(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(key: string, n: number): string {
  const d = utc(key);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Month as YYYY-MM, moved n months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** First and last Oslo day that the event covers. */
// span, whoOf and eventIcon run for every event of every year on each index build;
// the results do not change for an event object, so they are kept.
const spans = new WeakMap<CalendarEvent, [string, string]>();

export function span(e: CalendarEvent): [string, string] {
  let hit = spans.get(e);
  if (!hit) {
    hit = spanOf(e);
    spans.set(e, hit);
  }
  return hit;
}

function spanOf(e: CalendarEvent): [string, string] {
  if (e.allDay) return [e.start, addDays(e.end, -1) < e.start ? e.start : addDays(e.end, -1)];
  const start = new Date(e.start).getTime();
  const last = Math.max(start, new Date(e.end).getTime() - 1);
  return [dayKey(new Date(start)), dayKey(new Date(last))];
}

export function eventsOnDay(events: CalendarEvent[], key: string): CalendarEvent[] {
  return events
    .filter((e) => {
      const [first, last] = span(e);
      return first <= key && key <= last;
    })
    .sort(byDayOrder);
}

const byDayOrder = (a: CalendarEvent, b: CalendarEvent) =>
  Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start);

/** The events of each day, built once: the calendar has years of events, too many to filter per day. */
export function eventsByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const days = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    const [first, last] = span(e);
    for (let key = first, i = 0; key <= last && i < 366; key = addDays(key, 1), i++) {
      const list = days.get(key);
      if (list) list.push(e);
      else days.set(key, [e]);
    }
  }
  for (const list of days.values()) list.sort(byDayOrder);
  return days;
}

/** Every day that has an event, for the dots in the month. */
export function coveredDays(events: CalendarEvent[]): Set<string> {
  const days = new Set<string>();
  for (const e of events) {
    const [first, last] = span(e);
    for (let key = first, i = 0; key <= last && i < 62; key = addDays(key, 1), i++) days.add(key);
  }
  return days;
}

/** The Monday of the week that holds the day. */
export function weekStart(key: string): string {
  return addDays(key, -((utc(key).getUTCDay() + 6) % 7));
}

/** The seven days (Monday first) of the week that holds the day. */
export function weekDays(key: string): string[] {
  const start = weekStart(key);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** ISO week number, as used in Norway: week 1 holds the first Thursday of the year. */
export function weekNumber(key: string): number {
  const thursday = utc(addDays(weekStart(key), 3));
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - jan1) / 86_400_000 / 7) + 1;
}

const monthShort = new Intl.DateTimeFormat('nb-NO', { month: 'short', timeZone: 'UTC' });

/** A short date range: "7.–13. des." in one month, "28. des. – 3. jan." over two. */
export function rangeText(first: string, last: string): string {
  const day = (key: string) => `${Number(key.slice(8))}.`;
  // Browsers differ on the dot after the short month ("des" or "des."), so set it here.
  const month = (key: string) => `${monthShort.format(utc(key)).replace(/\.$/, '')}.`;
  if (first.slice(0, 7) === last.slice(0, 7)) return `${day(first)}–${day(last)} ${month(last)}`;
  return `${day(first)} ${month(first)} – ${day(last)} ${month(last)}`;
}

export type GridDay = { key: string; inMonth: boolean };

/** The weeks of a month, Monday first, with the days of the months around it. */
export function monthGrid(month: string): GridDay[][] {
  const first = `${month}-01`;
  const offset = (utc(first).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  // Always six weeks, so the grid keeps its height from month to month.
  const weeks = Math.max(6, Math.ceil((offset + daysInMonth) / 7));
  const start = addDays(first, -offset);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const key = addDays(start, w * 7 + d);
      return { key, inMonth: key.startsWith(month) };
    }),
  );
}

/** Time of an event on one day: "09:00–10:00", "22:00 →", "→ 01:00" or "Hele dagen". */
export function timeLabel(e: CalendarEvent, key: string): string {
  if (e.allDay) return 'Hele dagen';
  const start = new Date(e.start);
  const end = new Date(e.end);
  const [first, last] = span(e);
  const startsToday = first === key;
  const endsToday = last === key;
  if (startsToday && endsToday) return end > start ? `${formatClock(start)}–${formatClock(end)}` : formatClock(start);
  if (startsToday) return `${formatClock(start)} →`;
  if (endsToday) return `→ ${formatClock(end)}`;
  return 'Hele dagen';
}

/** The badge and end text for one row of the day list, like a departure row. */
export function rowTimes(e: CalendarEvent, key: string): { badge: string; end: string } {
  if (e.allDay) return { badge: 'Dag', end: '' };
  const start = new Date(e.start);
  const end = new Date(e.end);
  const [first, last] = span(e);
  const startsToday = first === key;
  const endsToday = last === key;
  if (startsToday && endsToday) return { badge: formatClock(start), end: end > start ? formatClock(end) : '' };
  if (startsToday) return { badge: formatClock(start), end: 'neste dag' };
  if (endsToday) return { badge: '→', end: formatClock(end) };
  return { badge: 'Dag', end: '' };
}

/**
 * Whose event it is, from the title prefix: "T:" Thay, "G:" Gabbie, "T&G:" both.
 * "MU:" (Manchester United) and "NOR:" (Norway's men's team) are public feeds;
 * the calendar job adds those prefixes.
 */
export type Who = 'thay' | 'gabbie' | 'both' | 'mu' | 'nor';

export const WHO_LABEL: Record<Who, string> = {
  thay: 'Thay',
  gabbie: 'Gabbie',
  both: 'Thay & Gabbie',
  mu: 'Manchester United',
  nor: 'Herrelandslaget',
};

const DEFAULT_LABEL = { ...WHO_LABEL };
const COLOUR = /^#[0-9a-f]{6}$/i;

/** Names and colours from /innstillinger. Call before rendering; missing ones get the defaults. */
export function applyPeople(
  people: Partial<Record<'thay' | 'gabbie' | 'both', { name?: string; colour?: string }>> = {},
) {
  for (const who of ['thay', 'gabbie', 'both'] as const) {
    const p = people[who];
    WHO_LABEL[who] = p?.name?.trim() || DEFAULT_LABEL[who];
    if (typeof document === 'undefined') continue;
    const style = document.documentElement.style;
    if (p?.colour && COLOUR.test(p.colour)) style.setProperty(`--${who}`, p.colour);
    else style.removeProperty(`--${who}`);
  }
}

// "T:", "G:", "T&G:" or the names in full ("Thay:", "Gabbie:", "Thay&Gabbie:").
const PERSON = '(?:thay|gabbie|t|g)';
const WHO_TAG = new RegExp(`^\\s*(${PERSON}\\s*&\\s*${PERSON}|mu|nor|${PERSON})\\s*:\\s*`, 'i');

const whos = new Map<string, { who: Who | null; title: string }>();

export function whoOf(title: string): { who: Who | null; title: string } {
  let hit = whos.get(title);
  if (!hit) {
    hit = whoOfTitle(title);
    whos.set(title, hit);
  }
  return hit;
}

function whoOfTitle(title: string): { who: Who | null; title: string } {
  const m = title.match(WHO_TAG);
  if (!m) return { who: null, title };
  const tag = m[1].replace(/\s/g, '').toLowerCase();
  const who: Who =
    tag === 'mu' ? 'mu' : tag === 'nor' ? 'nor' : tag.includes('&') ? 'both' : tag[0] === 't' ? 'thay' : 'gabbie';
  return { who, title: title.slice(m[0].length) || title };
}

/** For each day, whose events it has (for the coloured dots), in a fixed order. */
export function peopleByDay(events: CalendarEvent[]): Map<string, (Who | 'other')[]> {
  const order: (Who | 'other')[] = ['thay', 'both', 'gabbie', 'mu', 'nor', 'other'];
  const days = new Map<string, Set<Who | 'other'>>();
  for (const e of events) {
    const who = whoOf(e.title).who ?? 'other';
    const [first, last] = span(e);
    for (let key = first, i = 0; key <= last && i < 62; key = addDays(key, 1), i++) {
      const set = days.get(key) ?? new Set();
      set.add(who);
      days.set(key, set);
    }
  }
  return new Map([...days].map(([key, set]) => [key, order.filter((w) => set.has(w))]));
}

// A line icon for the kind of event, from words in the title or place. First match
// wins, so the order matters: "Julelunsj @ DNB" is food, not the office.
const EVENT_ICONS: [RegExp, IconName, string][] = [
  // Calls ("Ringe legen", "Ring mamma"), before the other reminders.
  [/^\s*(ringe|ring)\b/i, 'phone', 'Ringe'],
  // Reminders to do something: a title that starts with an action word ("Endre skattekort",
  // "Bestille Bolt"). Before all other kinds, since the action is the point.
  [
    /^\s*(endre|bytte|kansellere|avbestille|bestille|avslutte|si opp|fornye|huske|husk|sjekke|ringe|sende|melde|betale|kontakte)\b/i,
    'circle-check',
    'Påminnelse',
  ],
  // Parcels, returns and deliveries, before food and the rest: "Levering av spisebord" is a delivery.
  // "Pakke bager" is packing for a trip.
  [
    /\bpakke(r|n)?\b(?! bag)|\b(retur|returnere|returnering|levering)\b|posten|postnord|helthjem|instabox|budbee|porterbuddy/i,
    'package',
    'Pakke',
  ],
  // Other ball sports before football: "Volleyball-kamp" is volleyball.
  [/tennis/i, 'tennis-ball', 'Tennis'],
  [/volleyball|volleyb|\bvolley\b/i, 'volleyball', 'Volleyball'],
  [/\bfotball|football|cageball|\bkamp\b|\bunited\b/i, 'football', 'Fotballkamp'],
  [/\b(bursdag|burdag|birthday|bday)/i, 'cake', 'Bursdag'],
  // Running before training: "Løping @ SATS" is running.
  [/løping|løpet\b|stafett|jogg|afterrun|\brunning\b|trail run/i, 'run', 'Løping'],
  // "trening" anywhere: Styrketrening, Treningsøkt.
  [
    /\bsats\b|trening|\b(gym|yoga|pilates|crossfit|spinning|hiit|bodypump|les mills|cycling|sykling|svømming)|fitness/i,
    'dumbbell',
    'Trening',
  ],
  // Films: a cinema in the title or place (after training: "SATS Colosseum" is the gym),
  // or a film we watch at home. Before medicine: ODEON is in "Vitaminveien".
  [
    /kino\b|\bodeon\b|\bcolosseum\b(?!.*\b(roma?|rome|italia|italy)\b)|\bfilm(en)?\b|knives out|wake up dead man|\bjailer\b/i,
    'clapperboard',
    'Film',
  ],
  // Forms and deadlines, before baby: "Frist barnehageplass-søknad" is paperwork.
  [
    /skattekort|skatteetaten|strømavtale|forsikring|sykemeld|dokumentasjon|printe|overføre feriedager|\b(avslutte|frist|registrere|søknad|pass|nav|visa)\b/i,
    'file-text',
    'Papirarbeid',
  ],
  // Pregnancy check-ups and courses, before baby: "Jordmor @ Helsestasjon" is a check-up.
  [
    /\b(jordmor|ultralyd|utralyd|svangerskap|gravid|pregnancy|fødselsforbered|ammekurs|amming|doula|fødsel(?!sdag))/i,
    'heart-pulse',
    'Svangerskap',
  ],
  [/\b(termin|baby|babyen|barnehage|helsestasjon|barnevogn|barngevogn|bilsete|barnas|nøstebarn)/i, 'baby', 'Baby'],
  [/vaksin|influensa/i, 'syringe', 'Vaksine'],
  // The dentist before the doctor: "tannlege" ends in "lege".
  [/tannlege|tannrens|tannhelse|tannpleier|dentist/i, 'dental', 'Tannlege'],
  [
    /\b(lege|psykolog|pyskolog|fysio|ortoped|aleris|røntgen|mr|dr\.?\s?dropin|blodprøve)|\bkry\b/i,
    'stethoscope',
    'Lege',
  ],
  [/massasje|massaje|massage|osteopat|kiropraktor|naprapat/i, 'hand-heart', 'Massasje'],
  [/frisør|hårinstitutt|hårklipp|\bklipp|\bhåret\b|barber|\bshave\b|skjegg/i, 'scissors', 'Frisør'],
  [/negler|voksing|microneedling|beauty|vipper|hudpleie|\bprp\b/i, 'sparkles', 'Velvære'],
  [/\bvitamin|medisin|minox|tablett|\bpille|biotin|melatonin|lipitor|medskrin|apotek/i, 'pill', 'Medisin'],
  [/drikke (mye )?vann/i, 'glass-water', 'Vann'],
  // MV trips together (Gabbie's own are work trips, see iconOf). Not "MV med kontoret".
  [/\bMV:? (?!med\b)/, 'luggage', 'Reise'],
  // Flybussen is a bus and Flytoget a train, so those come before the plane.
  [/\bflybuss|\bbuss(en)?\b/i, 'bus', 'Buss'],
  [/\bflytog|\b(tog|toget|train)\b/i, 'train', 'Tog'],
  [/\b(fly|flyet|flight|flyreise|flytur)\b|\bgardermoen\b/i, 'plane', 'Fly'],
  [
    /overnatting|hotell?\b|\breise\b|\bturen\b|-tur\b|koffert|pakke bag|cabin|hytte|sør-amerika|\boslo-[a-zæøå]/i,
    'luggage',
    'Reise',
  ],
  // Routes ("Oslo - Bergen", "Malta-Oslo", "Oslo (OSL) - Malaga (AGP)", "NTE to AGP"), boats and stays.
  // The route needs the capitals, so it has no i flag; the words below do.
  [/^\s*[A-ZÆØÅ][a-zæøå]+ ?- ?[A-ZÆØÅ][a-zæøå]+\s*$|\([A-Z]{3}\) - |\b[A-Z]{3} to [A-Z]{3}\b/, 'luggage', 'Reise'],
  [/\b(ferry|ferge|båttur|opphold på|tilbake fra)\b/i, 'luggage', 'Reise'],
  [/^\s*(bake|lage)\b|pepperkaker|\bcurry\b|appam/i, 'chef-hat', 'Lage mat'],
  [
    /frokost|lunsj|brunsj|middag|grød|julebord|kebab|grilling|\bbbq\b|sjømat|\bspise|kjøtt|takeaway|tgtg|too good to go|\b(kfc|restaurant|pizza|sushi|taco|burger|døgnvill)\b/i,
    'utensils',
    'Mat',
  ],
  [/kaffe|coffee|tearoom/i, 'coffee', 'Kaffe'],
  // Days off, before the office: "Fri fra jobb" is a day off.
  [
    /\b(fri|fridag|friuke|ferie|feriedag|sommerferie|vinterferie|høstferie|juleferie|påskeferie|vacation|holiday)\b/i,
    'tree-palm',
    'Fri',
  ],
  [/oncall|on-call|\bvakt\b/i, 'siren', 'Vakt'],
  // Before the office: "Sommerfest med DNB", "Kjøpe DNB-aksjer" and "Tur etter jobb" are not work.
  [/vielse|bryllup|anniversary|jubileum|kjæresten/i, 'heart', 'Kjæreste'],
  // Whole words: "Kirkegata" and "Kirkeveien" in an address are not a church.
  [/\b(kirken?|gudstjenest\w*|askeonsdag)\b/i, 'church', 'Kirke'],
  [/fest\b|party|after ?work|\but med\b|reception|fastelavn/i, 'party-popper', 'Fest'],
  [
    /\bspare\b|ta ut penger|nedbetaling|boliglån|\blån\b|overføre|boligkonto|aksje|akjse|\bbank\b|betale|faktura|refusjon/i,
    'wallet',
    'Penger',
  ],
  [/\b(tur|gåtur|spasertur|bading)\b/i, 'footprints', 'Tur'],
  [/møte\b|intervju|samtale|\bcall\b|workshop|siste jobbdag/i, 'briefcase', 'Møte'],
  [/hjemmekontor|\b(kontor|kontoret|jobb|office|dnb|ndc oslo)\b|s&i days|gathering/i, 'building', 'Kontoret'],
  [
    /konsert|karpe|julemarked|pre-sales?|billett|\bticket|stand ?up|teater|forestilling|musikal|festival|tusenfryd/i,
    'ticket',
    'Billetter',
  ],
  [
    /elektriker|rørlegger|snekker|befaring|montering|\bmaling|reparer|ingen strøm|plissegardin|vindusbytte|\bvindu(er|ene)?\b|\bmonter|^\s*male\b|skadedyr|\bjacek\b/i,
    'wrench',
    'Håndverker',
  ],
  [/visning|nøkkel|nøklene|flytte|flytting|verdivurdering|overtakelse/i, 'key-round', 'Bolig'],
  [/\bbil(en)?\b|hertz|\bbolt\b|taxi|uber|leiebil/i, 'car', 'Bil'],
  [
    /ikea|jollyroom|fargeri?rike|\b(power|hth|storo|strømmen|garderobe)\b|david andersen|kjøpe|bestille|handle|shopping|\bdress\b|boozt|\bretur\b|\b(princess|mill)\b/i,
    'shopping-bag',
    'Handle',
  ],
  // "Med Bianca", "foreldre på besøk", "Hos Lorena".
  [/\bm19\b|tharma\/malar|besøk|foreldre|familie|^\s*(med|hos)\s|\bhos\b/i, 'users', 'Besøk'],
  [/madrass|juletre|rydde|vaske|vanne|\bplante|gjenvinning|støvsug|dugnad|\b(hjemme|hjem|seng)\b/i, 'house', 'Hjemme'],
  // The camera emoji in a title, written as code so the source has no emoji.
  [/\uD83D\uDCF7|\bfoto/i, 'camera', 'Foto'],
  // Picking something up ("Hente teppe", "Jakob henter sengen"), when nothing above fits.
  [/\bhenter?\b/i, 'package', 'Hente'],
  // Series to watch.
  [
    /^\s*se\s|squid game|black mirror|severance|the last of us|\bsilo\b|\bspillet\b|laste ned|forræder|netflix|\bhbo\b|\bserie(n)?\b/i,
    'tv',
    'TV',
  ],
];

/** The icon for events that match no kind. */
export const DEFAULT_EVENT_ICON: { icon: IconName; label: string } = { icon: 'calendar', label: 'Avtale' };

// "Hente X": what is picked up decides the icon, before the other kinds ("Hente bil / babyseng"
// is the car). Anything else falls through to the kinds above, and at last to the parcel.
const PICKUPS: [RegExp, IconName, string][] = [
  [/^\s*(bil(en)?|leiebil(en)?)\b/i, 'car', 'Bil'],
  [/^\s*(mat(en)?|tgtg)\b/i, 'utensils', 'Mat'],
  [/^\s*(ved(en)?)\b/i, 'house', 'Hjemme'],
  [/^\s*((gifte)?ring(en)?)\b/i, 'shopping-bag', 'Handle'],
  // An order from a shop is a parcel, whatever is in it ("Hente KAOS bøyle/spisebrett").
  [/^\s*(kaos|bohus|kitchn|megaflis|royal design|skeidar|jollyroom|ikea)\b/i, 'package', 'Hente'],
];

/** The icon and its name for an event, or null. */
const icons = new WeakMap<object, { icon: IconName; label: string } | null>();

export function eventIcon(
  e: Pick<CalendarEvent, 'title' | 'location' | 'trip'>,
): { icon: IconName; label: string } | null {
  if (icons.has(e)) return icons.get(e) ?? null;
  const hit = iconOf(e);
  icons.set(e, hit);
  return hit;
}

const WORK_TRIP = /\bMV:? (?!med\b)/;

function iconOf(e: Pick<CalendarEvent, 'title' | 'location' | 'trip'>): { icon: IconName; label: string } | null {
  if (e.trip) return { icon: 'luggage', label: 'Reise' };
  const { who, title } = whoOf(e.title);
  if (who === 'mu') return { icon: 'football', label: 'Manchester United-kamp' };
  if (who === 'nor') return { icon: 'football', label: 'Fotballkamp' };
  // Gabbie's MV trips are work trips ("MV Stavanger", "MV: Gardermoen"), also by plane.
  // "Gabbie MV …" without the colon has no who tag, so check the name too.
  if ((who === 'gabbie' || /^\s*gabbie\b/i.test(e.title)) && WORK_TRIP.test(title))
    return { icon: 'briefcase-business', label: 'Jobbreise' };
  const text = `${title} ${e.location ?? ''}`;
  const picked = /\bhenter?\b(.*)/i.exec(title)?.[1];
  const hit =
    (picked !== undefined && PICKUPS.find(([re]) => re.test(picked))) || EVENT_ICONS.find(([re]) => re.test(text));
  return hit ? { icon: hit[1], label: hit[2] } : null;
}

/** The people you can filter on. The feeds (Man Utd, Norge) belong to Thay. */
export type Person = 'thay' | 'both' | 'gabbie';
/** A narrower filter that only shows when its person is picked. */
export type SubFilter = 'mu' | 'nor' | 'sats';

export const SUB_FILTERS: Record<Person, SubFilter[]> = { thay: ['mu', 'nor'], both: [], gabbie: ['sats'] };
export const SUB_LABEL: Record<SubFilter, string> = { mu: 'Manchester United', nor: 'Herrelandslaget', sats: 'SATS' };

const isSats = (e: CalendarEvent) => /\bsats\b/i.test(`${e.title} ${e.location ?? ''}`);

/** The events a legend pick shows: all, one person's (Thay's with the feeds), or a narrower part of them. */
export function filterEvents(events: CalendarEvent[], person: Person | null, sub: SubFilter | null): CalendarEvent[] {
  if (!person) return events;
  return events.filter((e) => {
    const who = whoOf(e.title).who;
    const mine = person === 'thay' ? who === 'thay' || who === 'mu' || who === 'nor' : who === person;
    if (!mine) return false;
    if (!sub) return true;
    return sub === 'sats' ? isSats(e) : who === sub;
  });
}

// "Flybussen" (or "Flybuss") in the title or place of an event.
const AIRPORT_BUS = /flybuss/i;
/** Show the airport bus from this long before a timed event. */
const AIRPORT_BUS_BEFORE_MS = 3 * 60 * 60_000;

/**
 * True when the airport bus should show: all day for an all-day event, and
 * for a timed event from three hours before it starts until it ends.
 */
export function airportBusActive(events: CalendarEvent[], now: Date): boolean {
  const today = dayKey(now);
  const t = now.getTime();
  return events.some((e) => {
    if (!AIRPORT_BUS.test(`${e.title} ${e.location ?? ''}`)) return false;
    if (e.allDay) {
      const [first, last] = span(e);
      return first <= today && today <= last;
    }
    const start = new Date(e.start).getTime();
    const end = Math.max(new Date(e.end).getTime(), start + 30 * 60_000);
    return t >= start - AIRPORT_BUS_BEFORE_MS && t <= end;
  });
}

/** The teams that play today ("mu", "nor"), for the football next to the clock. */
export function matchDay(events: CalendarEvent[], now: Date): ('mu' | 'nor')[] {
  const today = dayKey(now);
  const teams = new Set<'mu' | 'nor'>();
  for (const e of events) {
    const { who } = whoOf(e.title);
    if (who !== 'mu' && who !== 'nor') continue;
    const [first, last] = span(e);
    if (first <= today && today <= last) teams.add(who);
  }
  return (['mu', 'nor'] as const).filter((t) => teams.has(t));
}

/** "Kanskje" anywhere in the title: a plan that is not sure yet. */
export function isMaybe(title: string): boolean {
  return /kanskje/i.test(title);
}

/** The event is over: its end has passed. An all-day event is over the day after. */
export function isPast(e: CalendarEvent, now: Date): boolean {
  if (e.allDay) return e.end.slice(0, 10) <= dayKey(now);
  return new Date(e.end).getTime() <= now.getTime();
}

/** "45 min", "1 t", "1 t 30 min". */
function minutesText(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} t ${m} min` : `${h} t`;
}

/** How long the event is: "1 t 30 min", or "3 dager" for all-day events. */
export function durationText(e: CalendarEvent): string {
  if (e.allDay) {
    const days = Math.round(
      (Date.parse(`${e.end.slice(0, 10)}T00:00:00Z`) - Date.parse(`${e.start.slice(0, 10)}T00:00:00Z`)) / 86_400_000,
    );
    return days === 1 ? '1 dag' : `${days} dager`;
  }
  const min = Math.round((Date.parse(e.end) - Date.parse(e.start)) / 60_000);
  if (min < 1440) return minutesText(min);
  // Over a day: "2 dager 18 t" reads better than "66 t".
  const days = Math.floor(min / 1440);
  const rest = Math.round((min % 1440) / 60);
  return `${days === 1 ? '1 dag' : `${days} dager`}${rest ? ` ${rest} t` : ''}`;
}

const alarmTime = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Oslo',
});

/** One alarm: "15 min før", "1 dag før", "Når den starter", or an exact time. */
export function alarmText(alarm: number | string): string {
  if (typeof alarm === 'string') return alarmTime.format(new Date(alarm));
  if (alarm === 0) return 'Når den starter';
  const min = Math.abs(alarm);
  const text = min % 1440 === 0 ? (min === 1440 ? '1 dag' : `${min / 1440} dager`) : minutesText(min);
  return alarm > 0 ? `${text} før` : `${text} etter start`;
}

export const ATTENDEE_STATUS: Record<string, string> = {
  accepted: 'kommer',
  declined: 'kommer ikke',
  tentative: 'kanskje',
  'needs-action': 'ikke svart',
  delegated: 'videresendt',
};

const shortDate = new Intl.DateTimeFormat('nb-NO', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/Oslo',
});

/** "9. des. 2026". */
function dateText(iso: string): string {
  return shortDate.format(new Date(iso));
}

// Like the weather view: close by itself so the iPad goes back to the departures.
export const CALENDAR_AUTO_CLOSE_MS = 2 * 60_000;

export type Fact = { label: string; value: string };

/** The place to show on a map. Man Utd matches have none: the stadium map adds nothing there. */
/** "Hjem" or "Hjemme" as the whole place: not an address, so a map can only be wrong. */
export function isHomePlace(location: string | undefined): boolean {
  return !!location && /^\s*(hjem|hjemme|home)\s*$/i.test(location.split('\n')[0]);
}

export function mapPlace(e: Pick<CalendarEvent, 'title' | 'location'>): string | undefined {
  return whoOf(e.title).who === 'mu' || isHomePlace(e.location) ? undefined : e.location;
}

/** Every detail the calendar app has, as label and text. Empty ones are left out. */
export function eventFacts(e: CalendarEvent): Fact[] {
  const facts: Fact[] = [{ label: 'Varighet', value: durationText(e) }];
  const add = (label: string, value: string | undefined) => value && facts.push({ label, value });
  add('Gjentas', e.repeat);
  add('Reisetid', e.travelMinutes ? minutesText(e.travelMinutes) : undefined);
  add('Varsel', e.alarms?.map(alarmText).join(', '));
  add(
    'Status',
    [e.tentative && 'Ikke bekreftet', e.free && 'Vises som ledig', e.private && 'Privat'].filter(Boolean).join(' · '),
  );
  add('Kategori', e.categories?.join(', '));
  add('Arrangør', e.organizer);
  add('Tidssone', e.timeZone);
  add('Laget', e.created && dateText(e.created));
  add('Endret', e.modified && e.modified !== e.created ? dateText(e.modified) : undefined);
  return facts;
}
