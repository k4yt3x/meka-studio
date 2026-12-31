import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import * as monaco from 'monaco-editor/editor/editor.api';
import 'monaco-editor/features/register.all';
import 'monaco-editor/languages/definitions/register.all';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import { shikiToMonaco, textmateThemeToMonacoTheme } from '@shikijs/monaco';
import { followExternalLink } from '../components/external-links';
import { grammars, loadGrammar, loadThemes } from '../components/highlighter';
import { useTextZoom } from '../components/text-zoom';
import { basename, language, selectedLines, type LineTarget } from '../files/paths';
import type { EditorStore, OpenFile } from './store';
import type { CompareProps, Fit, SurfaceProps } from './surface';

/**
 * The desktop's editor: Monaco, VS Code's own, highlighting with the same Shiki grammars and
 * GitHub themes as the conversation's code. Each open file is a model, which keeps its undo
 * history while another is shown; only Monaco's editor worker runs, for diffs and word ranges,
 * as no language service does.
 */
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
// An address in a file, which Ctrl with a click follows, asks first as any external link does.
monaco.editor.registerLinkOpener({
  open: (address) => followExternalLink(address.toString(true)),
});

const THEMES = { light: 'github-light-default', dark: 'github-dark' } as const;

/** The page's own colours, which the editor's frame takes over Shiki's GitHub ones. */
const FRAME = {
  light: {
    background: '#ffffff',
    gutter: '#ffffff',
    line: '#f7f8fa',
    raised: '#ffffff',
    border: '#e5e8ee',
    text: '#202632',
  },
  dark: {
    background: '#161616',
    gutter: '#161616',
    line: '#1f1f1f',
    raised: '#262626',
    border: '#333333',
    text: '#ebebeb',
  },
};

/** Defines the editor's two themes from Shiki's, in the page's colours. */
async function defineThemes() {
  const engine = await loadThemes();
  for (const shade of ['light', 'dark'] as const) {
    // Its types name Monaco's whole bundle, which this does not load; the shape is the same.
    const theme = textmateThemeToMonacoTheme(
      engine.getTheme(THEMES[shade]),
    ) as unknown as monaco.editor.IStandaloneThemeData;
    const frame = FRAME[shade];
    monaco.editor.defineTheme(THEMES[shade], {
      ...theme,
      colors: {
        ...theme.colors,
        'editor.background': frame.background,
        'editorGutter.background': frame.gutter,
        'minimap.background': frame.background,
        'editorStickyScroll.background': frame.background,
        'editor.lineHighlightBackground': frame.line,
        'editor.lineHighlightBorder': frame.line,
        // The context menu, as the page's own menus are; its chosen item is a list's under the pointer.
        'menu.background': frame.raised,
        'menu.foreground': frame.text,
        'menu.border': frame.border,
        'menu.separatorBackground': frame.border,
        'list.hoverBackground': frame.border,
        'list.hoverForeground': frame.text,
      },
    });
  }
}

let shade: 'light' | 'dark' = 'light';
const themesReady = defineThemes();
/** The grammars bridged to Monaco, by the name it knows each by. */
const bridged = new Set<string>();

/**
 * Highlights the language `chosen`, a grammar's id, or else the one the file `name` says, with its
 * Shiki grammar; the language's id.
 */
async function languageFor(name: string, chosen: string | undefined): Promise<string> {
  const wanted = chosen ?? language(name);
  const grammar = wanted ? await loadGrammar(wanted).catch(() => undefined) : undefined;
  if (!grammar) return 'plaintext';
  const { engine, id } = grammar;
  if (!monaco.languages.getLanguages().some((known) => known.id === id))
    monaco.languages.register({ id });
  if (!bridged.has(id)) {
    // Bridging again takes in every grammar loaded since; it also defines Shiki's themes again,
    // which the page's colours then go over once more.
    shikiToMonaco(engine, monaco as unknown as Parameters<typeof shikiToMonaco>[1]);
    for (const loaded of engine.getLoadedLanguages()) bridged.add(loaded);
    bridged.add(id);
    await defineThemes();
    monaco.editor.setTheme(THEMES[shade]);
  }
  return id;
}

/** The language Monaco knows by `id`, as people name it: as the list to choose from does. */
function languageName(id: string) {
  if (id === 'plaintext') return 'Plain text';
  return (
    grammars().find((grammar) => grammar.id === id)?.name ??
    monaco.languages.getLanguages().find((known) => known.id === id)?.aliases?.[0] ??
    id
  );
}

