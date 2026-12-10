import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import type { Polled } from '../hooks';
import type { Forecast, Nowcast } from '../lib/weather';
import { WEATHER_AUTO_CLOSE_MS } from '../lib/weather';
import { WeatherFull, WeatherPanel } from './Weather';

const t = (iso: string) => new Date(iso);
const weather: Polled<Forecast> = {
  error: null,
  updated: new Date(),
  data: {
    now: {
      time: t('2026-12-10T13:00:00Z'),
      temperature: -1.2,
      wind: 2,
      windFrom: 180,
      symbol: 'clearsky_day',
      precipitation: 0,
      uv: 0,
    },
    hours: [
      {
        time: t('2026-12-10T14:00:00Z'),
        temperature: -2,
        wind: 2,
        windFrom: 180,
        symbol: 'cloudy',
        precipitation: 0.3,
        uv: 0,
      },
    ],
    days: [{ date: '2026-12-11', min: -5, max: 1, symbol: 'snow', precipitation: 2, uvMax: 0 }],
  },
};

const nowcast: Polled<Nowcast> = {
  error: null,
  updated: new Date(),
  data: {
    temperature: -2,
    feelsLike: -4,
    wind: 1,
    windFrom: 180,
    symbol: 'clearsky_day',
    rates: [0, 5, 10, 15].map((m) => ({ time: new Date(Date.parse('2026-12-10T13:00:00Z') + m * 60_000), rate: 0 })),
  },
};
const now = t('2026-12-10T13:00:00Z');

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <WeatherPanel weather={weather} nowcast={nowcast} now={now} place="Testgata" onOpen={() => setOpen(true)} />
      {open && <WeatherFull weather={weather} now={now} place="Testgata" onClose={() => setOpen(false)} />}
    </>
  );
}

describe('weather', () => {
  it('shows the weather card like Yr, opens the full view on tap and closes it', () => {
    render(<Harness />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Testgata' })).toBeInTheDocument();
    expect(screen.getByText('føles -4°')).toBeInTheDocument();
    expect(screen.getByText('Klarvær')).toBeInTheDocument();
    expect(screen.getByText('Opphold de neste minuttene.')).toBeInTheDocument();
    expect(screen.getByText('Klarvær nå og skyet i ettermiddag.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vis hele værvarselet' }));
    expect(screen.getByRole('dialog', { name: 'Været på Testgata' })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByRole('heading', { level: 1, name: 'Testgata' })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByText('0.3 mm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lukk' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes the full view by itself after a minute', () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Vis hele værvarselet' }));
    act(() => {
      vi.advanceTimersByTime(WEATHER_AUTO_CLOSE_MS);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
