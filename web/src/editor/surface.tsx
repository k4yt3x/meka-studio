import { lazy, Suspense, type RefObject } from 'react';
import { Loading } from '../components/common';
import type { LineTarget } from '../files/paths';
import type { EditorStore, OpenFile } from './store';

/** What an editor takes: the file to show, kept in the store's documents. */
export interface SurfaceProps {
  store: EditorStore;
  file: OpenFile;
  /** How many times the file was asked for; each time, it goes to the lines it was opened at. */
  asked: number;
  readOnly: boolean;
  dark: boolean;
  fontSize: number;
  /** Whether long lines wrap; a touch screen's editor always wraps them. */
  wrap: boolean;
  /** Told of Ctrl with `=`, `-` or `0`, or the wheel: a step up or down, or `0` for the saved size. */
  onZoom: (step: -1 | 0 | 1) => void;
  /** Told of Alt+Z, which switches wrapping. */
  onWrap: () => void;
  onSave: () => void;
  onCursor: (line: number, column: number) => void;
  /** The language chosen for the file, by its id, if one was, rather than the one its name says. */
  language: string | undefined;
  /** Told the language the file is highlighted as, by its name, once that is known. */
  onLanguage: (name: string) => void;
  /** Told how the file indents, as "Spaces: 4" or "Tab size: 4", where the editor knows. */
  onIndentation: (text: string) => void;
  /**
   * Told the lines to mention in the message, the selection's or the cursor's, as the editor's
   * right-click menu asks; without it the menu does not offer to. A touch screen's editor has no
   * such menu.
   */
  onMention?: ((lines: LineTarget) => void) | undefined;
}

/** What a comparison shows on its right: an open file, still to edit unless read only, or text. */
export type Compared = { store: EditorStore; file: OpenFile } | { text: string };

/** Moves through a comparison's changes, while it shows. */
export interface CompareControls {
  next(): void;
  previous(): void;
}

/**
 * A comparison that is one of several a view scrolls through: `scroller` is what scrolls them,
 * and `top` how far under its top edge the comparison stays while its text passes, below what is
 * held there. It is as tall as what it shows, and scrolls with the view, not within itself; until
 * the two are compared it is `height` tall, and shows nothing.
 */
export interface Fit {
  scroller: HTMLElement;
  top: number;
  height: number;
  /**
   * Told that the comparison moved its text up by `moved` pixels by itself: to keep the lines at
   * its top where they are as those above them change, or, with `focused`, to bring its cursor
   * into sight. The view scrolls as far if that is where its reader is; if it does not, the text
   * is put back where the view has it.
   */
  follow(moved: number, focused: boolean): void;
}

/** What comparing text with other text takes: the other on the left, see {@link Compared}. */
export interface CompareProps {
  /** The file's name, which says how the two are highlighted unless `language` does. */
  name: string;
  /** The language chosen for the file, by its id, if one was. */
  language: string | undefined;
  original: string;
  modified: Compared;
  readOnly: boolean;
  dark: boolean;
  fontSize: number;
  wrap: boolean;
  /** Whether the two show side by side where there is room, rather than as one column. */
  sideBySide: boolean;
  /** Whether all their lines show; without it, long stretches the same fold away. */
  unchanged?: boolean | undefined;
  onZoom: (step: -1 | 0 | 1) => void;
  onSave?: (() => void) | undefined;
  /** Given how to move through the changes, while it shows. */
  controlsRef?: RefObject<CompareControls | null> | undefined;
  /** Told how many lines the right adds and removes, as that changes. */
  onStats?: ((added: number, removed: number) => void) | undefined;
  /** Told the language the two are highlighted as, by its name, once that is known. */
  onLanguage?: ((name: string) => void) | undefined;
  /** As {@link SurfaceProps.onMention}, for the right where it is an open file: its lines. */
  onMention?: ((lines: LineTarget) => void) | undefined;
  /** See {@link Fit}; without it the comparison fills what it is in. Held from when it is made. */
  fit?: Fit | undefined;
}

// Each is loaded the first time a file opens: Monaco where there is a mouse, CodeMirror on a touch
// screen, where Monaco cannot select or type well.
const Monaco = lazy(() =>
  import('./monaco-surface').then((module) => ({ default: module.Surface })),
);
const MonacoCompare = lazy(() =>
  import('./monaco-surface').then((module) => ({ default: module.Compare })),
);
const Touch = lazy(() =>
  import('./codemirror-surface').then((module) => ({ default: module.Surface })),
);
const TouchCompare = lazy(() =>
  import('./codemirror-surface').then((module) => ({ default: module.Compare })),
);

/** The editor for a text file, as the screen suits: see {@link SurfaceProps}. */
export function EditorSurface({ touch, ...props }: SurfaceProps & { touch: boolean }) {
  return (
    <Suspense fallback={<Loading label="Opening the editor…" fill />}>
      {touch ? <Touch {...props} /> : <Monaco {...props} />}
    </Suspense>
  );
}

/**
 * A file beside other text: see {@link CompareProps}. On a touch screen the two are one, read
 * only, what was taken out over what came in.
 */
export function CompareSurface({ touch, ...props }: CompareProps & { touch: boolean }) {
  return (
    <Suspense fallback={<Loading label="Opening the comparison…" fill />}>
      {touch ? <TouchCompare {...props} /> : <MonacoCompare {...props} />}
    </Suspense>
  );
}
