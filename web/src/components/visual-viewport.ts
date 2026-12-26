import { useEffect, useMemo, useSyncExternalStore } from 'react';

/**
 * The padding last measured, until something that may change it happens: reading it is asked of
 * every render of what uses it, and measuring makes the browser work out the page's styles first.
 */
let padding: string | undefined;
function subscribePadding(listener: () => void) {
  const changed = () => {
    padding = undefined;
    listener();
  };
  // What changed while nothing listened is measured again.
  padding = undefined;
  const viewport = window.visualViewport;
  window.addEventListener('resize', changed);
  viewport?.addEventListener('resize', changed);
  const observer = new MutationObserver(changed);
  // The root's style carries some of the insets, and its other attributes choose the styles that
  // set the rest.
  observer.observe(document.documentElement, { attributes: true });
  return () => {
    window.removeEventListener('resize', changed);
    viewport?.removeEventListener('resize', changed);
    observer.disconnect();
  };
}
function paddingSnapshot() {
  padding ??= measurePadding();
  return padding;
}
/**
 * What is over the page's top, each a length the root carries: the styles' `--app-inset-top` adds
 * them up to start the page under them, and a menu stays clear of the same.
 */
export const TOP_INSETS = ['--safe-top', '--frame-height', '--connection-banner-height'] as const;
function measurePadding() {
  const style = getComputedStyle(document.documentElement);
  const pixels = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return [
    10 + TOP_INSETS.reduce((sum, name) => sum + pixels(name), 0),
    10 + pixels('--safe-right'),
    10 + pixels('--safe-bottom'),
    10 + pixels('--safe-left'),
  ].join(',');
}

/** Match portaled menus to the safe bounds used by the app frame and dialogs. */
export function useOverlayPadding() {
  const snapshot = useSyncExternalStore(subscribePadding, paddingSnapshot, () => '10,10,10,10');
  return useMemo(() => {
    const [top = 10, right = 10, bottom = 10, left = 10] = snapshot.split(',').map(Number);
    return { top, right, bottom, left };
  }, [snapshot]);
}

/**
 * Fit the app to the area above a mobile keyboard, where Safari slides it down the page too,
 * without changing pinch zoom.
 */
export function useVisualViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = document.documentElement.style;
    let frame = 0;
    const measure = () => {
      if (viewport.scale !== 1 || viewport.height <= 0) return;
      style.setProperty('--viewport-height', `${viewport.height}px`);
      style.setProperty('--viewport-top', `${viewport.offsetTop}px`);
    };
    const changed = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    viewport.addEventListener('resize', changed);
    viewport.addEventListener('scroll', changed);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', changed);
      viewport.removeEventListener('scroll', changed);
      style.removeProperty('--viewport-height');
      style.removeProperty('--viewport-top');
    };
  }, []);
}
