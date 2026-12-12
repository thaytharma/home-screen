// Edit single events in the shared iCloud calendar, through /api/calendar on tharmapalan.com
// (thay-web functions/calendar.js). The function needs a Firebase ID token: the shared login
// saves a refresh token in thay:keys, and this file trades it for an ID token when needed.
// A change shows at once through a local overlay, until the calendar job has fetched it.
import { type CalendarEvent, type Who, whoOf } from './calendar';
import { readItem, writeItem } from './storage';

/** The public web API key of the Firebase project (the same one /login uses). */
const API_KEY = 'AIzaSyBnc5715-alaTXRW9mRrMHjccvXnsaNCBI';
const TOKEN_URL = `https://securetoken.googleapis.com/v1/token?key=${API_KEY}`;
const API = '/api/calendar';
const SHARED_KEYS = 'thay:keys';

/** The fields you can edit. Timed events have ISO times; all-day events have days, end exclusive. */
export type EventInput = {
  title: string;
  allDay: boolean;
  start: string;
  end: string;
  location: string;
  notes: string;
};

/** Who an event is for, as its title tag. */
export type EditWho = Exclude<Who, 'mu' | 'nor'>;
export const WHO_TAG: Record<EditWho, string> = { thay: 'T', both: 'T&G', gabbie: 'G' };

export function tagTitle(who: EditWho, title: string): string {
  return `${WHO_TAG[who]}: ${title.trim()}`;
}

/** Football feeds and trips are not in the shared calendar. */
export function canEdit(e: CalendarEvent): boolean {
  if (e.trip) return false;
  const who = whoOf(e.title).who;
  return who !== 'mu' && who !== 'nor';
}

export class EditError extends Error {}

function refreshToken(): string | null {
  try {
    const keys = JSON.parse(localStorage.getItem(SHARED_KEYS) || 'null') as { refresh?: unknown } | null;
    return keys && typeof keys.refresh === 'string' && keys.refresh ? keys.refresh : null;
  } catch {
    return null;
  }
}

/** True when this device has signed in since editing came, so it has a refresh token. */
export const canSignIn = () => refreshToken() !== null;

let idToken: { token: string; until: number } | null = null;

async function getIdToken(): Promise<string> {
  if (idToken && idToken.until > Date.now()) return idToken.token;
  const refresh = refreshToken();
  if (!refresh) throw new EditError('login');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refresh)}`,
  });
  if (res.status === 400) throw new EditError('login');
  if (!res.ok) throw new EditError('network');
  const json = (await res.json()) as { id_token: string; expires_in: string };
  // A minute early, so a token never runs out on the way.
  idToken = { token: json.id_token, until: Date.now() + (Number(json.expires_in) - 60) * 1000 };
  return json.id_token;
}

async function call(action: 'create' | 'update' | 'delete', body: object): Promise<{ id: string }> {
  let res: Response;
  try {
    const token = await getIdToken();
    res = await fetch(`${API}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  } catch (e) {
    if (e instanceof EditError) throw e;
    throw new EditError('network');
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
  if (res.status === 401) {
    idToken = null;
    throw new EditError('login');
  }
  if (!res.ok || !json.id) throw new EditError(json.error || 'failed');
  return { id: json.id };
}

/** A short Norwegian text for an edit error. */
export function editErrorText(e: unknown): string {
  const code = e instanceof Error ? e.message : '';
  if (code === 'login') return 'Logg inn på nytt for å endre kalenderen.';
  if (code === 'network') return 'Fikk ikke kontakt. Sjekk nettet og prøv igjen.';
  if (code === 'member') return 'Denne kontoen kan ikke endre kalenderen.';
  if (code === 'changed') return 'Avtalen er endret et annet sted. Lukk og prøv igjen.';
  if (code === 'missing') return 'Fant ikke avtalen i kalenderen. Den kan være slettet.';
  if (code === 'title') return 'Skriv en tittel.';
  if (code === 'time') return 'Sjekk tidene: slutt må være etter start.';
  if (code === 'icloud' || code === 'calendar') return 'iCloud svarte ikke. Prøv igjen om litt.';
  return 'Fikk ikke lagret. Prøv igjen.';
}

