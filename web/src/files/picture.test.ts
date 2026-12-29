import { expect, it } from 'vitest';
import { boundedBlob } from './picture';

/** A response that sends `pieces` one at a time, noting how many it was asked for. */
function streamed(pieces: string[], headers: Record<string, string> = {}) {
  const sent = { pieces: 0, canceled: false };
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        const piece = pieces[sent.pieces];
        if (piece === undefined) return controller.close();
        sent.pieces++;
        controller.enqueue(new TextEncoder().encode(piece));
      },
      cancel() {
        sent.canceled = true;
      },
    },
    // Nothing is read ahead of what is asked for.
    { highWaterMark: 0 },
  );
  return { response: new Response(body, { headers }), sent };
}

it('reads a response within the bound whole, as the type it says it is', async () => {
  const { response } = streamed(['abc', 'def'], { 'Content-Type': 'image/png' });
  const blob = await boundedBlob(response, 6);
  expect(blob.type).toBe('image/png');
  expect(await blob.text()).toBe('abcdef');
});

it('refuses a response that states more than the bound before reading any of it', async () => {
  const { response, sent } = streamed(['abc'], { 'Content-Length': '7' });
  await expect(boundedBlob(response, 6)).rejects.toThrow('more than is shown');
  expect(sent).toEqual({ pieces: 0, canceled: true });
});

it('stops reading a response that states no length once it has sent more than the bound', async () => {
  const { response, sent } = streamed(['abc', 'def', 'g', 'never', 'read']);
  await expect(boundedBlob(response, 6)).rejects.toThrow('more than is shown');
  expect(sent).toEqual({ pieces: 3, canceled: true });
  // One that understates its length is held to what it sends.
  const lying = streamed(['abcd', 'efgh'], { 'Content-Length': '2' });
  await expect(boundedBlob(lying.response, 6)).rejects.toThrow('more than is shown');
});