/** The last highlighting asked of each model, which alone takes effect once its grammar loads. */
const highlighting = new WeakMap<monaco.editor.ITextModel, number>();
let highlightings = 0;

/**
 * Highlights `models` as the language `chosen`, or else as the file `name` says, telling `named`
 * the language's name once it is known.
 */
function highlightAs(
  models: readonly (monaco.editor.ITextModel | undefined)[],
  name: string,
  chosen: string | undefined,
  named?: (name: string) => void,
) {
  const asked = ++highlightings;
  for (const model of models) if (model) highlighting.set(model, asked);
  void languageFor(name, chosen).then((id) => {
    const current = models.filter(
      (model) => model && !model.isDisposed() && highlighting.get(model) === asked,
    );
    for (const model of current) monaco.editor.setModelLanguage(model!, id);
    if (current.length) named?.(languageName(id));
  });
}

/** Each open file's model, with the point it was last saved or read at, and where it is now. */
const models = new Map<
  string,
  { model: monaco.editor.ITextModel; saved: number; revision: number; path: string }
>();
/** Where each file was scrolled to and its cursor, while another is shown. */
const views = new Map<string, monaco.editor.ICodeEditorViewState | null>();

/** Notes where the file `path` is in `editor`, which the browser keeps too, for a reload. */
function noteView(store: EditorStore, path: string, editor: monaco.editor.ICodeEditor) {
  const view = editor.saveViewState();
  views.set(path, view);
  if (view) store.keepView(path, view);
}

/** Registers the models as the store's documents. */
function registerDocuments(store: EditorStore) {
  if (store.documents) return;
  store.documents = {
    touch: false,
    text: (path, eol) => {
      const model = models.get(path)?.model;
      if (!model) return undefined;
      const text = model.getValue(
        eol === '\r\n'
          ? monaco.editor.EndOfLinePreference.CRLF
          : monaco.editor.EndOfLinePreference.LF,
      );
      return { text, mark: model.getAlternativeVersionId() };
    },
    saved: (path, mark) => {
      const held = models.get(path);
      if (!held || typeof mark !== 'number') return false;
      held.saved = mark;
      return held.model.getAlternativeVersionId() !== mark;
    },
    drop: (path) => {
      models.get(path)?.model.dispose();
      models.delete(path);
      views.delete(path);
    },
    rename: (from, to) => {
      const held = models.get(from);
      if (!held) return;
      models.delete(from);
      held.path = to;
      models.set(to, held);
      const view = views.get(from);
      views.delete(from);
      if (view) views.set(to, view);
      highlightAs([held.model], basename(to), store.languageOf(to));
    },
    languages: () =>
      [{ id: 'plaintext', name: 'Plain text' }, ...grammars()].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
  };
}

/** Replaces what `model` holds with `text`, as one edit that can be undone, where they differ. */
function replaceText(model: monaco.editor.ITextModel, text: string) {
  const old = model.getValue(monaco.editor.EndOfLinePreference.LF);
  const next = text.replaceAll('\r\n', '\n');
  if (old === next) return;
  let start = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start++;
  let end = 0;
  while (
    end < old.length - start &&
    end < next.length - start &&
    old[old.length - 1 - end] === next[next.length - 1 - end]
  )
    end++;
  const from = model.getPositionAt(start);
  const to = model.getPositionAt(old.length - end);
  model.pushEditOperations(
    [],
    [{ range: monaco.Range.fromPositions(from, to), text: next.slice(start, next.length - end) }],
    () => null,
  );
}

/** The model of `file`, made the first time and kept up with what is read from disk. */
function modelFor(store: EditorStore, file: OpenFile) {
  let held = models.get(file.path);
  if (!held) {
    // Named by Monaco, not by its path, which changes as the file is renamed.
    const model = monaco.editor.createModel(file.text, 'plaintext');
    model.setEOL(
      file.eol === '\r\n'
        ? monaco.editor.EndOfLineSequence.CRLF
        : monaco.editor.EndOfLineSequence.LF,
    );
    held = {
      model,
      saved: model.getAlternativeVersionId(),
      revision: file.revision,
      path: file.path,
    };
    models.set(file.path, held);
    const kept = held;
    model.onDidChangeContent(() =>
      store.setDirty(kept.path, kept.model.getAlternativeVersionId() !== kept.saved),
    );
    highlightAs([model], file.name, store.languageOf(file.path));
  } else if (file.revision > held.revision) {
    held.revision = file.revision;
    replaceText(held.model, file.text);
    held.saved = held.model.getAlternativeVersionId();
    store.setDirty(file.path, false);
  }
  return held.model;
}

