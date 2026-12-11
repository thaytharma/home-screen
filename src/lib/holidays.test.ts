import { easter, holidayOn, holidaysOf } from './holidays';

describe('holidays', () => {
  it('finds Easter Sunday', () => {
    expect(easter(2024)).toBe('2024-03-31');
    expect(easter(2025)).toBe('2025-04-20');
    expect(easter(2026)).toBe('2026-04-05');
    expect(easter(2027)).toBe('2027-03-28');
    expect(easter(2038)).toBe('2038-04-25');
  });

  it('gives the red days around Easter and the fixed ones', () => {
    expect(holidayOn('2026-04-02')).toEqual({ name: 'Skjærtorsdag', red: true, icon: 'calendar-star' });
    expect(holidayOn('2026-05-14')?.name).toBe('Kristi himmelfartsdag');
    expect(holidayOn('2026-05-25')?.name).toBe('Andre pinsedag');
    expect(holidayOn('2026-05-17')?.name).toBe('Grunnlovsdag');
    expect(holidayOn('2026-12-24')).toEqual({ name: 'Julaften', red: false, icon: 'tree-pine' });
    expect(holidayOn('2026-12-11')).toBeNull();
    expect([...holidaysOf(2026).values()].filter((h) => h.red)).toHaveLength(13);
  });
  it('joins two holidays on the same date', () => {
    expect(holidayOn('2027-05-17')).toEqual({
      name: 'Grunnlovsdag · Andre pinsedag',
      red: true,
      icon: 'calendar-star',
    });
  });
});
