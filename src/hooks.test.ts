import { act, renderHook } from '@testing-library/react';
import { useIdle, useSkeleton } from './hooks';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useSkeleton', () => {
  it('skips the skeleton when the data comes within the delay', () => {
    const { result, rerender } = renderHook(({ loading }) => useSkeleton(loading, { delay: 300 }), {
      initialProps: { loading: true },
    });
    expect(result.current).toBe('wait');
    act(() => vi.advanceTimersByTime(200));
    rerender({ loading: false });
    expect(result.current).toBe('done');
  });

  it('keeps a shown skeleton for the minimum time', () => {
    const { result, rerender } = renderHook(({ loading }) => useSkeleton(loading, { delay: 300 }), {
      initialProps: { loading: true },
    });
    act(() => vi.advanceTimersByTime(300));
    expect(result.current).toBe('show');
    act(() => vi.advanceTimersByTime(100));
    rerender({ loading: false });
    expect(result.current).toBe('show');
    act(() => vi.advanceTimersByTime(400));
    expect(result.current).toBe('done');
  });

  it('shows at once without a delay and gives up after maxMs', () => {
    const { result } = renderHook(() => useSkeleton(true, { maxMs: 5000 }));
    expect(result.current).toBe('show');
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current).toBe('done');
  });
});

describe('useIdle', () => {
  it('turns idle after the time with no activity, and back on any activity', () => {
    const { result } = renderHook(() => useIdle(120_000));
    act(() => vi.advanceTimersByTime(119_000));
    expect(result.current[0]).toBe(false);
    act(() => vi.advanceTimersByTime(2_000));
    expect(result.current[0]).toBe(true);
    act(() => {
      window.dispatchEvent(new Event('touchstart'));
    });
    expect(result.current[0]).toBe(false);
  });

  it('restarts the wait on activity', () => {
    const { result } = renderHook(() => useIdle(120_000));
    act(() => vi.advanceTimersByTime(100_000));
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    act(() => vi.advanceTimersByTime(100_000));
    expect(result.current[0]).toBe(false);
    act(() => vi.advanceTimersByTime(25_000));
    expect(result.current[0]).toBe(true);
  });

  it('ignores activity on the ignored element until wake()', () => {
    const cover = document.createElement('button');
    cover.className = 'night-cover';
    document.body.append(cover);
    const { result } = renderHook(() => useIdle(1_000, '.night-cover'));
    act(() => vi.advanceTimersByTime(2_000));
    act(() => {
      cover.dispatchEvent(new Event('touchstart', { bubbles: true }));
    });
    expect(result.current[0]).toBe(true);
    act(() => result.current[1]());
    expect(result.current[0]).toBe(false);
    cover.remove();
  });
});