/**
 * The class of the element an editor is made in. Monaco draws its context menu there, beside the
 * editor, and gives its theme's colours only to its own elements and to those of `monaco-component`.
 */
const HOST = 'code-surface monaco-component';

/** Options both editors take. */
function options(fontSize: number, dark: boolean, wrap: boolean) {
  return {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    fontSize,
    wordWrap: wrap ? 'on' : 'off',
    fixedOverflowWidgets: true,
    scrollBeyondLastLine: true,
    renderWhitespace: 'selection',
    theme: THEMES[dark ? 'dark' : 'light'],
  } satisfies monaco.editor.IStandaloneEditorConstructionOptions;
}

/**
 * Lays `editor` out again as `element` changes size, and draws it at once: left to its next
 * frame, its minimap, cleared by the resize, would show blank while a divider is dragged.
 */
function followSize(
  element: HTMLElement,
  editor: monaco.editor.IStandaloneCodeEditor | monaco.editor.IStandaloneDiffEditor,
) {
  const observer = new ResizeObserver(() => {
    editor.layout({ width: element.clientWidth, height: element.clientHeight });
    const editors =
      'getModifiedEditor' in editor
        ? [editor.getOriginalEditor(), editor.getModifiedEditor()]
        : [editor];
    for (const each of editors) each.render(true);
  });
  observer.observe(element);
  return observer;
}

/**
 * Fits `editor`, in `host` within `outer`, to a view that scrolls several comparisons: `outer` is
 * as tall as all the editor shows, while the editor itself is no taller than the view, stays in it
 * as `outer` passes, and shows what of `outer` the view is over. An editor as tall as all it shows
 * would draw every line of it. Until the two are compared, which it would show in full meanwhile,
 * it is hidden. The wheel is left to the view, but for a turn sideways.
 *
 * The view is told when the text under its top edge moves without it: as lines above it come and
 * go or fold away, which a line in sight, followed through that, tells; or as the editor, with the
 * keyboard, scrolls to bring its cursor into sight. The view follows or not, and the
 * editor is then where the view has it.
 */
