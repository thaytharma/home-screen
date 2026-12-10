import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useNow } from '../hooks';
import { LOGIN_HREF, type LoginResult } from '../lib/session';
import { formatClock } from '../lib/time';

type Props = { onLogin: (password: string) => Promise<LoginResult> };

const MESSAGES: Record<Exclude<LoginResult, 'ok'>, string> = {
  wrong: 'Feil passord',
  error: 'Fikk ikke kontakt. Prøv igjen.',
};

const today = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Oslo',
});
const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// The login, in the style of the main screen: the clock on top, then one card
// with the password. The clock shows the screen works before you log in.
export function Login({ onLogin }: Props) {
  const now = useNow();
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Counts wrong tries, so the card shakes again on each one.
  const [tries, setTries] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tries) input.current?.select();
  }, [tries]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setMessage(null);
    const result = await onLogin(password);
    setBusy(false);
    if (result !== 'ok') {
      setMessage(MESSAGES[result]);
      setTries((n) => n + 1);
    }
  };

  return (
    <main className="login">
      <header className="login-when">
        <time className="login-clock" dateTime={now.toISOString()}>
          {formatClock(now)}
        </time>
        <span className="login-date">{capital(today.format(now))}</span>
      </header>
      <form key={tries} onSubmit={submit} className={`card login-card${tries ? ' shake' : ''}`}>
        <div className="login-title">
          <svg className="login-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M3.5 10.5 12 3.5l8.5 7M5.5 9v11h13V9M10 20v-6h4v6" />
          </svg>
          <div>
            <h1>Hjem</h1>
            <p className="muted">Avganger, vær og kalender</p>
          </div>
        </div>
        {/* A username field lets iCloud Keychain save and fill the password. */}
        <input type="text" name="username" autoComplete="username" value="hjem" readOnly hidden />
        <label htmlFor="password">Passord</label>
        <div className={`login-field${message ? ' invalid' : ''}`}>
          <input
            ref={input}
            id="password"
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            aria-invalid={message ? true : undefined}
            aria-describedby="login-message"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setMessage(null);
            }}
          />
          <button
            type="button"
            className="login-show"
            onClick={() => setShow((s) => !s)}
            aria-pressed={show}
            aria-label={show ? 'Skjul passord' : 'Vis passord'}
          >
            {show ? 'Skjul' : 'Vis'}
          </button>
        </div>
        <p id="login-message" className="login-message" role="alert">
          {message}
        </p>
        <button type="submit" className="login-submit" disabled={busy || !password}>
          {busy ? 'Åpner …' : 'Logg inn'}
        </button>
        <a className="login-email" href={LOGIN_HREF}>
          Logg inn med e-post
        </a>
        <p className="login-note muted">Du logger inn én gang per enhet.</p>
      </form>
    </main>
  );
}
