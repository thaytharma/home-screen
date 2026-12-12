import { CloseButton } from './CloseButton';
import { type CSSProperties, memo, type ReactNode, useRef } from 'react';
import { Icon } from './Icon';
import { type Polled, SKELETON_DELAY_MS, useAutoClose, useFlip, useSkeleton } from '../hooks';
import { SkeletonCard, SkeletonRows } from './Skeleton';
import {
  barSpan,
  daySummary,
  type Forecast,
  type Nowcast,
  precipitationText,
  temp,
  WEATHER_AUTO_CLOSE_MS,
  needsSunCream,
  symbolIcon,
  symbolWord,
  tempColour,
  uvClass,
  uvText,
  windFromText,
  WINDY_MS,
} from '../lib/weather';

const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', timeZone: 'Europe/Oslo' });
const osloDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' });

const capital = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** A small "UV 6" after the weather word, in the colour of the level. Only when sun cream is needed. */
function UvTag({ uv }: { uv: number | null }) {
  if (uv === null || !needsSunCream(uv)) return null;
  return <span className={`aimed uv ${uvClass(uv)}`}> UV {Math.round(uv)}</span>;
}

/** Norwegian decimal comma: 2,7 mm. */
const mm = (v: number) => `${String(v).replace('.', ',')} mm`;

type FullProps = {
  weather: Polled<Forecast>;
  now: Date;
  /** The place the weather is for, as the title (the same as the weather card). */
  place: string;
  onClose: () => void;
};

const shortDay = new Intl.DateTimeFormat('nb-NO', { weekday: 'short', timeZone: 'Europe/Oslo' });
const dayBadge = (date: string) => capital(shortDay.format(new Date(`${date}T12:00:00`)).replace('.', ''));

/** The rain amount in its own column, so the amounts line up. Empty when dry. */
function RainCell({ mm: amount }: { mm: number }) {
  return <span className="wf-rain">{amount > 0 ? mm(amount) : ''}</span>;
}

/** The wind in its own column, only when you notice it. */
function WindCell({ point }: { point: { wind: number; windFrom: number | null } }) {
  if (point.wind < WINDY_MS) return <span className="wf-wind" />;
  return (
    <span className="wf-wind" title={`Vind ${windFromText(point.windFrom)}`}>
      <WindIcon from={point.windFrom} />
      {Math.round(point.wind)} m/s
    </span>
  );
}

/** The day's low to high on one scale for the week, so warmer and colder days show at a glance. */
function TempBar({ min, max, lo, hi, now }: { min: number; max: number; lo: number; hi: number; now?: number }) {
  const { left, width } = barSpan(min, max, lo, hi);
  const dot = now === undefined ? null : ((Math.min(hi, Math.max(lo, now)) - lo) / (hi - lo || 1)) * 100;
  return (
    <span className="temp-bar" aria-hidden="true">
      <span
        className="temp-bar-fill"
        style={{
          left: `${left}%`,
          width: `${width}%`,
          background: `linear-gradient(90deg, ${tempColour(min)}, ${tempColour(max)})`,
        }}
      />
      {dot !== null && <span className="temp-bar-now" style={{ left: `${dot}%` }} />}
    </span>
  );
}

/** A board header: the title on the left; the note (today's or the week's range) and extra info on the right. */
function BoardHead({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <header className="card-head">
      <h2>{title}</h2>
      {(note || children) && (
        <span className="head-right">
          {note && <span className="walk head-note">{note}</span>}
          {children}
        </span>
      )}
    </header>
  );
}

