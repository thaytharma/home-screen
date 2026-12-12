import { useState } from 'react';
import { type CalendarEvent, WHO_LABEL } from '../lib/calendar';
import { addDays } from '../lib/calendar';
import { canSignIn, createEvent, deleteEvent, type EditWho, editErrorText, updateEvent } from '../lib/calendarEdit';
import { type Form, formInput, initial, minutes, pad, placeLine } from '../lib/eventForm';
import { LOGIN_HREF } from '../lib/session';
import { Icon } from './Icon';

const WHO: EditWho[] = ['thay', 'both', 'gabbie'];

type Props = {
  /** The event to change; none for a new one. */
  event?: CalendarEvent;
  /** The picked day: a new event starts on it. */
  day: string;
  /** After a save (the saved event) or a delete (null). */
  onDone: (event: CalendarEvent | null) => void;
  onCancel: () => void;
};

/** Create or change one event in the shared calendar, or delete it (two taps). */
export function EventForm({ event, day, onDone, onCancel }: Props) {
  const [form, setForm] = useState(() => initial(event, day));
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setError('');
  };
  const signedIn = canSignIn();

  const save = async () => {
    const input = formInput(form);
    if (typeof input === 'string') {
      setError(input);
      return;
    }
    // The same place as before keeps its lines (and with them the map point in iCloud).
    if (event?.location && input.location === placeLine(event.location)) input.location = event.location;
    setBusy('save');
    try {
      onDone(event ? await updateEvent(event, input) : await createEvent(input));
    } catch (e) {
      setError(editErrorText(e));
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!event) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy('delete');
    try {
      await deleteEvent(event);
      onDone(null);
    } catch (e) {
      setError(editErrorText(e));
      setBusy(null);
      setConfirmDelete(false);
    }
  };

  // Moving the start moves the end with it, so the length stays.
  const setFromDay = (v: string) => {
    if (!v) return set({ fromDay: v });
    const gap = Math.round((Date.parse(form.toDay) - Date.parse(form.fromDay)) / 864e5) || 0;
    set({ fromDay: v, toDay: addDays(v, Math.max(gap, 0)) });
  };
  const setFromTime = (v: string) => {
    if (!v || form.fromDay !== form.toDay) return set({ fromTime: v });
    const len = minutes(form.toTime) - minutes(form.fromTime);
    const end = Math.min(minutes(v) + Math.max(len, 0), 23 * 60 + 59);
    set({ fromTime: v, toTime: `${pad(Math.floor(end / 60))}:${pad(end % 60)}` });
  };

  return (
    <section className="card board agenda event-form" aria-label={event ? 'Endre avtale' : 'Ny avtale'}>
      <header className="card-head">
        <h2>{event ? 'Endre avtale' : 'Ny avtale'}</h2>
        <button type="button" className="pill round" onClick={onCancel} disabled={busy !== null}>
          <Icon name="x" label="Avbryt" />
        </button>
      </header>
      <form
        className="agenda-scroll form-body"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!signedIn && (
          <p className="form-note">
            Logg inn på nytt på denne enheten for å endre kalenderen. <a href={`${LOGIN_HREF}&logout=1`}>Logg inn</a>
          </p>
        )}
        <div className="legend form-who" role="group" aria-label="Hvem">
          {WHO.map((w) => (
            <button
              type="button"
              key={w}
              className={`who-${w}${form.who && form.who !== w ? ' off' : ''}`}
              aria-pressed={form.who === w}
              onClick={() => set({ who: w })}
            >
              <i aria-hidden />
              {WHO_LABEL[w]}
            </button>
          ))}
        </div>
        <label className="field">
          <span>Tittel</span>
          <input
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            maxLength={200}
            enterKeyHint="done"
            // biome-ignore lint/a11y/noAutofocus: a new event starts with its title
            autoFocus={!event}
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={form.allDay} onChange={(e) => set({ allDay: e.target.checked })} />
          <span>Hele dagen</span>
        </label>
        <div className="field-row">
          <label className="field">
            <span>Fra</span>
            <input type="date" value={form.fromDay} onChange={(e) => setFromDay(e.target.value)} required />
          </label>
          {!form.allDay && (
            <label className="field time">
              <span className="sr-only">Starttid</span>
              <input type="time" value={form.fromTime} onChange={(e) => setFromTime(e.target.value)} required />
            </label>
          )}
        </div>
        <div className="field-row">
          <label className="field">
            <span>Til</span>
            <input
              type="date"
              value={form.toDay}
              min={form.fromDay}
              onChange={(e) => set({ toDay: e.target.value })}
              required
            />
          </label>
          {!form.allDay && (
            <label className="field time">
              <span className="sr-only">Sluttid</span>
              <input type="time" value={form.toTime} onChange={(e) => set({ toTime: e.target.value })} required />
            </label>
          )}
        </div>
        <label className="field">
          <span>Sted</span>
          <input value={form.location} onChange={(e) => set({ location: e.target.value })} maxLength={300} />
        </label>
        <label className="field">
          <span>Notater</span>
          <textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={4000} />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          {event && (
            <button
              type="button"
              className={`pill subtle danger${confirmDelete ? ' armed' : ''}`}
              onClick={remove}
              disabled={busy !== null}
            >
              <Icon name="trash" />
              {busy === 'delete' ? 'Sletter …' : confirmDelete ? 'Ja, slett' : 'Slett'}
            </button>
          )}
          <span className="form-space" />
          <button type="button" className="pill subtle" onClick={onCancel} disabled={busy !== null}>
            Avbryt
          </button>
          <button type="submit" className="pill primary" disabled={busy !== null}>
            {busy === 'save' ? 'Lagrer …' : 'Lagre'}
          </button>
        </div>
        {event?.repeat && <p className="muted form-hint">Bare denne gangen endres, ikke hele serien.</p>}
      </form>
    </section>
  );
}