function followFit(
  outer: HTMLElement,
  host: HTMLElement,
  editor: monaco.editor.IStandaloneDiffEditor,
  fit: Fit,
) {
  const { scroller, top } = fit;
  const original = editor.getOriginalEditor();
  const modified = editor.getModifiedEditor();
  let full = 0;
  /** How far down all the editor shows the view's top is, under what stays there. */
  let above = 0;
  /** Where the view has the editor scrolled to. */
  let placed = 0;
  let placing = false;
  let room = -1;
  /** The first of the lines `lines` holds to start `from` down all the editor shows, or further. */
  const firstFrom = (lines: monaco.Range, from: number) => {
    let low = lines.startLineNumber;
    let high = lines.endLineNumber;
    if (modified.getTopForLineNumber(high) < from) return undefined;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (modified.getTopForLineNumber(middle) >= from) high = middle;
      else low = middle + 1;
    }
    return low;
  };
  /**
   * The line followed, as it read then, and how far under the editor's top it starts: the first
   * changed line all in sight in the view, which shows whether stretches the same are folded away
   * or not, or with none, the first line all in sight. The editor itself may show more than the
   * view does of it, as at its end, where it is partly above the view.
   */
  const line = modified.createDecorationsCollection();
  let held: { text: string; under: number } | undefined;
  const hold = () => {
    const model = modified.getModel();
    line.clear();
    held = undefined;
    // With its start in sight the editor has no lines above the view's top to come and go.
    if (!model || above <= 0) return;
    let first: number | undefined;
    for (const lines of modified.getVisibleRanges())
      if ((first = firstFrom(lines, above)) !== undefined) break;
    if (first === undefined) return;
    const from = first;
    // A change that only takes lines out is at the line they followed.
    const change = editor
      .getLineChanges()
      ?.find((each) => (each.modifiedEndLineNumber || each.modifiedStartLineNumber) >= from);
    const changed = change && Math.max(from, change.modifiedStartLineNumber);
    const at =
      changed !== undefined && modified.getBottomForLineNumber(changed) <= above + room
        ? changed
        : from;
    held = { text: model.getLineContent(at), under: modified.getTopForLineNumber(at) - placed };
    line.set([
      {
        range: new monaco.Range(at, 1, at, model.getLineMaxColumn(at)),
        options: {
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      },
    ]);
  };
  const place = () => {
    above = scroller.getBoundingClientRect().top + top - outer.getBoundingClientRect().top;
    placed = Math.max(0, Math.min(above, full - host.clientHeight));
    placing = true;
    modified.setScrollTop(placed);
    placing = false;
    hold();
  };
  /** Where the editor is scrolled to with the line held where it was; none where it is no more. */
  const kept = () => {
    const model = modified.getModel();
    const range = line.getRange(0);
    if (!model || !held || !range || model.getValueInRange(range) !== held.text) return undefined;
    return modified.getTopForLineNumber(range.startLineNumber) - held.under;
  };
  let width = -1;
  let compared = false;
  let shown = false;
  const size = () => {
    // In one column the left editor has no room, and says nothing of how tall the two are.
    full = !compared
      ? fit.height
      : original.getLayoutInfo().width > 0
        ? Math.max(original.getContentHeight(), modified.getContentHeight())
        : modified.getContentHeight();
    // Ahead of what is measured: measured at no height, a view scrolled to its end would be
    // scrolled back by as much, for good.
    outer.style.height = `${full}px`;
    width = outer.clientWidth;
    room = scroller.clientHeight - top;
    const tall = Math.max(0, Math.min(full, room));
    host.style.height = `${tall}px`;
    editor.layout({ width, height: tall });
    if (!compared) return;
    if (!shown) {
      shown = true;
      host.style.visibility = '';
      return place();
    }
    const focused = original.hasWidgetFocus() || modified.hasWidgetFocus();
    const moved = ((focused ? undefined : kept()) ?? modified.getScrollTop()) - placed;
    if (Math.abs(moved) >= 1) fit.follow(moved, focused);
    place();
  };
  // What the editor tells of is acted on once it is done with what it was doing: laid out in the
  // middle of that, it draws lines it has not finished placing, and fails.
  let waiting = false;
  let over = false;
  const later = () => {
    if (waiting) return;
    waiting = true;
    queueMicrotask(() => {
      waiting = false;
      if (!over) size();
    });
  };
  host.style.visibility = 'hidden';
  const sized = new ResizeObserver(() => {
    if (outer.clientWidth !== width || scroller.clientHeight - top !== room) size();
  });
  sized.observe(scroller);
  sized.observe(outer);
  scroller.addEventListener('scroll', place, { passive: true });
  const sideways = (event: WheelEvent) => {
    // With Shift a wheel turns sideways, which some browsers say as a turn down still.
    const turn = event.shiftKey ? event.deltaX || event.deltaY : event.deltaX;
    if (event.ctrlKey || !turn || (!event.shiftKey && Math.abs(turn) < Math.abs(event.deltaY)))
      return;
    event.preventDefault();
    modified.setScrollLeft(modified.getScrollLeft() + turn);
  };
  host.addEventListener('wheel', sideways, { passive: false });
  const listeners = [
    original.onDidContentSizeChange(later),
    modified.onDidContentSizeChange(later),
    editor.onDidUpdateDiff(() => {
      compared = true;
      later();
    }),
    modified.onDidScrollChange((event) => {
      if (!placing && event.scrollTopChanged) later();
    }),
  ];
  size();
  return {
    disconnect() {
      over = true;
      sized.disconnect();
      scroller.removeEventListener('scroll', place);
      host.removeEventListener('wheel', sideways);
      for (const listener of listeners) listener.dispose();
    },
  };
}

/**
 * Puts Mention in Message first in `editor`'s right-click menu, and among its commands: it gives
 * `mention` the lines the selection covers, or the cursor's. The key returned says whether the
 * menu offers it.
 */
function offerMention(
  editor: monaco.editor.IStandaloneCodeEditor,
  mention: (lines: LineTarget) => void,
) {
  const offered = editor.createContextKey('mekaStudioMention', false);
  editor.addAction({
    id: 'meka-studio.mentionLines',
    label: 'Mention in Message',
    precondition: 'mekaStudioMention',
    contextMenuGroupId: 'navigation',
    contextMenuOrder: 1,
    run: (shown) => {
      const selection = shown.getSelection();
      if (selection)
        mention(
          selectedLines(selection.startLineNumber, selection.endLineNumber, selection.endColumn),
        );
    },
  });
  return offered;
}

