import { render, screen } from '@testing-library/react';
import type { TripPage } from '../lib/trips';
import { splitLegs, TripDetails } from './TripDetails';

const page: TripPage = {
  title: 'Testland 2030',
  url: 'https://example.com/trips/2030/testland/',
  start: '2030-05-04',
  end: '2030-05-20',
  countries: ['Testland'],
  stops: [
    { name: 'Alfa', nights: 6 },
    { name: 'Beta', nights: 9 },
  ],
  legs: [
    { date: '2030-05-04', mode: 'flight', from: 'Oslo', to: 'Hub', number: 'AB1', departs: '10:00', arrives: '14:00' },
    { date: '2030-05-05', mode: 'flight', from: 'Hub', to: 'Alfa', departs: '08:00' },
    { date: '2030-05-20', mode: 'flight', from: 'Beta', to: 'Oslo', carrier: 'via Hub' },
  ],
};

describe('TripDetails', () => {
  it('splits the legs out and home at the stay', () => {
    const [out, home] = splitLegs(page.legs ?? [], page);
    expect(out.map((l) => l.to)).toEqual(['Hub', 'Alfa']);
    expect(home.map((l) => l.to)).toEqual(['Oslo']);
    expect(splitLegs([page.legs![2]], page)[1]).toHaveLength(1);
  });

  it('shows the countries, the route and the nights in travel order', () => {
    render(<TripDetails page={page} />);
    expect(screen.getByText('Testland · 15 netter · 2 stopp')).toBeTruthy();
    const rows = [...document.querySelectorAll('.trip-route .trip-row-title')].map((el) => el.textContent);
    expect(rows).toEqual(['Oslo – Hub', 'Hub – Alfa', 'Alfa', 'Beta', 'Beta – Oslo']);
    expect(screen.getByText('10:00–14:00')).toBeTruthy();
    expect(screen.getByText('6 netter')).toBeTruthy();
  });
});
