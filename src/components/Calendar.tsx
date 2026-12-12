import { CloseButton } from './CloseButton';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Polled,
  SKELETON_DELAY_MS,
  useAutoClose,
  useFlip,
  useMedia,
  useNow,
  usePending,
  usePlace,
  useTripPages,
  useSkeleton,
} from '../hooks';
import { type Point, placeName } from '../lib/places';
import { type CalendarMode, calendarMode, rememberCalendarDay, rememberCalendarMode } from '../lib/route';
import { formatClock } from '../lib/time';
import { holidayOn } from '../lib/holidays';
import { searchEvents } from '../lib/search';
import { yearStats } from '../lib/year';
import { type Memory, memoriesOn, yearsAgoText } from '../lib/memories';
import { tripDayText, untilText } from '../lib/trips';
import { allWithTrips, countsIndex, daysIndex, peopleIndex } from '../lib/calendarIndex';
import { EventDetail } from './EventDetail';
import { EventForm } from './EventForm';
import { canEdit, withPending } from '../lib/calendarEdit';
import { EventIcon } from './EventIcon';
import { Icon } from './Icon';
import { MapSkeleton, PlaceMap } from './PlaceMap';
import { SkeletonRows } from './Skeleton';
import {
  addDays,
  CALENDAR_AUTO_CLOSE_MS,
  type CalendarData,
  type CalendarEvent,
  dayKey,
  filterEvents,
  fetchPast,
  pastNow,
  isMaybe,
  isHomePlace,
  mapPlace,
  isPast,
  monthGrid,
  NOT_SET_UP,
  type Person,
  rangeText,
  shiftMonth,
  span,
  rowTimes,
  SUB_FILTERS,
  SUB_LABEL,
  type SubFilter,
  WHO_LABEL,
  weekDays,
  weekNumber,
  weekStart,
  whoOf,
} from '../lib/calendar';

// Settings live on the main site; local dev has no copy of the page.
const SETTINGS_HREF = import.meta.env.DEV ? 'https://tharmapalan.com/innstillinger/' : '/innstillinger/';

const monthName = new Intl.DateTimeFormat('nb-NO', { month: 'long', timeZone: 'UTC' });
const yearName = new Intl.DateTimeFormat('nb-NO', { year: 'numeric', timeZone: 'UTC' });
const NO_EVENTS: CalendarEvent[] = [];
const todayTitle = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Oslo',
});
// Days shown after the picked one on large desktops.
const AHEAD_DAYS = 6;
const dayTitle = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const weekdayName = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', timeZone: 'UTC' });
const dayDate = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const WEEKDAYS = ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn'];
// Rows shown per day in the week view; the rest is "+n til".
const WEEK_ROW_EVENTS = 3;
const PEOPLE: Person[] = ['thay', 'both', 'gabbie'];

const asDate = (key: string) => new Date(`${key}T12:00:00Z`);
const capitalFirst = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

type Props = {
  dataKey: string;
  /** The calendar the main screen already polls: the view does not fetch it again. */
  calendar: Polled<CalendarData>;
  /** The picked day, from the URL. */
  day: string;
  onDay: (day: string) => void;
  /** The open event, from the URL (/hjem/kalender/<day>/<id>). */
  eventId?: string;
  onOpenEvent: (day: string, id: string) => void;
  onCloseEvent: (day: string) => void;
  onClose: () => void;
  /** Logs out of all the apps (clears the shared keys); shows the Innstillinger and Logg ut links. */
  onLogout?: () => void;
  /** Home, for the trip to an event. */
  home?: Point;
};