// --- The overlay ------------------------------------------------------------

/** A change that the feed may not have yet. */
export type Pending = { kind: 'put'; at: number; event: CalendarEvent } | { kind: 'delete'; at: number; id: string };

const OVERLAY = 'calendar-edits';
/** The calendar job fetches every 5 minutes; after this, the feed wins anyway. */
const MAX_AGE_MS = 20 * 60_000;
/** A feed made this long after the change has it (the job reads iCloud at the start). */
const FEED_LAG_MS = 30_000;

export function readPending(): Pending[] {
  try {
    const list = JSON.parse(readItem(OVERLAY) ?? '[]') as Pending[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writePending(list: Pending[]) {
  writeItem(OVERLAY, list.length ? JSON.stringify(list) : null);
}

const listeners = new Set<() => void>();
export function onPending(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function addPending(p: Pending) {
  const id = p.kind === 'put' ? p.event.id : p.id;
  writePending([...readPending().filter((x) => (x.kind === 'put' ? x.event.id : x.id) !== id), p]);
  for (const fn of listeners) fn();
}

/** The changes the feed (made at `updated`) does not have yet. */
export function livePending(list: Pending[], updated: string | undefined, now = Date.now()): Pending[] {
  const made = updated ? Date.parse(updated) : 0;
  return list.filter((p) => now - p.at < MAX_AGE_MS && made < p.at + FEED_LAG_MS);
}

/**
 * The feed's events with the local changes on top. The same array when there are none.
 * `add` false only takes changed events out (for the past file; the new ones go in the recent list).
 */
export function withPending(events: CalendarEvent[], pending: Pending[], add = true): CalendarEvent[] {
  if (!pending.length) return events;
  const gone = new Set(pending.map((p) => (p.kind === 'put' ? p.event.id : p.id)));
  if (!events.some((e) => gone.has(e.id)) && !add) return events;
  const out = events.filter((e) => !gone.has(e.id));
  if (add) for (const p of pending) if (p.kind === 'put') out.push(p.event);
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

/** The event as the feed will show it, from the form. */
function asEvent(id: string, input: EventInput, base?: CalendarEvent): CalendarEvent {
  const { location, notes, ...rest } = input;
  const keep = base ? { ...base } : ({} as Partial<CalendarEvent>);
  delete keep.location;
  delete keep.notes;
  if (base && base.location !== location) {
    delete keep.geo;
    delete keep.address;
  }
  return {
    ...keep,
    id,
    ...rest,
    ...(location ? { location } : {}),
    ...(notes ? { notes } : {}),
  };
}

export async function createEvent(input: EventInput): Promise<CalendarEvent> {
  const { id } = await call('create', { event: input });
  const event = asEvent(id, input);
  addPending({ kind: 'put', at: Date.now(), event });
  return event;
}

export async function updateEvent(base: CalendarEvent, input: EventInput): Promise<CalendarEvent> {
  await call('update', { id: base.id, event: input });
  const event = asEvent(base.id, input, base);
  addPending({ kind: 'put', at: Date.now(), event });
  return event;
}

export async function deleteEvent(e: CalendarEvent): Promise<void> {
  await call('delete', { id: e.id });
  addPending({ kind: 'delete', at: Date.now(), id: e.id });
}

// --- Form values --------------------------------------------------------------

const osloParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Oslo',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** "YYYY-MM-DD" and "HH:MM" in Oslo time for an ISO time. */
export function osloDayTime(iso: string): { day: string; time: string } {
  const p: Record<string, string> = {};
  for (const x of osloParts.formatToParts(new Date(iso))) p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** The ISO time for an Oslo day and wall time (summer and winter time). */
export function osloIso(day: string, time: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  // Oslo is UTC+1 or +2: try both and keep the one that shows this wall time.
  for (const offset of [1, 2]) {
    const t = new Date(guess - offset * 3600_000).toISOString();
    const back = osloDayTime(t);
    if (back.day === day && back.time === time) return t;
  }
  return new Date(guess - 3600_000).toISOString();
}
