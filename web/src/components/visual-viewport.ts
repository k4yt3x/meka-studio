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
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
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
function measurePadding() {
  const style = getComputedStyle(document.documentElement);
  const pixels = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
  return [
    10 + pixels('--safe-top') + pixels('--connection-banner-height'),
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
