import { rowsThatFit } from './hooks';

describe('rowsThatFit', () => {
  it('counts the first row without its border', () => {
    expect(rowsThatFit(204, 34, 35)).toBe(5);
    expect(rowsThatFit(209, 34, 35)).toBe(6);
    expect(rowsThatFit(30, 34, 35)).toBe(0);
    expect(rowsThatFit(100, 0, 35)).toBe(0);
  });
});
