import { type ReactNode, useEffect, useRef } from 'react';
import { type Polled, SKELETON_DELAY_MS, useFlip, useSkeleton } from '../hooks';
import { SkeletonCard, SkeletonRows } from './Skeleton';
import {
  daySummary,
  type Forecast,
  type Nowcast,
  precipitationText,
  WEATHER_AUTO_CLOSE_MS,
  needsSunCream,
  symbolIcon,
  symbolWord,
  uvClass,
  uvText,
  windFromText,
} from '../lib/weather';

const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', timeZone: 'Europe/Oslo' });
const osloDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' });

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** A small "UV 6" after the weather word, in the colour of the level. Only when sun cream is needed. */
function UvTag({ uv }: { uv: number | null }) {
  if (uv === null || !needsSunCream(uv)) return null;
  return <span className={`aimed uv ${uvClass(uv)}`}> UV {Math.round(uv)}</span>;
}

function temp(t: number): string {
  return `${Math.round(t)}°`;
}

type FullProps = {
  weather: Polled<Forecast>;
  now: Date;
  /** The place the weather is for, as the title (the same as the weather card). */
  place: string;
  onClose: () => void;
};

const shortDay = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', timeZone: 'Europe/Oslo' });
const dayBadge = (date: string) => capital(shortDay.format(new Date(`${date}T12:00:00`)).replace('.', ''));

function BoardHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="card-head">
      <h2>{title}</h2>
      {children}
    </header>
  );
}

