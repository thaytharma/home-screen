import { useNow } from '../hooks';
import { LOGIN_HREF } from '../lib/session';
import { formatClock } from '../lib/time';

const today = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Oslo',
});
const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

// The login, in the style of the main screen: the clock on top, then one card
// with a link to the shared login of the site. It comes back here after login.
// The clock shows the screen works before you log in.
export function Login() {
  const now = useNow();
  return (
    <main className="login">
      {/* The same photo as the shared login. iOS 12 (the wall iPad) has no WebP and gets the JPEG. */}
      <div className="login-backdrop" aria-hidden="true">
        <picture>
          <source srcSet={`${import.meta.env.BASE_URL}login-bg.webp`} type="image/webp" />
          <img src={`${import.meta.env.BASE_URL}login-bg.jpg`} alt="" decoding="async" />
        </picture>
      </div>
      <header className="login-when">
        <time className="login-clock" dateTime={now.toISOString()}>
          {formatClock(now)}
        </time>
        <span className="login-date">{capital(today.format(now))}</span>
      </header>
      <div className="card login-card">
        <div className="login-title">
          <svg className="login-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M3.5 10.5 12 3.5l8.5 7M5.5 9v11h13V9M10 20v-6h4v6" />
          </svg>
          <div>
            <h1>Hjem</h1>
            <p className="muted">Avganger, vær og kalender</p>
          </div>
        </div>
        <a className="login-submit" href={LOGIN_HREF}>
          Logg inn
        </a>
        <p className="login-note muted">Med e-post og passord. Du logger inn én gang per enhet.</p>
      </div>
    </main>
  );
}
