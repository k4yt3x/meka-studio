import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { ApiError } from '../api/client';
import type { Gateway } from '../api/gateway';
import { FindBar } from '../components/find-bar';
import { matchesIn, patternOf, pieceAt } from '../components/find-text';
import { appleKeyboard, matchesShortcut } from '../components/shortcut-keys';
import { useShortcut } from '../components/use-shortcut';
import { takeFind } from '../components/workspace';
import { useConnection, useDesktopApp, useGateway } from '../connections/context';

/** The most matches marked in what shows. */
const MAX_MARKS = 1000;

/** How long typing is let settle before the session is looked through. */
const TYPING = 200;

/** How long the conversation is let settle, as it draws, before it is marked again. */
const SETTLE = 150;

/** What two pieces of text must share to be read as one line. */
const BLOCK = 'p, li, pre, td, th, h1, h2, h3, h4, h5, h6, blockquote, summary, dt, dd, article';

/**
 * What a message holds besides the words it shows: a code block's language, an alert's title,
 * diagrams, what is said of a picture it links to, and the copy of a formula that screen readers
 * read, which is drawn out of sight.
 */
const AROUND = '.sr-only, .code-toolbar, .alert-heading, .diagram, .image-link-note, .katex-mathml';

/** The names the matches, and the one gone to, are drawn under; see `styles.css`. */
const MATCHES = 'conversation-find';
const CURRENT = 'conversation-find-current';

/** The text of what shows under `root`, a line for each block, in pieces, with where each starts. */
function shownText(root: HTMLElement) {
  const visible = new Map<Element, boolean>();
  const shown = (element: Element) => {
    let answer = visible.get(element);
    if (answer === undefined) {
      answer = !element.closest(AROUND) && (element.checkVisibility?.() ?? true);
      visible.set(element, answer);
    }
    return answer;
  };
  const pieces: Text[] = [];
  const starts: number[] = [];
  let text = '';
  let block: Element | null | undefined;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const piece = node as Text;
    if (!piece.data || !piece.parentElement || !shown(piece.parentElement)) continue;
    const within = piece.parentElement.closest(BLOCK);
    if (pieces.length && within !== block) text += '\n';
    block = within;
    pieces.push(piece);
    starts.push(text.length);
    text += piece.data;
  }
  return { text, pieces, starts };
}

/** Where `pattern` shows under `root`, as ranges, in reading order, at most `limit` of them. */
function rangesIn(root: HTMLElement, pattern: RegExp, limit: number): Range[] {
  const { text, pieces, starts } = shownText(root);
  return matchesIn(text, pattern, limit).map(([start, end]) => {
    const first = pieceAt(starts, start);
    const last = pieceAt(starts, end - 1);
    const range = document.createRange();
    range.setStart(pieces[first]!, start - starts[first]!);
    // The end of a line is no part of the piece before it.
    range.setEnd(pieces[last]!, Math.min(end - starts[last]!, pieces[last]!.length));
    return range;
  });
}

/** The words shown of saved messages, or of the one at `position`: see `data-said`. */
function saidIn(root: HTMLElement | null, position?: number) {
  const which = position === undefined ? '[data-said]' : `[data-said="${position}"]`;
  return [...(root?.querySelectorAll<HTMLElement>(which) ?? [])];
}

/** The part of `scroller` in sight, between the bar over it and the message box. */
function sight(scroller: HTMLElement) {
  const view = scroller.getBoundingClientRect();
  const style = getComputedStyle(scroller);
  const pixels = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
  return {
    top: view.top + pixels('--prompt-bar-height'),
    bottom: view.bottom - pixels('--composer-height'),
  };
}

/** Scrolls `scroller` to show `target` in the middle of what is in sight, if it is not in sight. */
function reveal(scroller: HTMLElement, target: Range | HTMLElement) {
  const box = target.getBoundingClientRect();
  const { top, bottom } = sight(scroller);
  if (box.top >= top && box.bottom <= bottom) return;
  scroller.scrollTop += box.top - top - Math.max(0, (bottom - top - box.height) / 2);
}

/**
 * Which of `found`, the position of each match's message, a reader finds first: the last match in
 * sight, or above it.
 */
