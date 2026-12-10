import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { Polled } from '../hooks';
import type { Forecast } from '../lib/weather';
import { AUTO_CLOSE_MS, WeatherButton, WeatherFull } from './Weather';

const t = (iso: string) => new Date(iso);
const weather: Polled<Forecast> = {
  error: null,
  updated: new Date(),
  data: {
    now: { time: t('2026-12-10T13:00:00Z'), temperature: -1.2, wind: 2, symbol: 'clearsky_day', precipitation: 0 },
    hours: [{ time: t('2026-12-10T14:00:00Z'), temperature: -2, wind: 2, symbol: 'cloudy', precipitation: 0.3 }],
    days: [{ date: '2026-12-11', min: -5, max: 1, symbol: 'snow', precipitation: 2 }],
  },
};

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <WeatherButton weather={weather} onOpen={() => setOpen(true)} />
      {open && <WeatherFull weather={weather} onClose={() => setOpen(false)} />}
    </>
  );
}

describe('weather', () => {
  it('shows one small item, opens the full view on tap and closes it', () => {
    render(<Harness />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vis været' }));
    expect(screen.getByRole('dialog', { name: 'Været' })).toBeInTheDocument();
    expect(screen.getByText('0.3 mm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lukk' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes the full view by itself after a minute', () => {
    vi.useFakeTimers();
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Vis været' }));
    act(() => {
      vi.advanceTimersByTime(AUTO_CLOSE_MS);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});
