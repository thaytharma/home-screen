import { keepFullscreen, wantsFullscreen } from './fullscreen';

describe('wantsFullscreen', () => {
  it('is on for tablets in the browser', () => {
    expect(wantsFullscreen({ width: 768, height: 1024, touch: true, standalone: false })).toBe(true);
    expect(wantsFullscreen({ width: 1280, height: 800, touch: true, standalone: false })).toBe(true);
  });

  it('is off for phones, desktops and home screen apps', () => {
    expect(wantsFullscreen({ width: 390, height: 844, touch: true, standalone: false })).toBe(false);
    expect(wantsFullscreen({ width: 1440, height: 900, touch: false, standalone: false })).toBe(false);
    expect(wantsFullscreen({ width: 768, height: 1024, touch: true, standalone: true })).toBe(false);
  });
});

describe('keepFullscreen', () => {
  it('goes full screen on a tap on a tablet, and again after leaving', () => {
    vi.stubGlobal('screen', { width: 768, height: 1024 });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    let current: Element | null = null;
    Object.defineProperty(document, 'fullscreenElement', { get: () => current, configurable: true });
    const request = vi.fn(() => {
      current = document.documentElement;
      return Promise.resolve();
    });
    document.documentElement.requestFullscreen = request;

    keepFullscreen();
    document.body.click();
    expect(request).toHaveBeenCalledTimes(1);
    document.body.click();
    expect(request).toHaveBeenCalledTimes(1);
    current = null;
    document.body.click();
    expect(request).toHaveBeenCalledTimes(2);
  });
});
