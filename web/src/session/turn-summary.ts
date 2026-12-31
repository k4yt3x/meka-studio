import type { Schema } from '../api/client';

type TurnRecord = Schema['TurnRecord'];

/** How a turn ended, in the word Meka's terminal starts its closing row with. */
const ENDINGS: Record<string, string> = {
  succeeded: 'Finished',
  failed: 'Failed',
  canceled: 'Interrupted',
};

/** Who opened a turn, when not the person at a client. */
const SOURCES: Record<string, string> = {
  inbox: 'Inbox message',
  schedule: 'Schedule',
  background: 'Background work',
  parent: 'Parent session',
  compaction: 'Compaction',
};

/**
 * How a reply stopped that ended neither as an answer nor to have its calls run, in the words the
 * row that closes its turn and the line of a reply inside it both say: Meka's `stop_words`.
 */
const STOPS: Record<string, string> = {
  max_tokens: 'hit the output limit',
  context_window: 'hit the context window',
  refusal: 'declined by the model',
  content_filter: 'stopped by a content filter',
  unknown: 'stopped for an unrecognized reason',
};

/** How a reply, or the turn it ended, stopped short; none for an answer or a round of calls. */
export function stopWords(reason: string | null | undefined) {
  return reason && Object.hasOwn(STOPS, reason) ? STOPS[reason] : undefined;
}

/**
 * A duration as Meka's terminal states it: seconds under a minute, minutes and seconds under an
 * hour, then hours and minutes, then days and hours.
 */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / (24 * 60))}d ${Math.floor((minutes % (24 * 60)) / 60)}h`;
}

/** A token count as Meka's terminal states it: `999`, `1.0k`, `2.3M`. */
export function formatTokens(count: number): string {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(1)}k`;
  return `${(count / 1_000_000).toFixed(1)}M`;
}

function sameDay(a: Date, b: Date) {
  return a.toDateString() === b.toDateString();
}

// Made once: making a format is far slower than using one, and rows of sessions and turns each
// write a time whenever they are drawn.
const CLOCK = new Intl.DateTimeFormat([], { hour: '2-digit', minute: '2-digit' });
const CLOCK_SECONDS = new Intl.DateTimeFormat([], {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});
const DAY = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric' });
const DAY_YEAR = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric', year: 'numeric' });

/** The time of day of `date`, as `10:36`, or with `seconds` as `10:36:07`. */
export function clock(date: Date, seconds = false) {
  return (seconds ? CLOCK_SECONDS : CLOCK).format(date);
}

function day(date: Date, now: Date) {
  return (date.getFullYear() === now.getFullYear() ? DAY : DAY_YEAR).format(date);
}

/** When `date` was, to the second, with its day unless it is today. */
function moment(date: Date, now: Date) {
  return sameDay(date, now) ? clock(date, true) : `${day(date, now)}, ${clock(date, true)}`;
}

/** When `date` was, as `at 10:36`, or `on Nov 14 at 10:36` when it was not today. */
export function formatWhen(date: Date, now = new Date()): string {
  return sameDay(date, now) ? `at ${clock(date)}` : `on ${day(date, now)} at ${clock(date)}`;
}

/** How long the turn ran, if its times say. */
function elapsed(turn: TurnRecord) {
  if (!turn.ended_at) return;
  const ms = Date.parse(turn.ended_at) - Date.parse(turn.started_at);
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined;
}

/**
 * The row that closes an ended turn, as Meka's terminal writes it: how it ended, when, and after how
 * long, such as `Finished at 10:36 after 9m 36s`. A turn whose last reply stopped short says how
 * in place of that it finished, such as `Hit the output limit at 10:36 after 9m 36s`, since its
 * last answer would otherwise read as complete. None for a turn that has not ended.
 */
export function turnSummary(turn: TurnRecord, now = new Date()): string | undefined {
  if (!turn.status || !turn.ended_at) return;
  const ended = new Date(turn.ended_at);
  if (Number.isNaN(ended.getTime())) return;
  const when = formatWhen(ended, now);
  const ran = elapsed(turn);
  const stopped = turn.status === 'succeeded' ? stopWords(turn.stop_reason) : undefined;
  return [
    stopped ? stopped[0]!.toUpperCase() + stopped.slice(1) : (ENDINGS[turn.status] ?? 'Ended'),
    when,
    ran === undefined ? '' : `after ${formatElapsed(ran)}`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** What an ended turn's summary tells on a closer look, as labelled values in order. */
export function turnDetails(turn: TurnRecord, now = new Date()) {
  const rows: { label: string; value: string }[] = [];
  const add = (label: string, value: string | undefined | null) => {
    if (value) rows.push({ label, value });
  };
  add('Started', moment(new Date(turn.started_at), now));
  if (turn.ended_at) add('Ended', moment(new Date(turn.ended_at), now));
  const ran = elapsed(turn);
  if (ran !== undefined) add('Duration', formatElapsed(ran));
  const usage = turn.usage;
  const input =
    usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens;
  if (input || usage.output_tokens) {
    add('Tokens in', formatTokens(input));
    add('Tokens out', formatTokens(usage.output_tokens));
    if (input)
      add(
        'Cached',
        `${Math.round((usage.cache_read_input_tokens / input) * 100)}% (${formatTokens(usage.cache_read_input_tokens)})`,
      );
    if (usage.cache_creation_input_tokens)
      add('Cache written', formatTokens(usage.cache_creation_input_tokens));
  }
  if (turn.source !== 'client') add('Started by', SOURCES[turn.source] ?? turn.source);
  if (turn.profile) add('Fallback profile', turn.profile);
  if (turn.status === 'canceled') add('Reason', turn.reason);
  if (turn.status === 'failed') add('Error', turn.error?.detail);
  return rows;
}
