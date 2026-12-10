import type { Departure } from '../lib/entur';
import { pinAirport, splitSides } from '../lib/departures';

const dep = (id: string, line: string): Departure => ({
  id,
  line,
  destination: 'X',
  quayId: 'q',
  platform: null,
  mode: 'bus',
  colour: null,
  textColour: null,
  aimed: new Date(0),
  expected: new Date(0),
  realtime: true,
  cancelled: false,
});

it('puts the next two Flybussen departures first and keeps the rest in order', () => {
  const list = [dep('1', '21'), dep('2', 'FB5'), dep('3', '26'), dep('4', 'FB5'), dep('5', 'FB5'), dep('6', '21')];
  expect(pinAirport(list).map((d) => d.id)).toEqual(['2', '4', '1', '3', '5', '6']);
});

describe('splitSides', () => {
  const side = (id: string, quayId: string, destination: string): Departure => ({
    ...dep(id, '21'),
    quayId,
    destination,
  });

  it('makes one board per side of the street', () => {
    const sides = splitSides([side('1', 'A', 'Tjuvholmen'), side('2', 'B', 'Helsfyr'), side('3', 'A', 'Tjuvholmen')]);
    expect(sides.map((s) => s.title)).toEqual(['Mot Tjuvholmen', 'Mot Helsfyr']);
    expect(sides.map((s) => s.departures.map((d) => d.id))).toEqual([['1', '3'], ['2']]);
  });

  it('splits by destination when the stop has one side', () => {
    const sides = splitSides([side('1', 'A', 'Tåsen'), side('2', 'A', 'Kjelsås'), side('3', 'A', 'Ekeberg')]);
    expect(sides.map((s) => s.title)).toEqual(['Mot Tåsen', 'Mot Kjelsås, Ekeberg']);
  });
});
