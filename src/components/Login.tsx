import { useNow } from '../hooks';
import { LOGIN_HREF } from '../lib/session';
import { formatClock } from '../lib/time';
import { MARK } from '../lib/mark';
import { Icon } from './Icon';

const today = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Oslo',
});
const ADDRESS = 'Fougstads gate 8B';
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
        {/* Two titles take turns, each with its own icon: the heart with "Vårt hjem", the FG8B mark with
            the address. Icon and text change together. Screen readers get both once. */}
        <div className="login-title">
          <span className="login-icon" aria-hidden="true">
            <Icon name="heart" className="swap-a heart" />
            <svg
              className="icon swap-b login-mark"
              viewBox={`0 0 ${MARK.width} ${MARK.height}`}
              focusable="false"
              aria-hidden="true"
            >
              <path d={MARK.fg} />
              <path className="login-mark-8b" d={MARK.b8} />
            </svg>
          </span>
          <div className="login-head">
            <h1>
              <span className="sr-only">Vårt hjem, {ADDRESS}</span>
              <span className="login-swap" aria-hidden="true">
                <span className="swap-a">Vårt hjem</span>
                <span className="swap-b">{ADDRESS}</span>
              </span>
            </h1>
            <p className="muted">Kalender, vær og avganger</p>
          </div>
        </div>
        <a className="login-submit" href={LOGIN_HREF}>
          Logg inn
        </a>
        <p className="login-note muted">
          Med e-post og passord.
          <br />
          Du logger inn én gang per enhet.
        </p>
      </div>
    </main>
  );
}
