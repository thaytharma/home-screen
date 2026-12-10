import { Board } from './components/Board';
import { Weather } from './components/Weather';
import { boards } from './config';
import { useNow } from './hooks';
import { formatClock } from './lib/time';

const date = new Intl.DateTimeFormat('nb-NO', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Oslo',
});

export function App() {
  const now = useNow();
  return (
    <main className="screen">
      <header className="top">
        <time className="clock" dateTime={now.toISOString()}>
          {formatClock(now)}
        </time>
        <span className="date">{date.format(now)}</span>
      </header>
      <div className="grid">
        <Weather />
        {boards.map((b) => (
          <Board key={b.stopPlaceId} board={b} now={now} />
        ))}
      </div>
      <footer className="credit">Avganger fra Entur</footer>
    </main>
  );
}