function nearest(
  found: readonly number[],
  pattern: RegExp | undefined,
  scroller: HTMLElement,
  content: HTMLElement | null,
) {
  const { bottom } = sight(scroller);
  const above = (place: Range | HTMLElement) => place.getBoundingClientRect().top < bottom;
  const last = saidIn(content).reverse().find(above);
  const position = Number(last?.dataset.said ?? Infinity);
  const from = found.findIndex((each) => each >= position);
  if (from < 0) return found.length - 1;
  const seen = pattern
    ? saidIn(content, position).flatMap((place) => rangesIn(place, pattern, MAX_MARKS))
    : [];
  return Math.max(0, from + seen.filter(above).length - 1);
}

/** The page's registry of highlights, where the browser has one. */
function highlights(): HighlightRegistry | undefined {
  return typeof CSS !== 'undefined' && 'highlights' in CSS ? CSS.highlights : undefined;
}

/**
 * Finding text in the whole session, as written or by a regular expression, with Ctrl+F (⌘F): Meka
 * Studio says where in the history each match is, in what people and the agent wrote. The one
 * nearest the reader shows first, and Enter and Shift+Enter go to the next and previous, wherever
 * it is. The matches in what shows are marked. Ctrl+F in the bar is the browser's own.
 */
export function ConversationFind({
  sessionId,
  scroller,
  content,
  history,
  onLeave,
  onArrive,
}: {
  sessionId: string;
  scroller: RefObject<HTMLElement | null>;
  content: RefObject<HTMLElement | null>;
  /** The saved messages shown, whose words are marked. */
  history: unknown;
  /** Before another part of the history shows, for a message not in this one. */
  onLeave: () => void;
  /** Once a match is in sight: the message it is in, by its position, and the block of it. */
  onArrive: (position: number, block: Element) => void;
}) {
  const { controller } = useConnection();
  const desktop = useDesktopApp();
  /** What is looked for, while finding. */
  const [query, setQuery] = useState<string>();
  const [regex, setRegex] = useState(false);
  /** Goes up each time finding is asked for, to select what was typed again. */
  const [asked, setAsked] = useState(0);
  /** What the session is looked through for, once typing settled. */
  const [sought, setSought] = useState({ text: '', regex: false });
  /** The match gone to: its message, by its position, and which of the message's it is. */
  const [at, setAt] = useState<{ position: number; nth: number }>();
  const field = useRef<HTMLInputElement>(null);
  const returnTo = useRef<Element | null>(null);
  /** The match to scroll to once its message shows. */
  const wanted = useRef<typeof at>(undefined);
  const finding = query !== undefined;
  const text = query ?? '';

  function start() {
    if (!finding) returnTo.current = document.activeElement;
    // What is selected in the conversation is what is looked for, as browsers do.
    const selected = window.getSelection();
    const words = selected?.toString().trim();
    if (
      words &&
      !words.includes('\n') &&
      words.length <= 200 &&
      selected?.anchorNode &&
      content.current?.contains(selected.anchorNode)
    )
      setQuery(words);
    else setQuery((query) => query ?? '');
    setAsked((count) => count + 1);
  }
  useShortcut('find', start);
  const startAsked = useEffectEvent(start);
  useEffect(() => takeFind(() => startAsked()), []);
  useEffect(() => {
    if (finding) field.current?.select();
  }, [finding, asked]);

  useEffect(() => {
    const timer = setTimeout(() => setSought({ text, regex }), text ? TYPING : 0);
    return () => clearTimeout(timer);
  }, [text, regex]);
  const settled = sought.text === text && sought.regex === regex;
  const { data, error } = useGateway<Gateway['Found']>(
    `/api/sessions/${sessionId}/find`,
    { q: sought.text, regex: sought.regex },
    Boolean(sought.text),
  );
  const found = settled && text ? data?.positions : undefined;
  const pattern = useMemo(
    () => (finding && sought.text ? patternOf(sought.text, sought.regex) : undefined),
    [finding, sought],
  );

  /** Where `match` shows; its message's last where the page reads fewer in it than were found. */
  function rangeOf(match: NonNullable<typeof at>) {
    if (!pattern) return undefined;
    const ranges = saidIn(content.current, match.position).flatMap((place) =>
      rangesIn(place, pattern, match.nth + 1),
    );
    return ranges[match.nth] ?? ranges.at(-1);
  }
  /** Scrolls to the match wanted, if its message shows. */
  function arrive() {
    const node = scroller.current;
    const match = wanted.current;
    const [place] = match ? saidIn(content.current, match.position) : [];
    if (!node || !match || !place) return false;
    wanted.current = undefined;
    const range = rangeOf(match);
    reveal(node, range ?? place);
    onArrive(match.position, range?.startContainer.parentElement?.closest(BLOCK) ?? place);
    return true;
  }
  function goTo(index: number) {
    const position = found?.[index];
    if (!found || position === undefined) return;
    const match = { position, nth: index - found.indexOf(position) };
    setAt(match);
    wanted.current = match;
    if (arrive()) return;
    onLeave();
    void controller?.showAt(sessionId, position);
  }
  // What is found is gone to once: what is found again, as the session goes on, moves nothing.
  const wentFor = useRef<object>(undefined);
  const goToNearest = useEffectEvent(() => {
    if (!found || !scroller.current || wentFor.current === sought) return;
    wentFor.current = sought;
    goTo(nearest(found, pattern, scroller.current, content.current));
  });
  useEffect(() => goToNearest(), [found]);

  const arriveOnceShown = useEffectEvent(arrive);
  useLayoutEffect(() => void arriveOnceShown(), [history]);

  /** Marks the matches in what shows, and over them the one gone to. */
  const mark = useEffectEvent(() => {
    const registry = highlights();
    if (!registry || !pattern) return;
    const ranges: Range[] = [];
    for (const place of saidIn(content.current))
      ranges.push(...rangesIn(place, pattern, MAX_MARKS - ranges.length));
    registry.set(MATCHES, new Highlight(...ranges));
    const range = at && rangeOf(at);
    const current = range ? new Highlight(range) : new Highlight();
    current.priority = 1;
    registry.set(CURRENT, current);
  });
  useLayoutEffect(() => {
    if (!pattern) return;
    mark();
    return () => {
      highlights()?.delete(MATCHES);
      highlights()?.delete(CURRENT);
    };
  }, [history, pattern, at]);
  // Marked again as the conversation draws, such as code that takes its colors late.
  useEffect(() => {
    const root = content.current;
    if (!root || !pattern) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => mark(), SETTLE);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [content, pattern]);

  const index = at && found ? Math.max(0, found.indexOf(at.position) + at.nth) : 0;
  function step(by: -1 | 1) {
    // Enter as one types looks at once.
    if (!settled) return setSought({ text, regex });
    if (!found?.length) return;
    goTo((index + by + found.length) % found.length);
  }
  function stop() {
    setQuery(undefined);
    setAt(undefined);
    wanted.current = undefined;
    wentFor.current = undefined;
    const back = returnTo.current;
    returnTo.current = null;
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    else scroller.current?.focus({ preventScroll: true });
  }

  if (!finding) return null;
  const count = !text
    ? ''
    : settled && error
      ? error instanceof ApiError && error.status === 400
        ? 'Invalid pattern'
        : 'Search failed'
      : !found
        ? 'Searching…'
        : found.length
          ? `${index + 1} of ${found.length}${data?.more ? '+' : ''}`
          : '';
  return (
    <FindBar
      field={field}
      className="conversation-find"
      label="Find in the conversation"
      query={query}
      count={count}
      found={Boolean(found?.length)}
      onQuery={setQuery}
      onStep={step}
      onStop={stop}
      regex={regex}
      onRegex={setRegex}
      onKeyDown={(event) => {
        // Held down, the keys that opened the bar are not asking again. The desktop app has no
        // search of its own to leave them to.
        if (
          desktop ||
          event.repeat ||
          !matchesShortcut('find', event.nativeEvent, { apple: appleKeyboard(), desktop })
        )
          return;
        // Kept from the page's own shortcut, which would take them from the browser. The bar goes,
        // or what is typed in it would be found too.
        event.stopPropagation();
        stop();
      }}
    />
  );
}
