import { useEffect } from 'react';
import { useDesktopState } from '../connections/context';

/**
 * How the desktop app draws this window's title bar where the page has a part in it, which the app
 * sets before the page's scripts run: `app`, the page draws it, a row of its own across the
 * window's top with the window's buttons; `system`, the system does, as the app's settings choose
 * over the page's; `overlay`, the system's buttons sit over the page, whose top rows drag the
 * window (macOS). Unset in a browser, and where the system draws the bar with nothing to choose.
 */
const AT_START = (globalThis as { __MEKA_STUDIO_TITLE_BAR__?: string }).__MEKA_STUDIO_TITLE_BAR__;

/** Whether the app's settings choose who draws the title bar of a window it gave `titleBar`. */
function chosen(titleBar: string | undefined) {
  return titleBar === 'app' || titleBar === 'system';
}

/** Whether the desktop app's settings choose who draws this window's title bar. */
export const TITLE_BAR_CHOSEN = chosen(AT_START);

/**
 * The title bar of a window the app gave `atStart`, now that its settings have the system draw
 * the title bar, or not, as `system` says; before they are read, and where they do not choose, it
 * is as it was given.
 */
export function titleBarNow(atStart: string | undefined, system: boolean | undefined) {
  if (system === undefined || !chosen(atStart)) return atStart;
  return system ? 'system' : 'app';
}

/**
 * Marks a row at the page's top as dragging the window (Tauri's `data-tauri-drag-region`), where
 * the page's top rows are the window's title bar; elsewhere the rows are the page's alone. `deep`
 * has what is in the row drag too, but for what is pressed.
 */
export function dragRegion(deep = false) {
  return AT_START === 'overlay' ? { 'data-tauri-drag-region': deep ? 'deep' : '' } : {};
}

/** Has the styles draw the title bar as `titleBar`, which they read from the page's root. */
function draw(titleBar: string | undefined) {
  if (titleBar) document.documentElement.dataset.titleBar = titleBar;
}
draw(AT_START);

/** Follows the desktop app's settings where they choose who draws this window's title bar. */
export function useChosenTitleBar() {
  const system = useDesktopState().data?.settings.system_title_bar;
  useEffect(() => draw(titleBarNow(AT_START, system)), [system]);
}