/**
 * Has Monaco's tooltips and the code in them made by the page's own services. Monaco has them made
 * by those of the editor made last, which within a comparison are the comparison's, and go with
 * it: a menu or a toolbar made after that, in a comparison still showing, would fail. An editor of
 * no comparison, made after one and let go at once, leaves them with services that stay.
 */
function keepServices() {
  monaco.editor.create(document.createElement('div'), { model: null }).dispose();
}

/** Follows the page's theme. */
function useTheme(dark: boolean) {
  useEffect(() => {
    shade = dark ? 'dark' : 'light';
    void themesReady.then(() => monaco.editor.setTheme(THEMES[shade]));
  }, [dark]);
}

export function Surface({
  store,
  file,
  asked,
  readOnly,
  dark,
  fontSize,
  wrap,
  onZoom,
  onWrap,
  onSave,
  onCursor,
  language: chosen,
  onLanguage,
  onIndentation,
  onMention,
}: SurfaceProps) {
  const host = useRef<HTMLDivElement>(null);
  useTextZoom(host, onZoom);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | undefined>(undefined);
  const shown = useRef<string>(undefined);
  const save = useRef(onSave);
  const wrapped = useRef(onWrap);
  const cursor = useRef(onCursor);
  const named = useRef(onLanguage);
  const indented = useRef(onIndentation);
  const mention = useRef(onMention);
  const mentionOffered = useRef<monaco.editor.IContextKey<boolean> | undefined>(undefined);
  const initial = useRef({ fontSize, dark, wrap });
  useEffect(() => {
    save.current = onSave;
    wrapped.current = onWrap;
    cursor.current = onCursor;
    named.current = onLanguage;
    indented.current = onIndentation;
    mention.current = onMention;
  });
  registerDocuments(store);
  useTheme(dark);
  // The editor, made once; files are shown in it in turn.
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const made = monaco.editor.create(
      element,
      options(initial.current.fontSize, initial.current.dark, initial.current.wrap),
    );
    editor.current = made;
    const sized = followSize(element, made);
    made.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => save.current());
    // The keys VS Code has beyond the editor's own: its command palette's, as F1 is, and wrapping.
    made.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyP, () =>
      made.trigger('keyboard', 'editor.action.quickCommand', null),
    );
    made.addAction({
      id: 'meka-studio.toggleWordWrap',
      label: 'View: Toggle Word Wrap',
      keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.KeyZ],
      run: () => wrapped.current(),
    });
    mentionOffered.current = offerMention(made, (lines) => mention.current?.(lines));
    mentionOffered.current.set(mention.current !== undefined);
    made.onDidChangeCursorPosition((event) =>
      cursor.current(event.position.lineNumber, event.position.column),
    );
    // Web fonts that load late are measured again, so the cursor sits where the letters are.
    void document.fonts.ready.then(() => monaco.editor.remeasureFonts());
    // A reload leaves the page without this unmounting.
    const leave = () => {
      if (shown.current) noteView(store, shown.current, made);
    };
    window.addEventListener('pagehide', leave);
    return () => {
      sized.disconnect();
      window.removeEventListener('pagehide', leave);
      leave();
      shown.current = undefined;
      made.dispose();
      editor.current = undefined;
      mentionOffered.current = undefined;
    };
  }, [store]);
  // The file shown, its model kept up with what is on disk.
  useLayoutEffect(() => {
    const model = modelFor(store, file);
    const made = editor.current;
    if (!made) return;
    if (shown.current !== file.path) {
      // Renamed, the file keeps its model, and where it was scrolled to.
      if (made.getModel() !== model) {
        if (shown.current) noteView(store, shown.current, made);
        made.setModel(model);
        const view = views.get(file.path) ?? store.keptView(file.path);
        try {
          if (view) made.restoreViewState(view as monaco.editor.ICodeEditorViewState);
        } catch {
          // What the browser kept may be of another Monaco: the file opens at its start.
        }
      }
      shown.current = file.path;
    }
    const position = made.getPosition();
    if (position) cursor.current(position.lineNumber, position.column);
    const tell = () => named.current(languageName(model.getLanguageId()));
    tell();
    const changed = model.onDidChangeLanguage(tell);
    // Found from the file's own lines as it opens, as VS Code does.
    const indent = () => {
      const { insertSpaces, tabSize } = model.getOptions();
      indented.current(insertSpaces ? `Spaces: ${tabSize}` : `Tab size: ${tabSize}`);
    };
    indent();
    const reindented = model.onDidChangeOptions(indent);
    return () => {
      changed.dispose();
      reindented.dispose();
    };
  }, [store, file]);
  // A language chosen for the file, or none, highlights it so.
  useEffect(() => {
    const held = models.get(file.path);
    if (held) highlightAs([held.model], file.name, chosen);
  }, [file.path, file.name, chosen]);
  // Each time the file is asked for, it goes to the lines it was opened at, over where it was left,
  // and takes the keyboard: only a file asked for does, not one shown as a session opens.
  useEffect(() => {
    const made = editor.current;
    const model = made?.getModel();
    if (!made || !model) return;
    const lines = store.takeLines(file.path);
    if (lines) {
      const count = model.getLineCount();
      const line = Math.min(lines.line, count);
      const end = Math.min(lines.end ?? line, count);
      const range = lines.end
        ? new monaco.Range(line, 1, end, model.getLineMaxColumn(end))
        : monaco.Range.fromPositions(
            model.validatePosition({ lineNumber: line, column: lines.column ?? 1 }),
          );
      made.setSelection(range);
      made.revealRangeInCenter(range);
    }
    if (store.takeFocus(file.path)) made.focus();
  }, [store, file, asked]);
  useEffect(() => {
    editor.current?.updateOptions({ readOnly, fontSize, wordWrap: wrap ? 'on' : 'off' });
  }, [readOnly, fontSize, wrap]);
  const mentions = Boolean(onMention);
  useEffect(() => {
    mentionOffered.current?.set(mentions);
  }, [mentions]);
  return <div ref={host} className={HOST} data-surface="monaco" />;
}

