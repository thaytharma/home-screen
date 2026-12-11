// Turns an iCalendar feed into a plain list of events in a time window, with
// repeating events expanded. Runs in the calendar job, not in the browser.
import ICAL from 'ical.js';
import type { CalendarEvent } from './calendar';

const MAX_STEPS = 50_000;

function toEvent(item: ICAL.Event, start: ICAL.Time, end: ICAL.Time, id: string, master: ICAL.Event): CalendarEvent {
  const allDay = start.isDate;
  let endText: string;
  if (allDay) {
    const fixed = end.compare(start) > 0 ? end : start.clone();
    if (fixed === start || fixed.compare(start) === 0) fixed.adjust(1, 0, 0, 0);
    endText = fixed.toString();
  } else {
    endText = end.toJSDate().toISOString();
  }
  return {
    id,
    title: item.summary?.trim() || '(uten tittel)',
    start: allDay ? start.toString() : start.toJSDate().toISOString(),
    end: endText,
    allDay,
    ...(item.location?.trim() ? { location: item.location.trim() } : {}),
    ...geoOf(item),
    ...metaOf(item, start, master),
  };
}

const MAX_NOTES = 2000;

function text(c: ICAL.Component, name: string): string | undefined {
  const v = c.getFirstPropertyValue(name);
  const t = typeof v === 'string' ? v.trim() : '';
  return t || undefined;
}

function param(p: ICAL.Property, name: string): string {
  const v = p.getParameter(name);
  const raw = Array.isArray(v) ? v[0] : (v ?? '');
  // ical.js keeps text escapes in parameters (Apple puts \n in X-ADDRESS).
  return raw.replace(/\\([nN,;\\])/g, (_: string, c: string) => (c === 'n' || c === 'N' ? '\n' : c)).trim();
}

// The name, else the part of the e-mail before @. E-mails are not kept.
function personName(p: ICAL.Property): string {
  return (
    param(p, 'cn') ||
    String(p.getFirstValue() ?? '')
      .replace(/^mailto:/i, '')
      .split('@')[0]
  );
}

function isoOf(c: ICAL.Component, name: string): string | undefined {
  const v = c.getFirstPropertyValue(name);
  return v instanceof ICAL.Time ? v.toJSDate().toISOString() : undefined;
}

// Everything else the calendar app knows about the event. Empty fields are left out.
function metaOf(item: ICAL.Event, start: ICAL.Time, master: ICAL.Event): Partial<CalendarEvent> {
  const c = item.component;
  const meta: Partial<CalendarEvent> = {};

  const place = c.getFirstProperty('x-apple-structured-location');
  const address = place ? param(place, 'x-address').replace(/\s*\n\s*/g, ', ') : '';
  if (address) meta.address = address;

  const notes = item.description?.trim();
  if (notes) meta.notes = notes.slice(0, MAX_NOTES);
  const url = text(c, 'url');
  if (url && /^https?:\/\//i.test(url)) meta.url = url;

  if (text(c, 'status')?.toUpperCase() === 'TENTATIVE') meta.tentative = true;
  if (text(c, 'transp')?.toUpperCase() === 'TRANSPARENT') meta.free = true;
  if (/^(PRIVATE|CONFIDENTIAL)$/i.test(text(c, 'class') ?? '')) meta.private = true;

  const categories = c
    .getAllProperties('categories')
    .flatMap((p) => p.getValues().map((v) => String(v).trim()))
    .filter(Boolean);
  if (categories.length) meta.categories = categories;

  const organizer = c.getFirstProperty('organizer');
  if (organizer && personName(organizer)) meta.organizer = personName(organizer);
  const attendees = c.getAllProperties('attendee').map((p) => ({
    name: personName(p),
    status: (param(p, 'partstat') || 'needs-action').toLowerCase(),
  }));
  if (attendees.length) meta.attendees = attendees;

  const alarms: (number | string)[] = [];
  for (const a of c.getAllSubcomponents('valarm')) {
    const t = a.getFirstPropertyValue('trigger');
    const value =
      t instanceof ICAL.Duration
        ? Math.round(-t.toSeconds() / 60)
        : t instanceof ICAL.Time
          ? t.toJSDate().toISOString()
          : null;
    if (value !== null && !alarms.includes(value)) alarms.push(value);
  }
  if (alarms.length) meta.alarms = alarms;

  const travel = c.getFirstPropertyValue('x-apple-travel-duration');
  if (travel instanceof ICAL.Duration && travel.toSeconds() > 0)
    meta.travelMinutes = Math.round(travel.toSeconds() / 60);

  const rule = master.component.getFirstPropertyValue('rrule');
  const repeat = rule instanceof ICAL.Recur ? repeatText(rule) : undefined;
  if (repeat) meta.repeat = repeat;

  const zone = start.isDate ? '' : String(start.zone?.tzid ?? '');
  if (zone && !/^(Europe\/Oslo|UTC|Z|floating)$/.test(zone)) meta.timeZone = zone;

  const created = isoOf(c, 'created');
  if (created) meta.created = created;
  const modified = isoOf(c, 'last-modified');
  if (modified) meta.modified = modified;
  return meta;
}

const WEEKDAY: Record<string, string> = {
  MO: 'mandag',
  TU: 'tirsdag',
  WE: 'onsdag',
  TH: 'torsdag',
  FR: 'fredag',
  SA: 'lørdag',
  SU: 'søndag',
};
const UNIT: Record<string, string> = { DAILY: 'dag', WEEKLY: 'uke', MONTHLY: 'måned', YEARLY: 'år' };
const untilDate = (zone: string) =>
  new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: zone });

