import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * What is kept open in the view of a reader scrolled up, by the name its live and its saved copy
 * share: the saved one takes the live one's place as the turn ends, and shows as it did.
 */
const held = new Set<string>();
/** The most kept open so; the longest kept go first. */
const HELD = 500;

/** How much of a thinking's start names it. */
const THINKING_START = 80;
/**
 * The name a thinking has live and saved: its session and how it begins, since the feed that
 * streams it names it nothing, and its saved text may part what streamed as one. A saved copy
 * that begins otherwise is not known for the same, and folds as any saved thinking does.
 */
export function thinkingId(sessionId: string, text: string) {
  return `${sessionId}:thinking:${text.trimStart().slice(0, THINKING_START)}`;
}

/** The conversation's scroller, whose box above the message box is what a reader sees. */
const SCROLLER = '.conversation-scroll';
/** How much of the end of `scroller` the message box stands over, which the conversation says. */
const composerHeight = (scroller: HTMLElement) =>
  Number.parseFloat(scroller.style.getPropertyValue('--composer-height')) || 0;

/**
 * Whether something that is done has folded on its own, with the element it is drawn in. It
 * folds as it is done for a reader at the latest. For one scrolled up, `hold`, it folds at once
 * as well, unless it is in their view: there it waits until it has left the view, or they are
 * back at the latest, so that what they read does not change under them and nothing else stays
 * open on its account. Folding above the view, it leaves what follows it where it is. Its saved
 * copy, which `id` names too, waits the same way in its place.
 */
export function useSettled<T extends HTMLElement>(id: string, done: boolean, hold: boolean) {
  const element = useRef<T>(null);
  const [settled, setSettled] = useState(() => done && !(hold && held.has(id)));
  if (done && !settled && !hold) setSettled(true);
  // What goes on again, as thinking that streams more, is open again.
  if (!done && settled) setSettled(false);
  useEffect(() => {
    held.delete(id);
    if (!done || settled) return;
    held.add(id);
    if (held.size > HELD) held.delete(held.values().next().value!);
  }, [id, done, settled]);
  useLayoutEffect(() => {
    const node = element.current;
    const scroller = node?.closest<HTMLElement>(SCROLLER);
    if (!done || settled || !hold || !node) return;
    // Past the end of the view, as what comes in while the reader is up there is, it folds unseen.
    if (
      !scroller ||
      node.getBoundingClientRect().top >=
        scroller.getBoundingClientRect().bottom - composerHeight(scroller)
    ) {
      setSettled(true);
      return;
    }
    const fold = () => {
      const { bottom } = node.getBoundingClientRect();
      if (bottom > scroller.getBoundingClientRect().top) {
        setSettled(true);
        return;
      }
      // Above the view, what follows it is what the reader sees: it stays where it is. Where the
      // browser keeps it there itself, nothing is left to move.
      flushSync(() => setSettled(true));
      scroller.scrollTop += node.getBoundingClientRect().bottom - bottom;
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting === false) fold();
      },
      { root: scroller, rootMargin: `0px 0px -${composerHeight(scroller)}px 0px` },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [done, settled, hold]);
  return [element, settled] as const;
}
