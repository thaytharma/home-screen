import type { Departure } from '../lib/entur';
import { pinAirport } from './Board';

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
