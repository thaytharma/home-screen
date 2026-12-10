import { Board } from './components/Board';
import { Login } from './components/Login';
import { Weather } from './components/Weather';
import type { HomeConfig } from './config';
import { useNow } from './hooks';
import { useStayFresh, useWakeLock } from './lib/freshness';
import { type LoadVault, loadVaultFile, useSession } from './lib/session';
import { formatClock } from './lib/time';

const date = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Oslo',
});

const osloHour = new Intl.DateTimeFormat('nb-NO', { hour: 'numeric', hour12: false, timeZone: 'Europe/Oslo' });

// Dim the screen at night, so the iPad does not light up the hallway.
export function isNight(now: Date): boolean {
  const hour = Number(osloHour.format(now));
  return hour >= 23 || hour < 6;
}

function Dashboard({ config, onLogout }: { config: HomeConfig; onLogout: () => void }) {
  const now = useNow();
  useStayFresh();
  useWakeLock();
  return (
    <main className={isNight(now) ? 'screen night' : 'screen'}>
      <header className="top">
        <div className="when">
          {/* Double tap the clock to log out. */}
          <time className="clock" dateTime={now.toISOString()} onDoubleClick={onLogout}>
            {formatClock(now)}
          </time>
          <span className="date">{date.format(now)}</span>
        </div>
        <Weather lat={config.home.lat} lon={config.home.lon} />
      </header>
      <div className="boards">
        {config.boards.map((b) => (
          <Board key={b.stopPlaceId} board={b} now={now} />
        ))}
      </div>
      <footer className="credit">Avganger fra Entur · Vær fra MET Norge</footer>
    </main>
  );
}

export function App({ loadVault = loadVaultFile }: { loadVault?: LoadVault }) {
  const { config, state, login, logout } = useSession(loadVault);
  if (state === 'checking') return <main className="login muted">Åpner …</main>;
  if (!config) return <Login onLogin={login} />;
  return <Dashboard config={config} onLogout={logout} />;
}