// The full forecast, built like the stop view: two boards side by side, with
// the same rows as the weather card. Hours on the left, days on the right.
export function WeatherFull({ weather, now, place, onClose }: FullProps) {
  const { data, error } = weather;

  useAutoClose(onClose, WEATHER_AUTO_CLOSE_MS);

  const todayKey = osloDay.format(now);
  const today = data?.days.find((d) => d.date === todayKey);
  // Only hours still to come, like the weather card, so the list moves on each hour.
  const hours = data ? data.hours.filter((h) => h.time > now).slice(0, 24) : [];
  // Rain and wind get a column only when some row has them, so a dry, calm list keeps its width.
  const hourRain = hours.some((h) => h.precipitation > 0) || (data?.now.precipitation ?? 0) > 0;
  const hourWind = hours.some((h) => h.wind >= WINDY_MS) || (data?.now.wind ?? 0) >= WINDY_MS;
  const hourCols = `3.4em minmax(0, 1fr)${hourRain ? ' 3.4em' : ''}${hourWind ? ' 4.2em' : ''} 2.6em`;
  const days = data?.days ?? [];
  // The rain goes after the weather word (it belongs to the weather), not next to the low number.
  const rainEm = 3.4;
  const dayRain = days.some((d) => d.precipitation > 0);
  // The word column fits the longest word and its rain (icon + about 0.56em a letter); the bar takes the rest.
  const longest = Math.max(
    0,
    ...days.map((d) => (symbolWord(d.symbol) ?? '').length * 0.56 + (d.precipitation > 0 ? rainEm : 0)),
  );
  const dayCols = `3.4em minmax(0, ${(1.7 + longest).toFixed(1)}em) 2.2em minmax(3em, 1fr) 2.2em`;
  // Narrow cards (iPad in portrait, phones): only the icon, so the bar keeps its room.
  const dayColsNarrow = `3.4em ${dayRain ? 1.7 + rainEm : 1.7}em 2.2em minmax(3em, 1fr) 2.2em`;
  const lo = Math.min(...days.map((d) => d.min));
  const hi = Math.max(...days.map((d) => d.max));
  const words = data ? [data.now, ...hours].map((p) => capital(symbolWord(p.symbol) ?? '')) : [];
  const phase = useSkeleton(!data, { delay: SKELETON_DELAY_MS });
  // The same slide and fade as the boards when the hour or the forecast changes.
  const hoursList = useRef<HTMLOListElement>(null);
  const daysList = useRef<HTMLOListElement>(null);
  useFlip(hoursList);
  useFlip(daysList);

  return (
    <section className="overlay stop-full page" aria-label={`Været på ${place}`}>
      <header className="overlay-head">
        {/* The title also goes back to the main screen. */}
        <h1>
          <button type="button" className="title-button" onClick={onClose}>
            {place}
          </button>
        </h1>
        <CloseButton onClick={onClose} />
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
            <section className="card board weather-panel weather-full" aria-label="Neste timer">
              <BoardHead title="Neste timer" note={today ? `I dag ${temp(today.max)} / ${temp(today.min)}` : undefined}>
                {error ? (
                  <span className="stale">Ikke oppdatert</span>
                ) : (
                  <span className="walk" title="Vind">
                    <WindIcon from={data.now.windFrom} /> {Math.round(data.now.wind)} m/s{' '}
                    {windFromText(data.now.windFrom)}
                  </span>
                )}
              </BoardHead>
              <ol className="departures" ref={hoursList} style={{ '--wf-cols': hourCols } as CSSProperties}>
                <li className="weather-now" data-key="now">
                  <span className="line hour">Nå</span>
                  <span className="destination">
                    <SymbolIcon symbol={data.now.symbol} />
                    {words[0]}
                    <UvTag uv={data.now.uv} />
                  </span>
                  {hourRain && <RainCell mm={data.now.precipitation} />}
                  {hourWind && <WindCell point={data.now} />}
                  <span className="time">
                    <span key={temp(data.now.temperature)} className="tick">
                      {temp(data.now.temperature)}
                    </span>
                  </span>
                </li>
                {hours.map((h, i) => (
                  <li key={h.time.toISOString()} data-key={h.time.toISOString()}>
                    <span className="line hour">{hour.format(h.time)}</span>
                    <span className="destination">
                      <SymbolIcon symbol={h.symbol} />
                      {words[i + 1]}
                      <UvTag uv={h.uv} />
                    </span>
                    {hourRain && <RainCell mm={h.precipitation} />}
                    {hourWind && <WindCell point={h} />}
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
            <section className="card board weather-panel weather-full" aria-label="Neste dager">
              {/* The same note as the hours: here the week's warmest and coldest, the two ends of the bars. */}
              <BoardHead title="Neste dager" note={days.length ? `Uka ${temp(hi)} / ${temp(lo)}` : undefined} />
              <ol
                className="departures"
                ref={daysList}
                style={{ '--wf-cols': dayCols, '--wf-cols-narrow': dayColsNarrow } as CSSProperties}
              >
                {data.days.map((d) => (
                  <li key={d.date} data-key={d.date} className={d.date === todayKey ? 'weather-now' : undefined}>
                    <span className="line hour">{d.date === todayKey ? 'I dag' : dayBadge(d.date)}</span>
                    <span className="destination">
                      <SymbolIcon symbol={d.symbol} />
                      <span className="day-word">{capital(symbolWord(d.symbol) ?? '')}</span>
                      {d.precipitation > 0 && <span className="aimed rain"> {mm(d.precipitation)}</span>}
                      <UvTag uv={d.uvMax} />
                    </span>
                    {/* Low, bar, high: the bar sits between its own two numbers, like iOS Weather. */}
                    <span className="time day-low">
                      <span key={temp(d.min)} className="tick">
                        {temp(d.min)}
                      </span>
                    </span>
                    <TempBar
                      min={d.min}
                      max={d.max}
                      lo={lo}
                      hi={hi}
                      now={d.date === todayKey ? data.now.temperature : undefined}
                    />
                    <span className="time">
                      <span key={temp(d.max)} className="tick">
                        {temp(d.max)}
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
    </section>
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
// Memoised like the boards: a view opening over it does not render it again.
export const WeatherPanel = memo(function WeatherPanel({
  weather,
  nowcast,
  now,
  place,
  onOpen,
  skeleton = false,
}: PanelProps) {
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
            <SymbolIcon symbol={symbol} />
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
              <SymbolIcon symbol={h.symbol} />
              {capital(symbolWord(h.symbol) ?? '')}
              {h.precipitation > 0 && <span className="aimed rain"> {mm(h.precipitation)}</span>}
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
});

// The weather as a line icon, in a fixed-width slot so the words line up.
function SymbolIcon({ symbol }: { symbol: string | null }) {
  const name = symbolIcon(symbol);
  return <span className="row-icon">{name && <Icon name={name} />}</span>;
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
