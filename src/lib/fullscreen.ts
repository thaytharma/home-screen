// Full screen on tablets. Browsers only allow full screen from a tap, so the
// first tap goes full screen, and so does the next tap after you leave it.
// Added to the home screen, the page is already full screen (manifest), so
// nothing happens there. Phones and desktops are left alone.

type FullscreenDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
};
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | undefined };

type Screen = { width: number; height: number; touch: boolean; standalone: boolean };

/** A touch screen whose short side is at least 600 px (iPad, Android tablets). */
export function wantsFullscreen({ width, height, touch, standalone }: Screen): boolean {
  return touch && !standalone && Math.min(width, height) >= 600;
}

function currentScreen(): Screen {
  const nav = navigator as Navigator & { standalone?: boolean };
  const standalone =
    nav.standalone === true ||
    (typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches));
  // iPadOS 13+ says it is a Mac, so check for touch points too.
  const touch = 'ontouchend' in document || navigator.maxTouchPoints > 1;
  return { width: window.screen.width, height: window.screen.height, touch, standalone };
}

function isFullscreen(): boolean {
  const doc = document as FullscreenDoc;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

function enter(): void {
  const el = document.documentElement as FullscreenEl;
  try {
    // iOS 12 only has the webkit name, and it returns nothing instead of a promise.
    const result = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen?.();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  } catch {
    // Not allowed here (for example an iPhone): stay as we are.
  }
}

/** Call once at start. Listens for taps and goes full screen when it is not. */
export function keepFullscreen(): void {
  if (!wantsFullscreen(currentScreen())) return;
  const onTap = () => {
    if (!isFullscreen()) enter();
  };
  // touchend and click both count as a user tap for the browser.
  document.addEventListener('touchend', onTap, true);
  document.addEventListener('click', onTap, true);
}
