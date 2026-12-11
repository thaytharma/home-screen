import { describe, expect, it } from 'vitest';
import { keepSame } from './keepSame';

describe('keepSame', () => {
  it('gives the old value back when nothing changed, Dates by time', () => {
    const old = { a: [1, { b: 'x' }], at: new Date(5) };
    expect(keepSame(old, { a: [1, { b: 'x' }], at: new Date(5) })).toBe(old);
  });

  it('keeps the unchanged parts of a changed value', () => {
    const old = { updated: '1', events: [{ id: 'a' }, { id: 'b' }], past: { v: '1' } };
    const next = keepSame(old, { updated: '2', events: [{ id: 'a' }, { id: 'b' }], past: { v: '1' } });
    expect(next).not.toBe(old);
    expect(next.updated).toBe('2');
    expect(next.events).toBe(old.events);
    expect(next.past).toBe(old.past);
  });

  it('keeps unchanged items when one item changes or the list grows', () => {
    const old = [{ id: 'a' }, { id: 'b', t: 1 }];
    const next = keepSame(old, [{ id: 'a' }, { id: 'b', t: 2 }, { id: 'c' }]);
    expect(next[0]).toBe(old[0]);
    expect(next[1]).toEqual({ id: 'b', t: 2 });
    expect(next).toHaveLength(3);
  });

  it('sees a removed or added key as a change', () => {
    const old: Record<string, number> = { a: 1, b: 2 };
    expect(keepSame(old, { a: 1 })).toEqual({ a: 1 });
    expect(keepSame({ a: 1 }, { a: 1, b: undefined })).toEqual({ a: 1, b: undefined });
    expect(keepSame({ a: 1 }, { a: 1, b: undefined })).not.toBe(undefined);
  });
});