// The full forecast, built like the stop view: two boards side by side, with
// the same rows as the weather card. Hours on the left, days on the right.
export function WeatherFull({ weather, now, place, onClose }: FullProps) {
  const { data, error } = weather;

  useEffect(() => {
    const id = setTimeout(onClose, WEATHER_AUTO_CLOSE_MS);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(id);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const todayKey = osloDay.format(now);
  const today = data?.days.find((d) => d.date === todayKey);
  // Only hours still to come, like the weather card, so the list moves on each hour.
  const hours = data ? data.hours.filter((h) => h.time > now).slice(0, 24) : [];
  const phase = useSkeleton(!data, { delay: SKELETON_DELAY_MS });
  // The same slide and fade as the boards when the hour or the forecast changes.
  const hoursList = useRef<HTMLOListElement>(null);
  const daysList = useRef<HTMLOListElement>(null);
  useFlip(hoursList);
  useFlip(daysList);

  return (
    <div className="overlay stop-full" role="dialog" aria-modal="true" aria-label={`Været på ${place}`}>
      <header className="overlay-head">
        {/* The title also goes back to the main screen. */}
        <h1>
          <button type="button" className="title-button" onClick={onClose}>
            {place}
          </button>
        </h1>
        <button type="button" className="pill" onClick={onClose}>
          Lukk
        </button>
      </header>
      <div className="boards stop-boards">
        {phase !== 'done' && (
          <>
            <SkeletonCard title="Neste timer" badge="hour" label="Henter været" hold={phase === 'wait'} />
            <SkeletonCard title="Neste dager" badge="hour" label="Henter været" hold={phase === 'wait'} />
          </>
        )}
        {phase === 'done' && data && (
          <>
            <section className="card board weather-panel" aria-label="Neste timer">
              <BoardHead title="Neste timer">
                {error ? (
                  <span className="stale">Ikke oppdatert</span>
                ) : (
                  <span className="walk" title="Vind">
                    <WindIcon from={data.now.windFrom} /> {Math.round(data.now.wind)} m/s{' '}
                    {windFromText(data.now.windFrom)}
                  </span>
                )}
              </BoardHead>
              <ol className="departures" ref={hoursList}>
                <li className="weather-now" data-key="now">
                  <span className="line hour">Nå</span>
                  <span className="destination">
                    <span className="row-icon" aria-hidden>
                      {symbolIcon(data.now.symbol)}
                    </span>
                    {capital(symbolWord(data.now.symbol) ?? '')}
                    {data.now.precipitation > 0 && <span className="aimed rain"> {data.now.precipitation} mm</span>}
                    <UvTag uv={data.now.uv} />
                  </span>
                  <span className="time">
                    <span key={temp(data.now.temperature)} className="tick">
                      {temp(data.now.temperature)}
                    </span>
                  </span>
                </li>
                {hours.map((h) => (
                  <li key={h.time.toISOString()} data-key={h.time.toISOString()}>
                    <span className="line hour">{hour.format(h.time)}</span>
                    <span className="destination">
                      <span className="row-icon" aria-hidden>
                        {symbolIcon(h.symbol)}
                      </span>
                      {capital(symbolWord(h.symbol) ?? '')}
                      {h.precipitation > 0 && <span className="aimed rain"> {h.precipitation} mm</span>}
                      <UvTag uv={h.uv} />
                    </span>
                    <span className="time">
                      <span key={temp(h.temperature)} className="tick">
                        {temp(h.temperature)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="card-foot situations" />
            </section>
            <section className="card board weather-panel" aria-label="Neste dager">
              <BoardHead title="Neste dager">
                {today && (
                  <span className="walk" title="I dag">
                    I dag {temp(today.max)} / {temp(today.min)}
                  </span>
                )}
              </BoardHead>
              <ol className="departures" ref={daysList}>
                {data.days.map((d) => (
                  <li key={d.date} data-key={d.date} className={d.date === todayKey ? 'weather-now' : undefined}>
                    <span className="line hour">{d.date === todayKey ? 'I dag' : dayBadge(d.date)}</span>
                    <span className="destination">
                      <span className="row-icon" aria-hidden>
                        {symbolIcon(d.symbol)}
                      </span>
                      {capital(symbolWord(d.symbol) ?? '')}
                      {d.precipitation > 0 && <span className="aimed rain"> {d.precipitation} mm</span>}
                      <UvTag uv={d.uvMax} />
                    </span>
                    <span className="time">
                      <span key={`${temp(d.max)}${temp(d.min)}`} className="tick">
                        {temp(d.max)} <span className="day-min">{temp(d.min)}</span>
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="card-foot situations" />
            </section>
          </>
        )}
      </div>
      <p className="credit">Data fra MET Norge</p>
    </div>
  );
}

type PanelProps = {
  weather: Polled<Forecast>;
  nowcast: Polled<Nowcast>;
  now: Date;
  /** The place the weather is for, as the card title. */
  place: string;
  onOpen: () => void;
  /** The main screen keeps every card on the skeleton until all sections have loaded. */
  skeleton?: boolean;
};

// The weather card on the main screen, built like a departure board: one row
// for now, then one row per hour. Tap it for the full forecast.
export function WeatherPanel({ weather, nowcast, now, place, onOpen, skeleton = false }: PanelProps) {
  const { data, error } = weather;
  const nc = nowcast.data;
  const list = useRef<HTMLOListElement>(null);
  useFlip(list);
  const stale = Boolean(error || nowcast.error);
  if (!data || skeleton) {
    const failed = Boolean(error) && !data && !skeleton;
    return (
      <section className="card board weather-panel" aria-label={`Været på ${place}`}>
        <header className="card-head">
          <h2>{place}</h2>
          {failed ? <span className="stale">Ingen værdata</span> : <span className="sk sk-meta" />}
        </header>
        {failed ? <p className="muted">Fikk ikke hentet været</p> : <SkeletonRows badge="hour" label="Henter været" />}
        <p className="card-foot situations" />
      </section>
    );
  }
  const temperature = nc?.temperature ?? data.now.temperature;
  const wind = nc?.wind ?? data.now.wind;
  const windFrom = nc ? nc.windFrom : data.now.windFrom;
  const symbol = nc?.symbol ?? data.now.symbol;
  const summary = daySummary(symbol, data.hours, now);
  const rain = nc ? precipitationText(nc.rates, now) : null;
  const rainSoon = rain !== null && /^Nedbør|^Opphold om/.test(rain);
  // In the sun cream season the UV advice comes first: it is what to act on.
  const uv = uvText([data.now, ...data.hours], now);
  // Enough hours to fill the card at any size, into the next day if needed.
  // "Nå" plus 12 hours is 13 rows, as many as a board fetches.
  const hours = data.hours.filter((h) => h.time > now).slice(0, 12);

  return (
    <section className="card board weather-panel" aria-label={`Været på ${place}`}>
      {/* One button over the whole card: tap anywhere to see the full forecast. */}
      <button type="button" className="wp-open" onClick={onOpen} aria-label="Vis hele værvarselet" />
      <header className="card-head">
        <h2>{place}</h2>
        {stale ? (
          <span className="stale">Ikke oppdatert</span>
        ) : (
          <span className="walk" title="Vind">
            <WindIcon from={windFrom} /> {Math.round(wind)} m/s {windFromText(windFrom)}
          </span>
        )}
      </header>
      <ol className="departures" ref={list}>
        <li className="weather-now" data-key="now">
          <span className="line hour">Nå</span>
          <span className="destination">
            <span className="row-icon" aria-hidden>
              {symbolIcon(symbol)}
            </span>
            {capital(symbolWord(symbol) ?? '')}
            <UvTag uv={data.now.uv} />
          </span>
          <span className="time">
            <span key={temp(temperature)} className="tick">
              {temp(temperature)}
            </span>
            {nc?.feelsLike !== null &&
              nc?.feelsLike !== undefined &&
              Math.round(nc.feelsLike) !== Math.round(temperature) && (
                <span className="aimed">føles {temp(nc.feelsLike)}</span>
              )}
          </span>
        </li>
        {hours.map((h) => (
          <li key={h.time.toISOString()} data-key={h.time.toISOString()}>
            <span className="line hour">{hour.format(h.time)}</span>
            <span className="destination">
              <span className="row-icon" aria-hidden>
                {symbolIcon(h.symbol)}
              </span>
              {capital(symbolWord(h.symbol) ?? '')}
              {h.precipitation > 0 && <span className="aimed rain"> {h.precipitation} mm</span>}
              <UvTag uv={h.uv} />
            </span>
            <span className="time">
              <span key={temp(h.temperature)} className="tick">
                {temp(h.temperature)}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {/* The same footer line as the boards: the radar, then the rest of the day. */}
      <p className="card-foot situations">
        {uv && <span className="uv-advice">{uv}</span>}
        {uv && (rain || summary) && ' '}
        {rain && <span className={rainSoon ? undefined : 'muted'}>{rain}.</span>}
        {rain && summary && ' '}
        {summary && <span className="muted">{summary}</span>}
      </p>
    </section>
  );
}

// A small arrow in the text colour that points where the wind blows to.
function WindIcon({ from }: { from: number | null }) {
  return (
    <svg
      className="walk-icon wind-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={from === null ? undefined : { transform: `rotate(${from + 180}deg)` }}
    >
      <path d="M12 3v18M12 3 7 8M12 3l5 5" />
    </svg>
  );
}
