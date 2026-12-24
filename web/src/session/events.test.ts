import { expect, it } from 'vitest';
import { parseEvent, SseParser, type SseFrame } from './events';
it('parses every transport boundary, CRLF, multiline data and transient events without inheriting ids', () => {
  const input =
    ': heartbeat\r\nretry: 3000\r\n\r\nid: 12\nevent: notice\ndata: {"text":\ndata: "hello"}\n\nevent: tool_call.output_delta\ndata: {"id":"tool","chunk":"output"}\n\n';
  for (let boundary = 0; boundary <= input.length; boundary++) {
    const frames: SseFrame[] = [];
    const retries: number[] = [];
    const parser = new SseParser(
      (f) => frames.push(f),
      (n) => retries.push(n),
    );
    parser.push(input.slice(0, boundary));
    parser.push(input.slice(boundary));
    expect(frames).toHaveLength(2);
    expect(frames[0]?.id).toBe('12');
    expect(frames[1]?.id).toBeUndefined();
    expect(retries).toEqual([3000]);
    expect(parseEvent(frames[0]!)).toEqual({ text: 'hello' });
  }
});
it('rejects malformed approval payloads and ignores unknown events', () => {
  expect(() =>
    parseEvent({
      event: 'approval.requested',
      data: '{"request_id":"id","tool_name":"file_write"}',
    }),
  ).toThrow();
  expect(parseEvent({ event: 'future.event', data: '{}' })).toBeUndefined();
});

it('takes a question only with the form or the address it asks about', () => {
  const question = {
    request_id: 'q',
    server: 'github',
    message: 'Which repository?',
    expires_in_seconds: 60,
  };
  const form = { ...question, kind: 'form', schema: { type: 'object', properties: {} } };
  const url = { ...question, kind: 'url', url: 'https://example.com/authorize' };
  expect(parseEvent({ event: 'elicitation.requested', data: JSON.stringify(form) })).toEqual(form);
  expect(parseEvent({ event: 'elicitation.requested', data: JSON.stringify(url) })).toEqual(url);
  for (const broken of [
    { ...question, kind: 'form' },
    { ...question, kind: 'url' },
    { ...question, kind: 'other', url: 'https://example.com' },
    { ...form, expires_in_seconds: undefined },
  ])
    expect(() =>
      parseEvent({ event: 'elicitation.requested', data: JSON.stringify(broken) }),
    ).toThrow();
  expect(() => parseEvent({ event: 'context.measured', data: '{"window":1000}' })).toThrow();
  expect(parseEvent({ event: 'context.measured', data: '{"used":10}' })).toEqual({ used: 10 });
});

it('takes a background report only with the tasks it names', () => {
  const report = { task_ids: ['7f3a1c22-0000-4000-8000-000000000000'], text: 'ok' };
  expect(parseEvent({ event: 'task.reported', data: JSON.stringify(report) })).toEqual(report);
  expect(() =>
    parseEvent({ event: 'task.reported', data: '{"task_ids":[1],"text":"ok"}' }),
  ).toThrow();
  expect(() => parseEvent({ event: 'task.reported', data: '{"text":"ok"}' })).toThrow();
});

it('takes a tool result that loads deferred tools by reference, but only by name', () => {
  const completed = {
    id: 'toolu_1',
    is_error: false,
    content: [{ type: 'tool_reference', tool_name: 'mcp__docs__search' }],
  };
  expect(parseEvent({ event: 'tool_call.completed', data: JSON.stringify(completed) })).toEqual(
    completed,
  );
  expect(() =>
    parseEvent({
      event: 'tool_call.completed',
      data: '{"id":"toolu_1","is_error":false,"content":[{"type":"tool_reference"}]}',
    }),
  ).toThrow('Invalid tool result event.');
});

it('takes a tool result in the shapes history gives its items, and in no other', () => {
  const completed = {
    id: 'toolu_1',
    is_error: false,
    content: [
      { type: 'image_caption', caption: 'Image: /srv/a.png' },
      { type: 'image', media_type: 'image/png', hash: 'bc09' },
      { type: 'harness_note', note: 'Saved.', text: '[Meka] Saved.' },
      { type: 'large_output', scratchpad_entry: 'out', size_bytes: 389_094, preview: 'head' },
    ],
  };
  expect(parseEvent({ event: 'tool_call.completed', data: JSON.stringify(completed) })).toEqual(
    completed,
  );
  for (const item of [
    { type: 'large_output', scratchpad_entry: 'out', preview: 'head' },
    { type: 'large_output', scratchpad_entry: 'out', size_bytes: -1, preview: 'head' },
    { type: 'harness_note', note: 'Saved.' },
    { type: 'image_caption' },
    { type: 'later', text: 'x' },
  ])
    expect(() =>
      parseEvent({
        event: 'tool_call.completed',
        data: JSON.stringify({ ...completed, content: [item] }),
      }),
    ).toThrow('Invalid tool result event.');
});

