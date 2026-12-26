import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Copy, Minus, Square, X } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Brand } from './layout';

/** The buttons' glyphs are drawn as Windows draws its own: thin, and ten pixels across. */
const GLYPH = { strokeWidth: 1.25, absoluteStrokeWidth: true, 'aria-hidden': true } as const;

/**
 * Where in the title bar, after the name, the page puts what is its own, while the bar is there,
 * and who is told when it comes or goes.
 */
let afterName: HTMLElement | null = null;
const watching = new Set<() => void>();
function setAfterName(element: HTMLElement | null) {
  afterName = element;
  watching.forEach((told) => told());
}
function watchAfterName(told: () => void) {
  watching.add(told);
  return () => watching.delete(told);
}

/**
 * Keeps a press on the title bar `frame` from the page: to the page's dialogs and menus it would
 * be a press outside them, which closes them, where a press on the system's title bar never
 * reaches the page.
 */
function ownPresses(frame: HTMLElement | null) {
  if (!frame) return;
  const own = (event: Event) => event.stopPropagation();
  frame.addEventListener('pointerdown', own);
  return () => frame.removeEventListener('pointerdown', own);
}

/**
 * The window's title bar where the page draws it: a row across the window's top that drags it,
 * with Meka Studio's logo and name at its left, then what the page puts after them, and the
 * window's minimize, maximize and close buttons at its right.
 */
export function WindowFrame() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    const current = getCurrentWindow();
    const check = () => {
      current.isMaximized().then(setMaximized, () => {});
    };
    check();
    addEventListener('resize', check);
    return () => removeEventListener('resize', check);
  }, []);
  return (
    <div className="window-frame" data-tauri-drag-region="deep" ref={ownPresses}>
      <Brand />
      <span ref={setAfterName} className="window-frame-after-name" />
      <div className="window-buttons">
        <button
          type="button"
          aria-label="Minimize"
          title="Minimize"
          onClick={() => void getCurrentWindow().minimize()}
        >
          <Minus {...GLYPH} size={15} />
        </button>
        <button
          type="button"
          aria-label={maximized ? 'Restore' : 'Maximize'}
          title={maximized ? 'Restore' : 'Maximize'}
          onClick={() => void getCurrentWindow().toggleMaximize()}
        >
          {maximized ? (
            <Copy {...GLYPH} size={12} className="window-restore" />
          ) : (
            <Square {...GLYPH} size={12} />
          )}
        </button>
        <button
          type="button"
          className="window-close"
          aria-label="Close"
          title="Close"
          onClick={() => void getCurrentWindow().close()}
        >
          <X {...GLYPH} size={18} />
        </button>
      </div>
    </div>
  );
}

/**
 * Puts `children` in the window's title bar, after the name, where the page draws one; nothing
 * elsewhere.
 */
export function InWindowFrame({ children }: { children: ReactNode }) {
  const place = useSyncExternalStore(watchAfterName, () => afterName);
  return place && createPortal(children, place);
}
