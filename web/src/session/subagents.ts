import { queryOptions } from '@tanstack/react-query';
import { sessionPath, type ApiClient } from '../api/client';
import type { Connection } from '../connections/storage';
import { SseParser } from './events';

/**
 * The call in its parent that the running sub-agent `id` runs for, or null when its feed does not
 * say. The feed opens with it, and no more is read: the rest is all Meka holds of what the
 * sub-agent has done, which can run to megabytes.
 */
export async function runningCall(api: ApiClient, id: string, signal: AbortSignal) {
  const read = new AbortController();
  const response = await api.stream(
    sessionPath(id) + '/feed',
    undefined,
    undefined,
    AbortSignal.any([signal, read.signal]),
  );
  let call: string | null | undefined;
  const parser = new SseParser(({ event, data }) => {
    if (event !== 'turn.started' || call !== undefined) return;
    const { tool_call_id } = JSON.parse(data) as { tool_call_id?: unknown };
    call = typeof tool_call_id === 'string' ? tool_call_id : null;
  });
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  try {
    while (reader && call === undefined) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
  } finally {
    await reader?.cancel().catch(() => {});
    read.abort();
  }
  return call ?? null;
}
/** {@link runningCall}, read once: a later run is a follow-up, whose call names its sub-agent. */
export function runningCallQuery(
  api: ApiClient | undefined,
  connection: Connection | undefined,
  id: string,
) {
  return queryOptions({
    queryKey: [connection?.id, connection?.authority, 'running-call', id],
    queryFn: ({ signal }) => {
      if (!api) throw new Error('Connect first.');
      return runningCall(api, id, signal);
    },
    enabled: Boolean(api),
    staleTime: Infinity,
    retry: false,
  });
}