/**
 * Text beside other text, the right still to edit where it is a file not read only; side by side
 * where there is room and that is asked for, else one inline. Stretches the same fold away unless
 * they are to show.
 */
export function Compare({
  name,
  language: chosen,
  original,
  modified,
  readOnly,
  dark,
  fontSize,
  wrap,
  sideBySide,
  unchanged = false,
  onZoom,
  onSave,
  controlsRef,
  onStats,
  onLanguage,
  onMention,
  fit,
}: CompareProps) {
  const outer = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  useTextZoom(host, onZoom);
  const editor = useRef<monaco.editor.IStandaloneDiffEditor | undefined>(undefined);
  const told = useRef({ onSave, onStats, onLanguage, onMention });
  const mentionOffered = useRef<monaco.editor.IContextKey<boolean> | undefined>(undefined);
  const [fitted] = useState(fit);
  const initial = useRef({ fontSize, dark, wrap, sideBySide, unchanged, fit });
  useEffect(() => {
    told.current = { onSave, onStats, onLanguage, onMention };
  });
  const store = 'store' in modified ? modified.store : undefined;
  if (store) registerDocuments(store);
  useTheme(dark);
  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const fitted = initial.current.fit;
    const made = monaco.editor.createDiffEditor(element, {
      ...options(initial.current.fontSize, initial.current.dark, initial.current.wrap),
      originalEditable: false,
      renderSideBySide: initial.current.sideBySide,
      hideUnchangedRegions: { enabled: !initial.current.unchanged },
      ...(fitted && {
        scrollBeyondLastLine: false,
        // Their marks would be of the whole text, beside a part of it.
        renderOverviewRuler: false,
        overviewRulerLanes: 0,
        hideCursorInOverviewRuler: true,
        overviewRulerBorder: false,
        // Nothing is put back from a comparison that is only read.
        renderGutterMenu: false,
        renderMarginRevertIcon: false,
        scrollbar: { vertical: 'hidden', handleMouseWheel: false, alwaysConsumeMouseWheel: false },
      }),
    });
    keepServices();
    made
      .getModifiedEditor()
      .addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => told.current.onSave?.());
    mentionOffered.current = offerMention(made.getModifiedEditor(), (lines) =>
      told.current.onMention?.(lines),
    );
    const counted = made.onDidUpdateDiff(() => {
      let added = 0;
      let removed = 0;
      for (const change of made.getLineChanges() ?? []) {
        // An end of 0 is a side the change has no lines on.
        if (change.modifiedEndLineNumber)
          added += change.modifiedEndLineNumber - change.modifiedStartLineNumber + 1;
        if (change.originalEndLineNumber)
          removed += change.originalEndLineNumber - change.originalStartLineNumber + 1;
      }
      told.current.onStats?.(added, removed);
    });
    editor.current = made;
    const sized =
      fitted && outer.current
        ? followFit(outer.current, element, made, fitted)
        : followSize(element, made);
    return () => {
      counted.dispose();
      sized.disconnect();
      made.dispose();
      editor.current = undefined;
      mentionOffered.current = undefined;
    };
  }, []);
  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = {
      next: () => editor.current?.goToDiff('next'),
      previous: () => editor.current?.goToDiff('previous'),
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef]);
  // Made again only for another file, or for text in a file's place: an edit, which changes the
  // file's state, keeps the editor as it is, focus and all, and so does other text to compare,
  // which the models take as a change to what they hold, so that what is read stays in its place.
  const path = 'file' in modified ? modified.file.path : undefined;
  const text = 'text' in modified ? modified.text : undefined;
  const apart = text !== undefined;
  const compared = useRef<monaco.editor.ITextModel[]>([]);
  const sides = useRef<{ left: monaco.editor.ITextModel; right?: monaco.editor.ITextModel }>(
    undefined,
  );
  const given = useRef({ original, text });
  useLayoutEffect(() => {
    given.current = { original, text };
  });
  useLayoutEffect(() => {
    const made = editor.current;
    if (!made) return;
    const open = store && path !== undefined ? store.file(path) : undefined;
    const left = monaco.editor.createModel(given.current.original, 'plaintext');
    // Text stands apart from any file's model.
    const right = open
      ? undefined
      : monaco.editor.createModel(given.current.text ?? '', 'plaintext');
    const shown = open ? modelFor(store!, open) : right!;
    compared.current = [left, shown];
    sides.current = right ? { left, right } : { left };
    // A file's model goes as its tab closes, which is before this does: the editor lets go of it
    // first, as it takes a model gone from under it for a fault. Told ahead of the editor's own
    // listener, which is why it is followed before the editor is given the model.
    const closing = shown.onWillDispose(() => {
      if (editor.current === made) made.setModel(null);
    });
    made.setModel({ original: left, modified: shown });
    return () => {
      closing.dispose();
      // Gone with the diff editor, which goes first, it holds no models to let go of.
      if (editor.current === made) made.setModel(null);
      compared.current = [];
      sides.current = undefined;
      left.dispose();
      right?.dispose();
    };
  }, [store, path, apart]);
  useLayoutEffect(() => {
    const held = sides.current;
    if (!held) return;
    replaceText(held.left, original);
    if (held.right && text !== undefined) replaceText(held.right, text);
  }, [store, path, apart, original, text]);
  // Both are highlighted as the file is, as they are made and as a language is chosen for it.
  useLayoutEffect(() => {
    highlightAs(compared.current, name, chosen, (named) => told.current.onLanguage?.(named));
  }, [store, path, apart, name, chosen]);
  // The file's model keeps up with what is read from disk.
  const file = 'file' in modified ? modified.file : undefined;
  useLayoutEffect(() => {
    if (store && file) modelFor(store, file);
  }, [store, file]);
  useEffect(() => {
    editor.current?.updateOptions({
      fontSize,
      wordWrap: wrap ? 'on' : 'off',
      renderSideBySide: sideBySide,
      hideUnchangedRegions: { enabled: !unchanged },
    });
    editor.current?.getModifiedEditor().updateOptions({ readOnly: readOnly || !file });
  }, [fontSize, wrap, sideBySide, unchanged, readOnly, file]);
  // Only an open file's lines are there to mention: text of a commit stands for no file as it is.
  const mentions = Boolean(onMention && file);
  useEffect(() => {
    mentionOffered.current?.set(mentions);
  }, [mentions]);
  const surface = <div ref={host} className={HOST} data-surface="monaco-diff" />;
  if (!fitted) return surface;
  return (
    <div
      ref={outer}
      className="code-fitted"
      style={{ '--fit-top': `${fitted.top}px`, height: fitted.height } as CSSProperties}
    >
      {surface}
    </div>
  );
}
