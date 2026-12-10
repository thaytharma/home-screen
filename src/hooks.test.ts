import { act, renderHook } from '@testing-library/react';
import { useSkeleton } from './hooks';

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
