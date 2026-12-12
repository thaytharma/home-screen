import type { CalendarEvent } from './calendar';
import { canEdit, livePending, osloDayTime, osloIso, type Pending, tagTitle, withPending } from './calendarEdit';

const ev = (id: string, start: string, title = 'T: X'): CalendarEvent => ({
  id,
  title,
  start,
  end: start,
  allDay: false,
});

describe('calendar edits', () => {
  it('tags the title with who it is for', () => {
    expect(tagTitle('both', ' Middag ')).toBe('T&G: Middag');
    expect(tagTitle('thay', 'Kino')).toBe('T: Kino');
    expect(tagTitle('gabbie', 'Yoga')).toBe('G: Yoga');
  });

  it('does not edit football feeds or trips', () => {
    expect(canEdit(ev('a', '2026-12-12T10:00:00Z', 'T&G: Middag'))).toBe(true);
    expect(canEdit(ev('a', '2026-12-12T10:00:00Z', 'MU: Palace vs Man Utd'))).toBe(false);
    expect(canEdit(ev('a', '2026-12-12T10:00:00Z', 'NOR: Norge vs Italia'))).toBe(false);
    expect(canEdit({ ...ev('a', '2026-12-12', 'T&G: Malaga'), trip: true })).toBe(false);
  });

  it('puts local changes on top of the feed', () => {
    const feed = [ev('a', '2026-12-12T10:00:00Z'), ev('b', '2026-12-12T12:00:00Z'), ev('c', '2026-12-13T09:00:00Z')];
    const pending: Pending[] = [
      { kind: 'delete', at: 1, id: 'b' },
      { kind: 'put', at: 1, event: ev('a', '2026-12-14T10:00:00Z', 'T: Flyttet') },
      { kind: 'put', at: 1, event: ev('new', '2026-12-12T08:00:00Z', 'T: Ny') },
    ];
    expect(withPending(feed, pending).map((e) => e.id)).toEqual(['new', 'c', 'a']);
    expect(withPending(feed, [])).toBe(feed);
    expect(withPending(feed, pending, false).map((e) => e.id)).toEqual(['c']);
    expect(withPending([feed[2]], pending, false)).toEqual([feed[2]]);
  });

  it('drops a change when the feed has it, or after 20 minutes', () => {
    const at = Date.parse('2026-12-12T10:00:00Z');
    const list: Pending[] = [{ kind: 'delete', at, id: 'x' }];
    expect(livePending(list, '2026-12-12T09:58:00Z', at + 60_000)).toHaveLength(1);
    // A feed made right after the change may still be from before it.
    expect(livePending(list, '2026-12-12T10:00:10Z', at + 60_000)).toHaveLength(1);
    expect(livePending(list, '2026-12-12T10:01:00Z', at + 120_000)).toHaveLength(0);
    expect(livePending(list, undefined, at + 21 * 60_000)).toHaveLength(0);
  });

  it('turns Oslo wall time into ISO, in winter and summer', () => {
    expect(osloIso('2026-12-12', '16:00')).toBe('2026-12-12T15:00:00.000Z');
    expect(osloIso('2026-07-01', '10:30')).toBe('2026-07-01T08:30:00.000Z');
    expect(osloDayTime('2026-12-12T23:30:00.000Z')).toEqual({ day: '2026-12-13', time: '00:30' });
    expect(osloDayTime(osloIso('2026-03-29', '12:00'))).toEqual({ day: '2026-03-29', time: '12:00' });
  });
});
