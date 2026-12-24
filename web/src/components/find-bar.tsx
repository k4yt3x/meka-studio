import type { KeyboardEvent, RefObject } from 'react';
import { ChevronDown, ChevronUp, Regex, X } from 'lucide-react';
import { Button } from './ui/button';

/**
 * A bar to find text with: what is looked for, where the match shown is among them, and buttons to
 * go to the previous and next match and to stop. In the field, Enter and Shift+Enter go to the next
 * and previous match, the other way round with `enterUp`, and Escape stops.
 */
export function FindBar({
  field,
  className,
  label,
  query,
  count,
  found,
  onQuery,
  onStep,
  onStop,
  enterUp = false,
  regex,
  onRegex,
  onKeyDown,
}: {
  field: RefObject<HTMLInputElement | null>;
  /** Where the bar sits. */
  className: string;
  /** What the field finds text in, as its accessible name. */
  label: string;
  query: string;
  /** Where the match shown is among them, or how looking for them stands; empty with none. */
  count: string;
  /** Whether there are matches to go to. */
  found: boolean;
  onQuery: (text: string) => void;
  onStep: (step: -1 | 1) => void;
  onStop: () => void;
  /** Whether Enter goes to the previous match, above, as terminals have it. */
  enterUp?: boolean;
  /** Whether what is looked for is a regular expression, where it can be one. */
  regex?: boolean;
  onRegex?: (on: boolean) => void;
  /** Keys pressed anywhere in the bar. */
  onKeyDown?: (event: KeyboardEvent) => void;
}) {
  const up = enterUp ? 'Enter' : 'Shift+Enter';
  const down = enterUp ? 'Shift+Enter' : 'Enter';
  return (
    <div className={`find-bar ${className}`} role="search" onKeyDown={onKeyDown}>
      <input
        ref={field}
        aria-label={label}
        placeholder="Find"
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onStep(event.shiftKey === enterUp ? 1 : -1);
          } else if (event.key === 'Escape') {
            event.preventDefault();
            onStop();
          }
        }}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <span className="find-bar-count" role="status">
        {count || 'No results'}
      </span>
      {onRegex && (
        <Button
          size="icon"
          variant="ghost"
          aria-label="Regular expression"
          title="Regular expression"
          aria-pressed={regex}
          onClick={() => onRegex(!regex)}
        >
          <Regex size={15} />
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        aria-label="Previous match"
        title={`Previous match (${up})`}
        disabled={!found}
        onClick={() => onStep(-1)}
      >
        <ChevronUp size={15} />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label="Next match"
        title={`Next match (${down})`}
        disabled={!found}
        onClick={() => onStep(1)}
      >
        <ChevronDown size={15} />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label="Stop finding"
        title="Close (Escape)"
        onClick={onStop}
      >
        <X size={15} />
      </Button>
    </div>
  );
}
