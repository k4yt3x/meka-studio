import type { EventPayloads } from './event-types';
export interface SseFrame {
  event: string;
  data: string;
  id?: string;
}
/** The most of a frame that is held as it came: a file's text or a command's output can be larger. */
const MAX_FRAME = 2_000_000;
/** How much of either end of a long string is kept in a line past that. */
const KEPT_END = 50_000;
/**
 * A line of JSON too long to hold as it came. Its long strings are cut to their two ends, with what
 * is left out said between them, so what it carries still reads as the event it is.
 */
class ShortenedJson {
  private text = '';
  private quoted = false;
  /** The escape sequence under way, which is kept or left out whole. */
  private escape = '';
  /** Of the string under way: how much of its start is kept, what was left out, and its end. */
  private start = 0;
  private left = 0;
  private end = '';
  private latest = '';
  push(char: string) {
    // Too long whatever its strings, it is let go of; see `finish`.
    if (this.text.length > MAX_FRAME) return;
    if (!this.quoted) {
      this.text += char;
      this.quoted = char === '"';
    } else if (this.escape) {
      this.escape += char;
      if (this.escape.length < (this.escape[1] === 'u' ? 6 : 2)) return;
      this.keep(this.escape);
      this.escape = '';
    } else if (char === '\\') this.escape = char;
    else if (char === '"') this.close();
    else this.keep(char);
  }
  /** The line shortened, or nothing where it is too long all the same. */
  finish() {
    return this.text.length > MAX_FRAME ? undefined : this.text;
  }
  private keep(part: string) {
    if (this.start < KEPT_END) {
      this.text += part;
      this.start += part.length;
      return;
    }
    this.latest += part;
    if (this.latest.length < KEPT_END) return;
    this.left += this.end.length;
    this.end = this.latest;
    this.latest = '';
  }
  private close() {
    const left = this.left && `\\n[${(this.left / 1_000_000).toFixed(1)} MB not shown]\\n`;
    this.text += `${left || ''}${this.end}${this.latest}"`;
    this.quoted = false;
    this.start = 0;
    this.left = 0;
    this.end = '';
    this.latest = '';
  }
}
export class SseParser {
  private line = '';
  private event = '';
  private data: string[] = [];
  private id: string | undefined;
  private cr = false;
  private size = 0;
  private long: ShortenedJson | undefined;
  private lost = false;
  constructor(
    private emit: (frame: SseFrame) => void,
    private retry: (milliseconds: number) => void = () => {},
  ) {}
  push(chunk: string) {
    for (const char of chunk) {
      if (this.cr && char === '\n') {
        this.cr = false;
        continue;
      }
      this.cr = false;
      if (char === '\n' || char === '\r') {
        this.consumeLine();
        this.cr = char === '\r';
      } else if (this.long) this.long.push(char);
      else {
        this.line += char;
        this.size++;
        if (this.size > MAX_FRAME) {
          this.long = new ShortenedJson();
          for (const held of this.line) this.long.push(held);
        }
      }
    }
  }
  private consumeLine() {
    const line = this.long ? this.long.finish() : this.line;
    this.line = '';
    this.long = undefined;
    if (line === undefined) {
      this.lost = true;
      return;
    }
    if (!line) {
      if (this.data.length || this.id !== undefined || this.lost)
        // What could not be held leaves a hole, which the feed has an event of its own for. It keeps
        // its id, so the cursor moves past it and a reconnect does not replay it.
        this.emit({
          ...(this.lost
            ? { event: 'feed.gap', data: '{}' }
            : { event: this.event || 'message', data: this.data.join('\n') }),
          ...(this.id !== undefined ? { id: this.id } : {}),
        });
      this.event = '';
      this.data = [];
      this.id = undefined;
      this.size = 0;
      this.lost = false;
      return;
    }
    if (line.startsWith(':')) return;
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') this.event = value;
    else if (field === 'data') this.data.push(value);
    else if (field === 'id' && !value.includes('\0')) this.id = value;
    else if (
      field === 'retry' &&
      /^\d+$/.test(value) &&
      Number.isSafeInteger(Number(value)) &&
      Number(value) <= 2147483647
    )
      this.retry(Number(value));
  }
}
export type EventData = Record<string, unknown>;
export function record(value: unknown): value is EventData {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
/** Whether `value` lists positions of the log, as a rewind's `ranges` do. */
function positionRanges(value: unknown) {
  return (
    Array.isArray(value) &&
    value.every(
      (range) => record(range) && Number.isInteger(range.from) && Number.isInteger(range.through),
    )
  );
}
/**
 * Whether `item` is a tool result's item, in the shape history gives it: text, an image, a tool a
 * load made callable, or what Meka wrote into it, a note, an image's caption, or a large output's
 * opening with the scratchpad entry it is saved under.
 */
function resultItem(item: unknown) {
  if (!record(item)) return false;
  const text = (key: string) => typeof item[key] === 'string';
  switch (item.type) {
    case 'text':
      return text('text');
    case 'image':
      return text('media_type');
    case 'tool_reference':
      return text('tool_name');
    case 'harness_note':
      return text('note') && text('text');
    case 'image_caption':
      return text('caption');
    case 'large_output':
      return (
        text('scratchpad_entry') &&
        text('preview') &&
        Number.isSafeInteger(item.size_bytes) &&
        (item.size_bytes as number) >= 0
      );
    default:
      return false;
  }
}
export function string(data: EventData, key: string): string {
  return typeof data[key] === 'string' ? data[key] : '';
}
const required: Record<keyof EventPayloads, string[]> = {
  'turn.started': ['turn_id'],
  'turn.finished': ['turn_id'],
  'turn.failed': ['turn_id'],
  'turn.canceled': ['turn_id'],
  'message.appended': ['role'],
  'assistant_text.delta': ['text'],
  'thinking.delta': ['text'],
  'thinking.progress': [],
  'thinking.redacted': [],
  'tool_call.composing': ['id', 'name'],
  'tool_call.executing': ['id', 'name'],
  'tool_call.completed': ['id'],
  'tool_call.output_delta': ['id', 'chunk'],
  'approval.requested': ['request_id', 'tool_name'],
  'approval.resolved': ['request_id', 'outcome'],
  'elicitation.requested': ['request_id', 'server', 'kind', 'message'],
  'elicitation.resolved': ['request_id', 'outcome'],
  notice: ['text'],
  'inbox.delivered': [],
  'inbox.deferred': [],
  'inbox.failed': ['item_id'],
  'inbox.withdrawn': ['item_id'],
  'schedule.fired': ['schedule_id', 'item_id'],
  'session.updated': ['id', 'updated_at'],
  'conversation.rewound': [],
  'turn.nudged': ['kind', 'text'],
  'task.reported': ['text'],
  'feed.gap': [],
  'checklist.updated': [],
  'context.compacting': ['compaction_id'],
  'context.compacted': ['source'],
  'context.compaction_failed': ['compaction_id'],
  'context.measured': [],
  'tool_call.progress': ['id'],
};
export function parseEvent(
  frame: SseFrame,
): (EventPayloads[keyof EventPayloads] & EventData) | undefined {
  if (!Object.hasOwn(required, frame.event)) return undefined;
  const value: unknown = JSON.parse(frame.data);
  if (
    !record(value) ||
    !required[frame.event as keyof EventPayloads]?.every((key) => typeof value[key] === 'string')
  )
    throw new Error(`Invalid ${frame.event} event. Saved messages will be refreshed.`);
  if (
    frame.event === 'approval.requested' &&
    (typeof value.expires_in_seconds !== 'number' || !('input' in value))
  )
    throw new Error('Invalid approval event. Reconnect before submitting work.');
  if (
    frame.event === 'elicitation.requested' &&
    (typeof value.expires_in_seconds !== 'number' ||
      (value.kind === 'form'
        ? !record(value.schema)
        : value.kind !== 'url' || typeof value.url !== 'string'))
  )
    throw new Error('Invalid question event. Reconnect before submitting work.');
  if (frame.event === 'context.measured' && typeof value.used !== 'number')
    throw new Error('Invalid context event.');
  if (
    (frame.event === 'inbox.delivered' || frame.event === 'inbox.deferred') &&
    (!Array.isArray(value.item_ids) || !value.item_ids.every((id) => typeof id === 'string'))
  )
    throw new Error('Invalid delivery event.');
  if (
    frame.event === 'message.appended' &&
    (!Array.isArray(value.content) ||
      !value.content.every((block) => record(block) && typeof block.type === 'string'))
  )
    throw new Error('Invalid message event.');
  if (
    frame.event === 'task.reported' &&
    (!Array.isArray(value.task_ids) || !value.task_ids.every((id) => typeof id === 'string'))
  )
    throw new Error('Invalid background report event.');
  for (const key of [
    'expires_in_seconds',
    'progress',
    'total',
    'generation',
    'position',
    'turns',
    'used',
    'window',
    'occurrences',
  ])
    if (
      key in value &&
      (typeof value[key] !== 'number' || !Number.isFinite(value[key]) || value[key] < 0)
    )
      throw new Error('Invalid numeric stream field.');
  if (frame.event === 'tool_call.executing' && !('input' in value))
    throw new Error('Invalid tool arguments event.');
  if (
    frame.event === 'tool_call.completed' &&
    (typeof value.is_error !== 'boolean' ||
      !Array.isArray(value.content) ||
      !value.content.every(resultItem))
  )
    throw new Error('Invalid tool result event.');
  if (frame.event === 'context.compacted' && !Number.isInteger(value.generation))
    throw new Error('Invalid compaction event.');
  if (
    frame.event === 'conversation.rewound' &&
    (!Number.isInteger(value.position) || !positionRanges(value.ranges))
  )
    throw new Error('Invalid rewind event.');
  if (frame.event === 'tool_call.progress' && typeof value.progress !== 'number')
    throw new Error('Invalid progress event.');
  return value as EventPayloads[keyof EventPayloads] & EventData;
}
