import { fireEvent, render, screen } from '@testing-library/react';
import { App } from './App';
import { isNight } from './lib/night';
import type { HomeConfig } from './config';
import { encrypt, unlock } from './lib/vault';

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

  it('links to the shared login and opens with its key', async () => {
    const file = await encrypt(config, ['secret'], { iterations: 1000 });
    const loadVault = () => Promise.resolve(file);
    const first = render(<App loadVault={loadVault} />);
    expect(screen.getByRole('link', { name: 'Logg inn med e-post' })).toHaveAttribute(
      'href',
      `/login/?next=${encodeURIComponent(import.meta.env.BASE_URL)}`,
    );
    first.unmount();

    const { key } = await unlock(file, 'secret');
    localStorage.setItem('thay:keys', JSON.stringify({ email: 'a@b.no', trips: 'other', home: key }));
    render(<App loadVault={loadVault} />);
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
  });

  it('falls back to the password key when the shared key is wrong', async () => {
    const file = await encrypt(config, ['secret'], { iterations: 1000 });
    const { key } = await unlock(file, 'secret');
    localStorage.setItem('thay:keys', JSON.stringify({ home: btoa('x'.repeat(32)) }));
    localStorage.setItem('home-screen:key', key);
    render(<App loadVault={() => Promise.resolve(file)} />);
    expect(await screen.findByText('Test stop')).toBeInTheDocument();
    expect(localStorage.getItem('thay:keys')).toBeNull();
  });
});

it('is night from 22 to 08 Oslo time', () => {
  expect(isNight(new Date('2026-12-10T20:59:00Z'))).toBe(false); // 21:59
  expect(isNight(new Date('2026-12-10T21:00:00Z'))).toBe(true); // 22:00
  expect(isNight(new Date('2026-12-10T06:59:00Z'))).toBe(true); // 07:59
  expect(isNight(new Date('2026-12-10T07:00:00Z'))).toBe(false); // 08:00
  expect(isNight(new Date('2026-07-10T20:30:00Z'))).toBe(true); // 22:30 summer time
});
