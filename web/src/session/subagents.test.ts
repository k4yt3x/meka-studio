import { expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from '../api/client';
import { runningCall } from './subagents';

const encoder = new TextEncoder();
const frame = (event: string, data: unknown) =>
  encoder.encode(`id: 1\nevent: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
/** A feed that has sent `frames` and stays open. */
function feed(frames: Uint8Array[], close = false) {
  const canceled = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const sent of frames) controller.enqueue(sent);
      if (close) controller.close();
    },
    cancel: canceled,
  });
  const api = new ApiClient('https://example.org');
  const stream = vi
    .spyOn(api, 'stream')
    .mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }));
  return { api, stream, canceled };
}
const never = new AbortController().signal;

it('reads which call a sub-agent runs for, then lets its feed go', async () => {
  const opening = frame('turn.started', { turn_id: 'run', source: 'parent', tool_call_id: 'call' });
  const { api, stream, canceled } = feed([
    frame('session.updated', { id: 'worker' }),
    // Split, as a network may.
    opening.slice(0, 20),
    opening.slice(20),
    frame('assistant_text.delta', { turn_id: 'run', text: 'Working.' }),
  ]);
  expect(await runningCall(api, 'worker', never)).toBe('call');
  expect(canceled).toHaveBeenCalledOnce();
  // Read, never attended.
  expect(stream.mock.calls[0]?.slice(0, 3)).toEqual([
    '/v1/sessions/worker/feed',
    undefined,
    undefined,
  ]);
  expect(stream.mock.calls[0]?.[3].aborted).toBe(true);
});

it('answers that no call is known when the feed does not say', async () => {
  expect(await runningCall(feed([], true).api, 'worker', never)).toBeNull();
  const unnamed = feed([frame('turn.started', { turn_id: 'run', source: 'parent' })]);
  expect(await runningCall(unnamed.api, 'worker', never)).toBeNull();
  const gone = feed([]);
  gone.stream.mockRejectedValue(new ApiError(409, { title: 'Sub-agent not running' }));
  await expect(runningCall(gone.api, 'worker', never)).rejects.toMatchObject({ status: 409 });
});
