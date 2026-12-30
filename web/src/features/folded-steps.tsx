import { useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import { FoldLine } from '../components/fold-line';
import { useSettled } from './use-settled';

/** Runs opened or folded by hand, by session and run, kept as history loads again around them. */
const chosen = new Map<string, boolean>();
/** The most runs remembered so; the longest unused go first. */
const REMEMBERED = 500;

function remember(id: string, open: boolean) {
  chosen.delete(id);
  chosen.set(id, open);
  if (chosen.size > REMEMBERED) chosen.delete(chosen.keys().next().value!);
}

/**
 * A run of a turn's steps. Finished, and of more than one step, it folds into a line telling what
 * it did, which opens it; until then its steps show as they come. One that finishes in the view
 * of a reader scrolled up waits, see {@link useSettled}, and shows as it did until then: its line
 * would push down what they read.
 */
export function Steps({
  id,
  finished,
  count,
  hold,
  label,
  failed,
  children,
}: {
  /** The run, the same live and saved, to remember it opened, folded, or kept open. */
  id: string;
  finished: boolean;
  count: number;
  hold: boolean;
  label: string;
  failed: number;
  children: ReactNode;
}) {
  const [choice, setChoice] = useState(() => chosen.get(id));
  const [element, settled] = useSettled<HTMLDivElement>(id, finished && count > 1, hold);
  // Its line comes with its folding, or with a choice made of it before.
  const foldable = finished && count > 1 && (settled || choice !== undefined);
  const open = !foldable || (choice ?? !settled);
  const toggle = useRef<HTMLButtonElement>(null);
  const choose = (next: boolean) => {
    remember(id, next);
    setChoice(next);
  };
  return (
    <div className="steps" ref={element}>
      {foldable && (
        <button
          key="toggle"
          ref={toggle}
          type="button"
          className="steps-toggle"
          aria-expanded={open}
          onClick={() => choose(!open)}
        >
          <ChevronRight className="steps-chevron" size={14} aria-hidden="true" />
          <span className="steps-label">{label}</span>
          {failed > 0 && <span className="steps-failed">{failed.toLocaleString()} failed</span>}
        </button>
      )}
      {open && (
        <div key="steps" className="steps-body" data-run={foldable || undefined}>
          {foldable && (
            <FoldLine
              fold={() => {
                flushSync(() => choose(false));
                return toggle.current;
              }}
            />
          )}
          {children}
        </div>
      )}
    </div>
  );
}