const list = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} og ${items[items.length - 1]}` : (items[0] ?? '');

// "1MO" is the first Monday, "-1FR" the last Friday (in a monthly rule).
function dayText(code: string): string {
  const m = code.match(/^([+-]?\d+)?([A-Z]{2})$/);
  if (!m) return '';
  const day = WEEKDAY[m[2]] ?? '';
  if (!m[1]) return day;
  const n = Number(m[1]);
  return `${n === -1 ? 'siste' : n === 1 ? 'første' : `${n}.`} ${day}`;
}

/** How a rule repeats, in Norwegian: "Annenhver uke på fredag til 1. mars 2027". */
function repeatText(rule: ICAL.Recur): string | undefined {
  const unit = UNIT[rule.freq];
  if (!unit) return undefined;
  const n = rule.interval || 1;
  // "År" is neuter: hvert år, annethvert år.
  const neuter = unit === 'år';
  let out =
    n === 1
      ? `${neuter ? 'Hvert' : 'Hver'} ${unit}`
      : n === 2
        ? `${neuter ? 'Annethvert' : 'Annenhver'} ${unit}`
        : `${neuter ? 'Hvert' : 'Hver'} ${n}. ${unit}`;
  const days = ((rule.parts.BYDAY ?? []) as string[]).map(dayText).filter(Boolean);
  if (days.length) out += ` på ${list(days)}`;
  if (rule.until) out += ` til ${untilDate(rule.until.isDate ? 'UTC' : 'Europe/Oslo').format(rule.until.toJSDate())}`;
  else if (rule.count) out += `, ${rule.count} ganger`;
  return out;
}

// Apple Calendar keeps the map point of a picked place in X-APPLE-STRUCTURED-LOCATION
// ("geo:59.92,10.73"); other apps use GEO ("59.92;10.73").
function geoOf(item: ICAL.Event): { geo?: { lat: number; lon: number } } {
  const c = item.component;
  const geo = c.getFirstPropertyValue('geo');
  if (Array.isArray(geo) && geo.length === 2) {
    const [lat, lon] = geo.map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { geo: { lat, lon } };
  }
  const apple = String(c.getFirstPropertyValue('x-apple-structured-location') ?? '');
  const m = apple.match(/geo:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i);
  return m ? { geo: { lat: Number(m[1]), lon: Number(m[2]) } } : {};
}

function cancelled(item: ICAL.Event): boolean {
  return String(item.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED';
}

export function parseIcs(text: string, from: Date, to: Date): CalendarEvent[] {
  const root = new ICAL.Component(ICAL.parse(text));
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);

  const vevents = root.getAllSubcomponents('vevent');
  const exceptions = vevents.filter((v) => v.hasProperty('recurrence-id'));
  const events: CalendarEvent[] = [];

  for (const v of vevents.filter((c) => !c.hasProperty('recurrence-id'))) {
    const event = new ICAL.Event(v);
    for (const ex of exceptions) {
      if (ex.getFirstPropertyValue('uid') === event.uid) event.relateException(ex);
    }

    if (!event.isRecurring()) {
      if (cancelled(event)) continue;
      if (event.startDate.toJSDate() < to && event.endDate.toJSDate() > from) {
        events.push(toEvent(event, event.startDate, event.endDate, event.uid, event));
      }
      continue;
    }

    const it = event.iterator();
    for (let next = it.next(), steps = 0; next && steps < MAX_STEPS; next = it.next(), steps++) {
      const d = event.getOccurrenceDetails(next);
      if (d.startDate.toJSDate() >= to) break;
      if (d.endDate.toJSDate() <= from || cancelled(d.item)) continue;
      events.push(toEvent(d.item, d.startDate, d.endDate, `${event.uid}-${next.toString()}`, event));
    }
  }

  return events.sort((a, b) => a.start.localeCompare(b.start));
}
