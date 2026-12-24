import { useEffect, useEffectEvent } from 'react';
import { useDesktopApp } from '../connections/context';
import {
  appleKeyboard,
  leftToBrowser,
  matchesShortcut,
  shortcutAllowed,
  yieldsToTyping,
  type Shortcut,
} from './shortcut-keys';

export function useShortcut(action: Shortcut, run: () => void, enabled = true) {
  const desktop = useDesktopApp();
  const handle = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      !matchesShortcut(action, event, { apple: appleKeyboard(), desktop })
    )
      return;
    // Do not reject getModifierState('AltGraph'): Firefox also sets it for ordinary
    // Ctrl+Alt on Windows and Option on macOS. Match the produced key and modifiers instead.
    const target = event.target;
    const editing =
      target instanceof Element &&
      Boolean(
        target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="spinbutton"]',
        ),
      );
    if (editing && yieldsToTyping(action)) return;
    const overlay = Boolean(
      document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"]',
      ),
    );
    const allowed = shortcutAllowed(action, {
      enabled,
      composing: false,
      repeated: event.repeat,
      overlay,
      editing,
      // Settings holds the shortcuts, which their keys hide again; another section is left alone,
      // with what may be typed in it.
      helpOpen: Boolean(
        document.querySelector(
          '.settings-dialog[data-state="open"] .settings-section[data-section="shortcuts"]',
        ),
      ),
    });
    if (!allowed && leftToBrowser(action, { overlay, desktop })) return;
    // The page keeps its keys from the browser where it does not act on them too, such as while
    // one is held down.
    event.preventDefault();
    if (!allowed) return;
    document.documentElement.dataset.focusInput = 'keyboard';
    run();
  });
  useEffect(() => {
    document.addEventListener('keydown', handle);
    return () => document.removeEventListener('keydown', handle);
  }, [action]);
}