it('takes a turn’s opening only with typed blocks, and a deferral only with its items', () => {
  const opening = { turn_id: 't', role: 'user', content: [{ type: 'text', text: 'Hello.' }] };
  expect(parseEvent({ event: 'message.appended', data: JSON.stringify(opening) })).toEqual(opening);
  expect(() =>
    parseEvent({ event: 'message.appended', data: '{"role":"user","content":[{"text":"Hi"}]}' }),
  ).toThrow('Invalid message event.');
  expect(() => parseEvent({ event: 'message.appended', data: '{"content":[]}' })).toThrow();
  const deferral = {
    item_ids: ['item'],
    not_before: '2026-10-18T15:00:00Z',
    error: { title: 'Provider unavailable' },
  };
  expect(parseEvent({ event: 'inbox.deferred', data: JSON.stringify(deferral) })).toEqual(deferral);
  expect(() => parseEvent({ event: 'inbox.deferred', data: '{"not_before":"soon"}' })).toThrow(
    'Invalid delivery event.',
  );
});

it('does not treat inherited object names as registered event types', () => {
  expect(parseEvent({ event: 'constructor', data: '{}' })).toBeUndefined();
  expect(parseEvent({ event: '__proto__', data: '{}' })).toBeUndefined();
});

/** The frames of `input`, fed `size` characters at a time. */
function framesOf(input: string, size = input.length) {
  const frames: SseFrame[] = [];
  const parser = new SseParser((frame) => frames.push(frame));
  for (let offset = 0; offset < input.length; offset += size)
    parser.push(input.slice(offset, offset + size));
  return frames;
}
/** Text past what a frame may hold, of characters JSON escapes and of what looks like its syntax. */
const large = (unit: string) => unit.repeat(Math.ceil(2_200_000 / unit.length));

it.each([
  ['tool_call.output_delta', (text: string) => ({ id: 'call', chunk: text, turn_id: 't' })],
  ['assistant_text.delta', (text: string) => ({ text, turn_id: 't' })],
  [
    'tool_call.completed',
    (text: string) => ({
      id: 'call',
      is_error: false,
      content: [{ type: 'text', text }],
      change: { path: 'a.json', old: text, new: 'short' },
      turn_id: 't',
    }),
  ],
])('keeps an oversized %s, its long strings cut to their ends', (event, payload) => {
  for (const unit of ['x', 'a "quoted" \\ ]}\n', '\u0001\\" ', 'é😀,":{']) {
    const text = large(unit);
    const sent = JSON.stringify(payload(text));
    const input = `id: 7\nevent: ${event}\ndata: ${sent}\n\nid: 8\nevent: notice\ndata: {"text":"after"}\n\n`;
    const frames = framesOf(input, 65_537);
    expect(frames.map((frame) => [frame.id, frame.event])).toEqual([
      ['7', event],
      ['8', 'notice'],
    ]);
    const kept = frames[0]!.data;
    expect(kept.length).toBeLessThan(500_000);
    const cut = /^([^]*)\n\[(\d+\.\d) MB not shown\]\n([^]*)$/;
    let shortened = 0;
    // As it was but for the text, which has its own start and end.
    const read = JSON.parse(kept, (_, value: unknown) => {
      const [, start, , end] = (typeof value === 'string' && cut.exec(value)) || [];
      if (start === undefined || end === undefined) return value;
      shortened++;
      expect(start.length).toBeGreaterThan(5000);
      expect(end.length).toBeGreaterThan(5000);
      return text.startsWith(start) && text.endsWith(end) ? text : 'mangled';
    }) as unknown;
    expect(shortened).toBeGreaterThan(0);
    expect(read).toEqual(payload(text));
    expect(parseEvent(frames[0]!)).toBeDefined();
  }
});

it('leaves a short string beside a long one as it is', () => {
  const content = [{ type: 'text', text: 'Edited lockfile.json: replaced 1 occurrence ]}' }];
  const sent = {
    id: 'call',
    is_error: false,
    content,
    change: { old: large('y'), new: large('z') },
  };
  const [frame] = framesOf(`event: tool_call.completed\ndata: ${JSON.stringify(sent)}\n\n`);
  expect(parseEvent(frame!)).toMatchObject({ id: 'call', is_error: false, content });
});

it('says the feed has a gap where an event is too large whatever its strings', () => {
  const items = Array.from({ length: 300_000 }, (_, index) => index + 1_000_000);
  const input = `id: 3\nevent: checklist.updated\ndata: ${JSON.stringify({ items })}\n\nid: 4\nevent: notice\ndata: {"text":"after"}\n\n`;
  expect(framesOf(input, 65_536)).toEqual([
    { id: '3', event: 'feed.gap', data: '{}' },
    { id: '4', event: 'notice', data: '{"text":"after"}' },
  ]);
});

it('keeps fields that follow an oversized data line', () => {
  const frames: SseFrame[] = [];
  const parser = new SseParser((frame) => frames.push(frame));
  const text = 'q'.repeat(2_100_000);
  parser.push(
    `event: tool_call.completed\ndata: {"id":"tool","is_error":false,"content":[{"type":"text","text":"${text}"}],"turn_id":"t"}\nid: 9\n\n`,
  );
  expect(frames).toHaveLength(1);
  expect(frames[0]?.id).toBe('9');
  expect(parseEvent(frames[0]!)).toMatchObject({ id: 'tool', turn_id: 't' });
});