export function Calendar({
  dataKey,
  calendar,
  day: selected,
  eventId,
  onDay,
  onOpenEvent,
  onCloseEvent,
  onClose,
  onLogout,
  home,
}: Props) {
  const today = dayKey(new Date());
  const now = useNow();
  const list = useRef<HTMLOListElement>(null);
  useFlip(list);
  const [month, setMonth] = useState(selected.slice(0, 7));
  const [savedMode, setMode] = useState<CalendarMode>(calendarMode);
  // Stacked cards (portrait, phone): a day view as well, with only the day list. Side by side
  // the day list is always there, so a saved day view shows the week.
  const stacked = useMedia('(orientation: portrait), (max-width: 599px)');
  // The year view needs a large screen; smaller ones show the month instead.
  const roomy = useMedia('(min-width: 1280px) and (min-height: 720px)');
  const mode: CalendarMode =
    savedMode === 'day' && !stacked ? 'week' : savedMode === 'year' && !roomy ? 'month' : savedMode;
  // Stacked week: the whole week fills the view, with every event; a tap opens the event
  // in place of the week, and its back arrow comes back to the week.
  const weekFull = stacked && mode === 'week';
  const [week, setWeek] = useState(() => weekStart(selected));
  const { data, error } = calendar;
  const phase = useSkeleton(!data && !error, { delay: SKELETON_DELAY_MS });

  // Any tap restarts the timer. On the document: the event page sits beside the calendar.
  const [touched, setTouched] = useState(0);
  useEffect(() => {
    const onTap = () => setTouched((n) => n + 1);
    // Typing in the search keeps it open too. Not Escape: the restart renders at once and
    // swaps the Escape listener of useAutoClose before that listener gets the key.
    const onKey = (e: KeyboardEvent) => e.key !== 'Escape' && onTap();
    document.addEventListener('pointerdown', onTap);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onTap);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  useAutoClose(onClose, CALENDAR_AUTO_CLOSE_MS, touched);

  // A tap on a name in the legend shows only that person's events; a second tap shows all again.
  // A picked person shows its narrower filters (Thay: Man Utd, Norge; Gabbie: SATS).
  const [only, setOnly] = useState<Person | null>(null);
  const [sub, setSub] = useState<SubFilter | null>(null);
  const pickPerson = (p: Person) => {
    setOnly((o) => (o === p ? null : p));
    setSub(null);
  };
  const pickSub = (s: SubFilter) => setSub((o) => (o === s ? null : s));
  // The older events come from their own file, cached per version. The recent
  // ones show at once; the past fills in when it is ready.
  const pastInfo = data?.past;
  // Already loaded (the main screen prefetches it): open with it, in one render.
  const [past, setPast] = useState<CalendarEvent[]>(() => pastNow(pastInfo) ?? NO_EVENTS);
  useEffect(() => {
    if (!pastInfo || pastNow(pastInfo) === past) return;
    let alive = true;
    fetchPast(dataKey, pastInfo)
      .then((events) => alive && setPast(events))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [dataKey, pastInfo?.version, pastInfo, past]);
  // Each trip (leg out to leg home) shows as one all-day event over its days.
  // The trip pages on tharmapalan.com/trips give the trips their name and link.
  const tripPages = useTripPages();
  // Own changes show at once, until the calendar job has them (lib/calendarEdit.ts).
  const pending = usePending(data?.updated);
  const recent = useMemo(() => withPending(data?.events ?? NO_EVENTS, pending), [data?.events, pending]);
  const older = useMemo(() => withPending(past, pending, false), [past, pending]);
  const withTrips = allWithTrips(older, recent, tripPages);
  // The edit form, in place of the day list: a new event, or the open one.
  const [editing, setEditing] = useState<'new' | CalendarEvent | null>(null);
  const events = useMemo(() => filterEvents(withTrips, only, sub), [withTrips, only, sub]);
  const people = peopleIndex(events);
  const byDay = daysIndex(events);
  const eventsOn = (key: string) => byDay.get(key) ?? NO_EVENTS;
  const counts = countsIndex(withTrips);
  // Search, in place of the day list. It uses the same filter as the calendar, and the
  // filter chips move into the search panel, so what you see is what is searched.
  const [query, setQuery] = useState<string | null>(null);
  const hits = useMemo(
    () => (query ? searchEvents(events, query, today, sub === 'mu' || sub === 'nor' ? [sub] : []) : []),
    [events, query, today, sub],
  );
  const memories = memoriesOn(selected, (key) => byDay.get(key) ?? NO_EVENTS, counts);
  const weeks = useMemo(() => monthGrid(month), [month]);
  const dayEvents = eventsOn(selected);
  // The event page: found on its day, or anywhere (a filter may hide it on the day).
  const opened = eventId
    ? (dayEvents.find((e) => e.id === eventId) ?? withTrips.find((e) => e.id === eventId) ?? null)
    : null;
  // An id that is not in the calendar (deleted, or an old link): back to the day.
  const loaded = Boolean(data || error);
  useEffect(() => {
    if (eventId && loaded && !opened && (!pastInfo || past.length)) onCloseEvent(selected);
  }, [eventId, loaded, opened, pastInfo, past.length, onCloseEvent, selected]);
  // Near days get a word as the title, with the date to the right.
  const near: Record<string, string> = {
    [addDays(today, -1)]: 'I går',
    [today]: 'I dag',
    [addDays(today, 1)]: 'I morgen',
  };
  const heading = near[selected] ?? null;
  // Larger screens show the event in place of the day list; a phone gives it its own page.
  const wide = useMedia('(min-width: 600px)');
  const inlineEvent = wide && opened;
  // Large desktops: the days after the picked one fill the rest of the day card.
  const desktop = useMedia('(min-width: 1280px) and (min-height: 720px)');
  const ahead = desktop
    ? Array.from({ length: AHEAD_DAYS }, (_, i) => addDays(selected, i + 1))
        .map((key) => ({ key, events: eventsOn(key) }))
        .filter((d) => d.events.length > 0)
    : [];
  // While the list scrolls, the card head names the day at the top: a coming day
  // takes over once its own heading has scrolled under the head.
  const scroller = useRef<HTMLDivElement>(null);
  const [topDay, setTopDay] = useState(selected);
  // Scrolled down: the heading gets a soft edge, so rows do not look cut under it.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    setTopDay(selected);
    setScrolled(false);
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [selected]);
  const onAgendaScroll = () => {
    const box = scroller.current;
    if (!box) return;
    setScrolled(box.scrollTop > 2);
    if (!ahead.length) return;
    const top = box.getBoundingClientRect().top;
    let day = selected;
    for (const h of Array.from(box.querySelectorAll<HTMLElement>('.agenda-day'))) {
      if (h.getBoundingClientRect().bottom <= top + 1 && h.dataset.day) day = h.dataset.day;
    }
    setTopDay(day);
  };
  const headDay = ahead.some((d) => d.key === topDay) ? topDay : selected;
  const headWord = near[headDay] ?? null;
  const onToday =
    selected === today &&
    (mode === 'day'
      ? true
      : mode === 'week'
        ? week === weekStart(today)
        : mode === 'year'
          ? month.slice(0, 4) === today.slice(0, 4)
          : month === today.slice(0, 7));
  const year = month.slice(0, 4);
  const stats = useMemo(() => (mode === 'year' ? yearStats(events, byDay, year) : null), [mode, events, byDay, year]);
  const days = weekDays(week);

  // The day is kept in the URL and in this tab, so a reload or a quick reopen keeps it.
  useEffect(() => rememberCalendarDay(selected), [selected]);

  const pick = (key: string) => {
    onDay(key);
    if (!key.startsWith(month)) setMonth(key.slice(0, 7));
    if (weekStart(key) !== week) setWeek(weekStart(key));
  };

  const switchMode = (next: CalendarMode) => {
    setMode(next);
    rememberCalendarMode(next);
    // The day view starts on today.
    if (next === 'day' && mode !== 'day' && selected !== today) {
      onDay(today);
      setMonth(today.slice(0, 7));
      setWeek(weekStart(today));
      return;
    }
    // Open the other view on the picked day.
    setMonth(selected.slice(0, 7));
    setWeek(weekStart(selected));
  };

  const step = (n: number) =>
    mode === 'day'
      ? pick(addDays(selected, n))
      : mode === 'week'
        ? setWeek(addDays(week, n * 7))
        : setMonth(shiftMonth(month, mode === 'year' ? n * 12 : n));
  const unit = mode === 'day' ? 'dag' : mode === 'week' ? 'uke' : mode === 'year' ? 'år' : 'måned';
  const title =
    mode === 'day'
      ? (heading ?? dayTitle.format(asDate(selected)))
      : mode === 'week'
        ? `Uke ${weekNumber(week)}`
        : mode === 'year'
          ? year
          : `${monthName.format(asDate(`${month}-01`))} ${month.slice(0, 4)}`;
  const openDay = (key: string) => {
    pick(key);
    setMode('day');
    rememberCalendarMode('day');
  };
  const openMonth = (key: string) => {
    setMode('month');
    rememberCalendarMode('month');
    setMonth(key);
  };

  return (
    <>
      <section className="overlay calendar page" hidden={Boolean(eventId) && !wide && !editing} aria-label="Kalender">
        <h1 className="sr-only">Kalender</h1>
        <header className="overlay-head">
          {/* The time as the title, like the main screen, with today's date under it.
            A tap goes back to the main screen, the same way the clock opened the calendar. */}
          <button type="button" className="title-button calendar-when" onClick={onClose}>
            <time className="clock" dateTime={now.toISOString()}>
              {formatClock(now)}
            </time>
            <span className="calendar-date">{capitalFirst(todayTitle.format(now))}</span>
          </button>
          <div className="overlay-actions">
            {query === null && <FilterChips only={only} sub={sub} onPerson={pickPerson} onSub={pickSub} />}
            <button
              type="button"
              className="pill round search-button"
              aria-pressed={query !== null}
              onClick={() => setQuery((q) => (q === null ? '' : null))}
            >
              <Icon name="search" label="Søk i kalenderen" />
            </button>
            <CloseButton onClick={onClose} />
          </div>
        </header>

        <div className={`calendar-body${mode === 'day' ? ' day-mode' : ''}${weekFull ? ' week-full' : ''}`}>
          <section
            className={`month mode-${mode}`}
            aria-label={title}
            hidden={weekFull && (Boolean(inlineEvent) || query !== null || Boolean(editing))}
          >
            <div className="month-head">
              {mode === 'day' ? (
                <CalendarTitle
                  main={heading ?? capitalFirst(weekdayName.format(asDate(selected)))}
                  sub={dayDate.format(asDate(selected))}
                />
              ) : mode === 'week' ? (
                <CalendarTitle main={`Uke ${weekNumber(week)}`} sub={rangeText(days[0], days[6])} />
              ) : mode === 'year' ? (
                <CalendarTitle main={year} sub={stats ? `${stats.total} avtaler` : ''} />
              ) : (
                <CalendarTitle
                  main={capitalFirst(monthName.format(asDate(`${month}-01`)))}
                  sub={yearName.format(asDate(`${month}-01`))}
                />
              )}
              <div className="month-nav">
                <div className="mode-switch" role="group" aria-label="Visning">
                  {stacked && (
                    <button type="button" aria-pressed={mode === 'day'} onClick={() => switchMode('day')}>
                      Dag
                    </button>
                  )}
                  <button type="button" aria-pressed={mode === 'week'} onClick={() => switchMode('week')}>
                    Uke
                  </button>
                  <button type="button" aria-pressed={mode === 'month'} onClick={() => switchMode('month')}>
                    Måned
                  </button>
                  {roomy && (
                    <button type="button" aria-pressed={mode === 'year'} onClick={() => switchMode('year')}>
                      År
                    </button>
                  )}
                </div>
                {/* Always shown (only disabled), so the grid never moves when you pick a day. */}
                <button type="button" className="pill small" onClick={() => pick(today)} disabled={onToday}>
                  I dag
                </button>
                <button type="button" className="pill icon" onClick={() => step(-1)} aria-label={`Forrige ${unit}`}>
                  ‹
                </button>
                <button type="button" className="pill icon" onClick={() => step(1)} aria-label={`Neste ${unit}`}>
                  ›
                </button>
                {weekFull && data && (
                  <button type="button" className="pill round add-event" onClick={() => setEditing('new')}>
                    <Icon name="plus" label="Ny avtale" />
                  </button>
                )}
              </div>
            </div>
            {mode === 'day' ? null : mode === 'year' && stats ? (
              <YearView year={year} stats={stats} today={today} selected={selected} onMonth={openMonth} />
            ) : mode === 'week' ? (
              <ol className="week-list">
                {days.map((key, i) => (
                  <WeekDay
                    key={key}
                    day={key}
                    weekday={WEEKDAYS[i]}
                    events={eventsOn(key)}
                    today={key === today}
                    selected={key === selected}
                    now={now}
                    onPick={() => pick(key)}
                    full={weekFull}
                    onDay={() => openDay(key)}
                    onOpen={(id) => {
                      pick(key);
                      onOpenEvent(key, id);
                    }}
                  />
                ))}
              </ol>
            ) : (
              <div className="month-grid">
                {WEEKDAYS.map((d) => (
                  <span key={d} className="weekday" aria-hidden>
                    {d}
                  </span>
                ))}
                {weeks.map((w) =>
                  w.map((d, i) => (
                    <button
                      type="button"
                      key={d.key}
                      aria-pressed={d.key === selected}
                      aria-label={dayLabel(d.key)}
                      className={[
                        'day',
                        holidayOn(d.key)?.red ? 'red' : '',
                        d.inMonth ? '' : 'other',
                        d.key === today ? 'today' : '',
                        d.key === selected ? 'selected' : '',
                        i === 0 ? 'first' : '',
                        i === 6 ? 'last' : '',
                      ].join(' ')}
                      onClick={() => pick(d.key)}
                    >
                      {/* The ISO week number, as in Norway, small in the top left corner of the row. */}
                      {i === 0 && (
                        <span className="week-num" aria-hidden>
                          {weekNumber(d.key)}
                        </span>
                      )}
                      <span className="day-number">{Number(d.key.slice(8))}</span>
                      <span className="dots" aria-hidden>
                        {(people.get(d.key) ?? []).map((w) => (
                          <i key={w} className={`who-${w}`} />
                        ))}
                      </span>
                    </button>
                  )),
                )}
              </div>
            )}
          </section>

          {editing && (
            <EventForm
              key={editing === 'new' ? 'new' : editing.id}
              event={editing === 'new' ? undefined : editing}
              day={selected}
              onCancel={() => setEditing(null)}
              onDone={(saved) => {
                setEditing(null);
                if (!saved) onCloseEvent(selected);
                else {
                  const first = span(saved)[0];
                  if (first !== selected) pick(first);
                  if (editing !== 'new') onOpenEvent(first, saved.id);
                }
              }}
            />
          )}
          {inlineEvent && !editing && (
            <EventDetail
              onEdit={canEdit(inlineEvent) ? () => setEditing(inlineEvent) : undefined}
              key={inlineEvent.id}
              event={inlineEvent}
              when={whenText(inlineEvent, selected, heading)}
              onClose={() => onCloseEvent(selected)}
              onHome={onClose}
              inline
              home={home}
            />
          )}
          {query !== null && !inlineEvent && !editing && (
            <SearchPanel
              query={query}
              hits={hits}
              searched={past.length > 0 || !pastInfo}
              filters={<FilterChips only={only} sub={sub} onPerson={pickPerson} onSub={pickSub} />}
              filtered={only !== null}
              onClearFilter={() => {
                setOnly(null);
                setSub(null);
              }}
              onQuery={setQuery}
              onOpen={(day, id) => {
                setQuery(null);
                pick(day);
                onOpenEvent(day, id);
              }}
              onClose={() => setQuery(null)}
            />
          )}
          {/* The day, built like a departure board: a time badge, the title, the end time. */}
          <section
            className={`card board agenda${scrolled ? ' scrolled' : ''}`}
            hidden={weekFull || Boolean(inlineEvent) || query !== null || Boolean(editing)}
            aria-label={heading ?? dayTitle.format(asDate(selected))}
          >
            <header className="card-head">
              <h2>{headWord ?? capitalFirst(dayTitle.format(asDate(headDay)))}</h2>
              {headWord && <span className="walk">{capitalFirst(dayTitle.format(asDate(headDay)))}</span>}
              {data && (
                <button type="button" className="pill round add-event" onClick={() => setEditing('new')}>
                  <Icon name="plus" label="Ny avtale" />
                </button>
              )}
            </header>
            {phase !== 'done' && (
              <SkeletonRows count={6} badge="time" label="Henter kalenderen" hold={phase === 'wait'} />
            )}
            {phase === 'done' && error === NOT_SET_UP && !data && (
              <p className="muted">Kalenderen er ikke satt opp ennå.</p>
            )}
            {phase === 'done' && error && error !== NOT_SET_UP && !data && (
              <p className="stale">Fikk ikke hentet kalenderen.</p>
            )}
            <div className="agenda-scroll" ref={scroller} onScroll={onAgendaScroll}>
              <HolidayLine day={selected} />
              {phase === 'done' && data && dayEvents.length === 0 && <p className="muted">Ingen avtaler</p>}
              <ol className="departures events" ref={list}>
                {dayEvents.map((e) => (
                  <EventRow
                    key={`${e.id}-${selected}`}
                    event={e}
                    day={selected}
                    past={isPast(e, now)}
                    onOpen={() => onOpenEvent(selected, e.id)}
                  />
                ))}
              </ol>
              {phase === 'done' && memories.length > 0 && (
                <Memories memories={memories} onOpen={(m, id) => onOpenEvent(m.day, id)} />
              )}
              {phase === 'done' &&
                ahead.map((d) => (
                  <section key={d.key} className="agenda-ahead" aria-label={dayTitle.format(asDate(d.key))}>
                    <h3 className="agenda-day" data-day={d.key}>
                      <button type="button" onClick={() => pick(d.key)}>
                        {near[d.key] ?? capitalFirst(dayTitle.format(asDate(d.key)))}
                        {near[d.key] && <span className="muted"> {dayTitle.format(asDate(d.key))}</span>}
                      </button>
                    </h3>
                    <HolidayLine day={d.key} />
                    <ol className="departures events">
                      {d.events.map((e) => (
                        <EventRow
                          key={`${e.id}-${d.key}`}
                          event={e}
                          day={d.key}
                          past={isPast(e, now)}
                          onOpen={() => onOpenEvent(d.key, e.id)}
                        />
                      ))}
                    </ol>
                  </section>
                ))}
            </div>
          </section>
        </div>
        {onLogout && (
          // Quiet links at the bottom right, out of the way of the calendar.
          <footer className="calendar-foot">
            <a className="foot-link" href={SETTINGS_HREF}>
              Innstillinger
            </a>
            <button type="button" className="foot-link" onClick={onLogout}>
              Logg ut
            </button>
          </footer>
        )}
      </section>
      {opened && !wide && !editing && (
        <EventDetail
          onEdit={canEdit(opened) ? () => setEditing(opened) : undefined}
          event={opened}
          when={whenText(opened, selected, heading)}
          onClose={() => onCloseEvent(selected)}
          onHome={onClose}
          home={home}
        />
      )}
    </>
  );
}

function whenText(e: CalendarEvent, day: string, heading: string | null): string {
  if (e.trip) {
    const [first, last] = span(e);
    const today = dayKey(new Date());
    const where = today < first ? untilText(first, today) : today > last ? 'ferdig' : tripDayText(e, today);
    return `${rangeText(first, last)} · ${where}`;
  }
  const { badge, end } = rowTimes(e, day);
  const date = heading ?? capitalFirst(dayTitle.format(asDate(day)));
  if (badge === 'Dag') return `${date}, hele dagen`;
  return `${date} ${badge === '→' ? '' : badge}${end ? `–${end}` : ''}`.replace(/\s+–/, ' til ');
}

const hitDate = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

type SearchProps = {
  query: string;
  hits: { event: CalendarEvent; day: string }[];
  /** False while the older events still load. */
  searched: boolean;
  onQuery: (q: string) => void;
  onOpen: (day: string, id: string) => void;
  onClose: () => void;
  filters: ReactNode;
  filtered: boolean;
  onClearFilter: () => void;
};

type ChipsProps = {
  only: Person | null;
  sub: SubFilter | null;
  onPerson: (p: Person) => void;
  onSub: (s: SubFilter) => void;
};

/** The filter chips: a person, then that person's narrower filters. One state, shown in the
    top bar, or in the search panel while it is open. */
function FilterChips({ only, sub, onPerson, onSub }: ChipsProps) {
  return (
    <div className="legend" role="group" aria-label="Vis bare">
      {PEOPLE.map((w) => (
        <button
          type="button"
          key={w}
          className={`who-${w}${only && only !== w ? ' off' : ''}`}
          aria-pressed={only === w}
          onClick={() => onPerson(w)}
        >
          {only === w ? <Icon name="x" className="legend-x" /> : <i aria-hidden />}
          {WHO_LABEL[w]}
        </button>
      ))}
      {only &&
        SUB_FILTERS[only].map((s) => (
          <button
            type="button"
            key={s}
            className={`sub who-${s === 'sats' ? 'gabbie' : s}${sub && sub !== s ? ' off' : ''}`}
            aria-pressed={sub === s}
            onClick={() => onSub(s)}
          >
            {sub === s ? <Icon name="x" className="legend-x" /> : <i aria-hidden />}
            {SUB_LABEL[s]}
          </button>
        ))}
    </div>
  );
}

/** The search: a field, the filter chips, then the hits as board rows (date | icon | title and place). */
function SearchPanel({
  query,
  hits,
  searched,
  filters,
  filtered,
  onClearFilter,
  onQuery,
  onOpen,
  onClose,
}: SearchProps) {
  return (
    <section className="card board agenda search-panel" aria-label="Søk">
      <header className="card-head">
        <input
          type="search"
          className="search-input"
          value={query}
          placeholder={filtered ? 'Søk i avtalene som vises' : 'Søk i alle avtaler'}
          aria-label={filtered ? 'Søk i avtalene som vises' : 'Søk i alle avtaler'}
          // biome-ignore lint/a11y/noAutofocus: the field is what the user just opened
          autoFocus
          enterKeyHint="search"
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              onClose();
            }
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
        <button type="button" className="pill round" onClick={onClose}>
          <Icon name="x" label="Lukk søket" />
        </button>
      </header>
      <div className="search-filters">{filters}</div>
      <div className="agenda-scroll">
        {query.trim().length >= 2 && hits.length === 0 && (
          <p className="muted">
            {searched ? 'Fant ingen avtaler' : 'Søker …'}
            {searched && filtered && (
              <>
                {' '}
                <button type="button" className="link-button" onClick={onClearFilter}>
                  Søk i alle
                </button>
              </>
            )}
          </p>
        )}
        <ol className="departures events search-hits">
          {hits.map(({ event: e, day }) => {
            const { who, title } = whoOf(e.title);
            const place = e.location ? placeName(e.location) : '';
            return (
              <li key={e.id} className={`who-${who ?? 'other'}${day < dayKey(new Date()) ? ' past' : ''}`}>
                <button type="button" className="event-open" onClick={() => onOpen(day, e.id)}>
                  <span className="event-row">
                    <span className="line when-badge hit-date">{hitDate.format(asDate(day))}</span>
                    <EventIcon event={e} className="row-event-icon" />
                    <span className="event-main">
                      <span className="destination">{title}</span>
                      {(who || place) && (
                        <span className="event-place">
                          {who && <span className="event-who">{WHO_LABEL[who]}</span>}
                          {who && place && ' · '}
                          {place}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

type YearProps = {
  year: string;
  stats: ReturnType<typeof yearStats>;
  today: string;
  selected: string;
  onMonth: (month: string) => void;
};

/** Twelve small months, busier days brighter, and the year in numbers. A tap opens the month. */
function YearView({ year, stats, today, selected, onMonth }: YearProps) {
  return (
    <div className="year-view">
      <div className="year-grid">
        {MONTH_SHORT.map((name, m) => {
          const key = `${year}-${String(m + 1).padStart(2, '0')}`;
          return (
            <button
              type="button"
              key={key}
              className="year-month"
              onClick={() => onMonth(key)}
              aria-label={`${capitalFirst(monthName.format(asDate(`${key}-01`)))}, ${stats.perMonth[m]} avtaler`}
            >
              <span className="year-month-head">
                <span>{name}</span>
                <span className="muted">{stats.perMonth[m] || ''}</span>
              </span>
              {/* The grid sits on a span: Safari on iOS 12 ignores display: grid on a button. */}
              <span className="year-days" aria-hidden>
                {monthGrid(key)
                  .flat()
                  .map((d) => (
                    <i
                      key={d.key}
                      className={[
                        d.inMonth ? `heat-${stats.heat.get(d.key) ?? 0}` : 'out',
                        d.inMonth && holidayOn(d.key)?.red ? 'red' : '',
                        d.key === today ? 'today' : '',
                        d.key === selected && d.key !== today ? 'selected' : '',
                      ].join(' ')}
                    />
                  ))}
              </span>
            </button>
          );
        })}
      </div>
      <dl className="year-stats">
        {stats.facts.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Earlier years on this date: one line per event, the years ago first. */
function Memories({ memories, onOpen }: { memories: Memory[]; onOpen: (m: Memory, id: string) => void }) {
  return (
    <section className="memories" aria-label="Minner">
      {memories.map((m) => (
        <div key={m.day} className="memory">
          <h3 className="memory-head">{yearsAgoText(m.years)}</h3>
          {m.events.map((e) => {
            const { who, title } = whoOf(e.title);
            return (
              <button key={e.id} type="button" className="memory-event" onClick={() => onOpen(m, e.id)}>
                <EventIcon event={e} className="memory-icon" />
                <span className="memory-text">
                  <span className="memory-title">{title}</span>
                  {who && <span className={`memory-who who-${who}`}>{WHO_LABEL[who]}</span>}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </section>
  );
}

function dayLabel(key: string): string {
  const holiday = holidayOn(key);
  return `${dayTitle.format(asDate(key))}${holiday ? `, ${holiday.name}` : ''}`;
}

/** A holiday or special day, as a line above the day's events. */
function HolidayLine({ day }: { day: string }) {
  const holiday = holidayOn(day);
  if (!holiday) return null;
  return (
    <p className={`holiday-line${holiday.red ? ' red' : ''}`}>
      <Icon name={holiday.icon} />
      {holiday.name}
    </p>
  );
}

/** The title of the month or the week: the name, then the year or the dates in grey. */
function CalendarTitle({ main, sub }: { main: string; sub: string }) {
  return (
    <h2 className="calendar-title">
      {main} <span className="calendar-title-sub">{sub}</span>
    </h2>
  );
}

type WeekDayProps = {
  day: string;
  weekday: string;
  events: CalendarEvent[];
  today: boolean;
  selected: boolean;
  now: Date;
  onPick: () => void;
  /** The whole week fills the view: every event, each its own button. */
  full?: boolean;
  /** Full: the date opens the day view. */
  onDay?: () => void;
  /** Full: an event opens its details. */
  onOpen?: (id: string) => void;
};

// One day of the week view: the date on the left, the first events (time and title) on the right.
function WeekDay({ day, weekday, events, today, selected, now, onPick, full, onDay, onOpen }: WeekDayProps) {
  const holiday = holidayOn(day);
  if (full) {
    return (
      <li>
        <div
          className={[
            'week-day full',
            today ? 'today' : '',
            selected ? 'selected' : '',
            holiday?.red ? 'red' : '',
          ].join(' ')}
        >
          <button
            type="button"
            className="week-date"
            aria-label={`Vis ${dayTitle.format(asDate(day))}`}
            onClick={onDay}
          >
            <span className="week-weekday">{weekday}</span>
            <span className="day-number">{Number(day.slice(8))}</span>
          </button>
          <span className="week-events">
            {holiday && (
              <span className={`week-event week-holiday${holiday.red ? ' red' : ''}`}>
                <Icon name={holiday.icon} className="week-icon" />
                <span className="week-title">{holiday.name}</span>
              </span>
            )}
            {events.map((e) => {
              const { who, title } = whoOf(e.title);
              const { badge } = rowTimes(e, day);
              return (
                <button
                  type="button"
                  key={e.id}
                  className={`week-event week-open who-${who ?? 'other'}${isMaybe(e.title) ? ' maybe' : ''}${isPast(e, now) ? ' past' : ''}`}
                  onClick={() => onOpen?.(e.id)}
                >
                  <span className="week-time">{badge === 'Dag' ? 'Hele dagen' : badge}</span>
                  <EventIcon event={e} className="week-icon" />
                  <span className="week-title">{title}</span>
                </button>
              );
            })}
            {!holiday && events.length === 0 && <span className="week-event week-none">Ingen avtaler</span>}
          </span>
        </div>
      </li>
    );
  }
  // The holiday name takes one of the rows.
  const shown = events.slice(0, holiday ? WEEK_ROW_EVENTS - 1 : WEEK_ROW_EVENTS);
  const more = events.length - shown.length;
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`${dayTitle.format(asDate(day))}, ${events.length ? `${events.length} avtaler` : 'ingen avtaler'}`}
        className={['week-day', today ? 'today' : '', selected ? 'selected' : '', holiday?.red ? 'red' : ''].join(' ')}
        onClick={onPick}
      >
        <span className="week-date">
          <span className="week-weekday">{weekday}</span>
          <span className="day-number">{Number(day.slice(8))}</span>
        </span>
        <span className="week-events">
          {holiday && (
            <span className={`week-event week-holiday${holiday.red ? ' red' : ''}`}>
              <Icon name={holiday.icon} className="week-icon" />
              <span className="week-title">{holiday.name}</span>
            </span>
          )}
          {shown.map((e, i) => {
            const { who, title } = whoOf(e.title);
            const { badge } = rowTimes(e, day);
            return (
              <span
                key={e.id}
                className={`week-event who-${who ?? 'other'}${isMaybe(e.title) ? ' maybe' : ''}${isPast(e, now) ? ' past' : ''}`}
              >
                <span className="week-time">{badge === 'Dag' ? 'Hele dagen' : badge}</span>
                <EventIcon event={e} className="week-icon" />
                <span className="week-title">{title}</span>
                {/* On the last line, not a line of its own: a short row has no room for it. */}
                {more > 0 && i === shown.length - 1 && <span className="week-more">+{more} til</span>}
              </span>
            );
          })}
        </span>
      </button>
    </li>
  );
}

type RowProps = { event: CalendarEvent; day: string; past: boolean; onOpen: () => void };

// A row of the day list. It opens the details; with a place it also gets a map under the text.
function EventRow({ event: e, day, past, onOpen }: RowProps) {
  const { who, title } = whoOf(e.title);
  const { badge, end } = rowTimes(e, day);
  // Man Utd matches show the competition, not the stadium and its map.
  const place = mapPlace(e);
  const { point } = usePlace({ ...e, location: place, geo: place ? e.geo : undefined });
  const sub = e.trip
    ? tripDayText(e, day)
    : place
      ? placeName(place)
      : isHomePlace(e.location)
        ? 'Hjemme'
        : e.categories?.join(', ');
  const content = (
    <>
      <span className="line when-badge" title={who ? WHO_LABEL[who] : undefined}>
        {badge}
      </span>
      {/* The icon has its own column, so the titles line up. */}
      <EventIcon event={e} className="row-event-icon" />
      <span className="event-main">
        <span className="destination">{title}</span>
        {(who || sub) && (
          <span className="event-place">
            {who && <span className="event-who">{WHO_LABEL[who]}</span>}
            {who && sub && ' · '}
            {sub}
          </span>
        )}
      </span>
      <span className="time">
        <span className="event-end">{end}</span>
      </span>
      {/* The map in its own row under the text, so the first row stays centred. */}
      {place && (point ? <PlaceMap point={point} className="thumb" /> : <MapSkeleton className="thumb" />)}
    </>
  );
  return (
    <li
      data-key={`${e.id}-${day}`}
      className={`who-${who ?? 'other'}${isMaybe(e.title) ? ' maybe' : ''}${past ? ' past' : ''}${place ? ' has-place' : ''}`}
    >
      <button
        type="button"
        className="event-open"
        onClick={onOpen}
        aria-label={`${title}, vis ${place ? 'kart og detaljer' : 'detaljer'}`}
      >
        {/* The grid sits on a span: Safari on iOS 12 ignores display: grid on a button. */}
        <span className="event-row">{content}</span>
      </button>
    </li>
  );
}
