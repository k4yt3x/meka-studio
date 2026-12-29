import type { GatewayClient } from '../api/gateway';

/** The most bytes a picture shown in place holds: it is read whole before it is drawn. */
export const MAX_PICTURE_BYTES = 20 * 1024 * 1024;

/** Where a file's contents are read from. */
export const RAW = '/api/files/raw';

/** A file as it stands, without what it holds. */
export interface FileNow {
  /** What the server calls the file as it is, which changes when the file does; empty if unknown. */
  version: string;
  /** How many bytes it holds. */
  size: number;
}

/** How the file `path` stands now; fails where it is not a file that can be read. */
export async function fileNow(
  gateway: GatewayClient,
  path: string,
  signal: AbortSignal,
): Promise<FileNow> {
  const response = await gateway.response('HEAD', RAW, { query: { path }, signal });
  return {
    version: response.headers.get('ETag') ?? '',
    size: Number(response.headers.get('Content-Length')),
  };
}

/**
 * What `response` holds, as a blob of the type it says it is, refused past `most` bytes: by the
 * length it states, before any of it is read, or by what it sends where it states none.
 */
export async function boundedBlob(response: Response, most: number): Promise<Blob> {
  const tooLarge = () => new Error('This holds more than is shown in place.');
  if (Number(response.headers.get('Content-Length')) > most) {
    await response.body?.cancel();
    throw tooLarge();
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = response.body?.getReader();
  let size = 0;
  for (let read = await reader?.read(); read && !read.done; read = await reader?.read()) {
    size += read.value.byteLength;
    if (size > most) {
      await reader?.cancel();
      throw tooLarge();
    }
    chunks.push(read.value);
  }
  return new Blob(chunks, { type: response.headers.get('Content-Type') ?? '' });
}

/** The picture the file `path` holds, to show in place. */
export async function readPicture(gateway: GatewayClient, path: string, signal: AbortSignal) {
  const response = await gateway.response('GET', RAW, { query: { path }, signal });
  return boundedBlob(response, MAX_PICTURE_BYTES);
}
