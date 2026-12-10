import { fireEvent, render, screen } from '@testing-library/react';
import { App, isNight } from './App';
import type { HomeConfig } from './config';
import { encrypt } from './lib/vault';

const config: HomeConfig = {
  home: { name: 'Test', lat: 59.9, lon: 10.7 },
  boards: [{ title: 'Test stop', stopPlaceId: 'NSR:StopPlace:1', departures: 3 }],
};

beforeEach(() => {
  localStorage.clear();
  // No network in tests: the boards and the weather stay empty.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  );
});

describe('App', () => {
  it('asks for the password, then shows the boards and keeps the login', async () => {
    const file = await encrypt(config, ['secret'], { iterations: 1000 });
    const loadVault = () => Promise.resolve(file);
    const { unmount } = render(<App loadVault={loadVault} />);

    fireEvent.change(screen.getByLabelText('Passord'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Logg inn' }));
    expect(await screen.findByText('Feil passord')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Passord'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Logg inn' }));
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
    unmount();

    // A reload opens the boards with the saved key, without the password.
    render(<App loadVault={loadVault} />);
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
  });
});

it('dims the screen from 23 to 6 Oslo time', () => {
  expect(isNight(new Date('2026-12-10T22:30:00Z'))).toBe(true);
  expect(isNight(new Date('2026-12-10T05:30:00Z'))).toBe(false);
  expect(isNight(new Date('2026-12-10T04:30:00Z'))).toBe(true);
});
