import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePolling } from '../hooks';
import {
  addDays,
  type CalendarData,
  coveredDays,
  dayKey,
  eventsOnDay,
  fetchCalendar,
  monthGrid,
  NOT_SET_UP,
  shiftMonth,
  timeLabel,
} from '../lib/calendar';

// Like the weather view: close by itself so the iPad goes back to the departures.
export const CALENDAR_AUTO_CLOSE_MS = 2 * 60_000;
const REFRESH_MS = 10 * 60_000;

const monthName = new Intl.DateTimeFormat('nb-NO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayTitle = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const WEEKDAYS = ['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn'];

const asDate = (key: string) => new Date(`${key}T12:00:00Z`);

type Props = { dataKey: string; onClose: () => void; onLogout: () => void };

export function Calendar({ dataKey, onClose, onLogout }: Props) {
  const today = dayKey(new Date());
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const load = useCallback((signal: AbortSignal) => fetchCalendar(dataKey, signal), [dataKey]);
  const { data, error } = usePolling<CalendarData>(load, REFRESH_MS);

  // Any tap restarts the timer, so it does not close while you look around.
  const [touched, setTouched] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: touched only restarts the timer.
  useEffect(() => {
    const id = setTimeout(onClose, CALENDAR_AUTO_CLOSE_MS);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, touched]);

  const events = data?.events ?? [];
  const busy = useMemo(() => coveredDays(events), [events]);
  const weeks = useMemo(() => monthGrid(month), [month]);
  const dayEvents = eventsOnDay(events, selected);
  const tomorrow = addDays(today, 1);
  const label = selected === today ? 'I dag' : selected === tomorrow ? 'I morgen' : dayTitle.format(asDate(selected));

  const pick = (key: string) => {
    setSelected(key);
    if (!key.startsWith(month)) setMonth(key.slice(0, 7));
  };

  return (
    <div
      className="overlay calendar"
      role="dialog"
      aria-modal="true"
      aria-label="Kalender"
      onPointerDown={() => setTouched((n) => n + 1)}
    >
      <header className="overlay-head">
        <h1>Kalender</h1>
        <div className="overlay-actions">
          <button type="button" className="pill subtle" onClick={onLogout}>
            Logg ut
          </button>
          <button type="button" className="pill" onClick={onClose}>
            Lukk
          </button>
        </div>
      </header>

      <div className="calendar-body">
        <section className="month" aria-label={monthName.format(asDate(`${month}-01`))}>
          <div className="month-head">
            <button
              type="button"
              className="pill"
              onClick={() => setMonth(shiftMonth(month, -1))}
              aria-label="Forrige måned"
            >
              ‹
            </button>
            <h2>{monthName.format(asDate(`${month}-01`))}</h2>
            <button
              type="button"
              className="pill"
              onClick={() => setMonth(shiftMonth(month, 1))}
              aria-label="Neste måned"
            >
              ›
            </button>
          </div>
          <div className="month-grid">
            {WEEKDAYS.map((d) => (
              <span key={d} className="weekday" aria-hidden>
                {d}
              </span>
            ))}
            {weeks.flat().map((d) => (
              <button
                type="button"
                key={d.key}
                aria-pressed={d.key === selected}
                aria-label={dayTitle.format(asDate(d.key))}
                className={[
                  'day',
                  d.inMonth ? '' : 'other',
                  d.key === today ? 'today' : '',
                  d.key === selected ? 'selected' : '',
                ].join(' ')}
                onClick={() => pick(d.key)}
              >
                <span>{Number(d.key.slice(8))}</span>
                {busy.has(d.key) && <i className="dot" aria-hidden />}
              </button>
            ))}
          </div>
          {selected !== today && (
            <button type="button" className="pill subtle today-button" onClick={() => pick(today)}>
              Til i dag
            </button>
          )}
        </section>

        <section className="agenda" aria-label={label}>
          <h2 className="agenda-title">{label}</h2>
          {!data && !error && <p className="muted">Henter kalenderen …</p>}
          {error === NOT_SET_UP && !data && <p className="muted">Kalenderen er ikke satt opp ennå.</p>}
          {error && error !== NOT_SET_UP && !data && <p className="stale">Fikk ikke hentet kalenderen.</p>}
          {data && dayEvents.length === 0 && <p className="muted">Ingen avtaler</p>}
          <ol className="events">
            {dayEvents.map((e) => (
              <li key={`${e.id}-${selected}`} className={e.allDay ? 'all-day' : undefined}>
                <span className="event-time">{timeLabel(e, selected)}</span>
                <span className="event-title">{e.title}</span>
                {e.location && <span className="event-place muted">{e.location}</span>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
