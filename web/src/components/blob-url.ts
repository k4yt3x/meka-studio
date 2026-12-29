import { useMemo, useSyncExternalStore } from 'react';

/**
 * How long a blob's address outlives the last thing shown by it. A row drawn again at once, as a
 * reply is when its turn ends and it is read from the history, then shows its picture as it was,
 * where a new address would have the browser read and draw it again.
 */
const LINGER = 10_000;

interface Held {
  url: string;
  users: number;
  timer?: ReturnType<typeof setTimeout>;
}
const held = new WeakMap<Blob, Held>();

/** The address of `blob`, made for the first to subscribe and held for all who do. */
export function blobUrlResource(blob: Blob | undefined) {
  return {
    getSnapshot: () => (blob ? held.get(blob)?.url : undefined),
    subscribe: (changed: () => void) => {
      if (!blob) return () => {};
      let entry = held.get(blob);
      if (!entry) {
        entry = { url: URL.createObjectURL(blob), users: 0 };
        held.set(blob, entry);
      }
      const kept = entry;
      clearTimeout(kept.timer);
      kept.users++;
      changed();
      return () => {
        kept.users--;
        if (kept.users) return;
        kept.timer = setTimeout(() => {
          URL.revokeObjectURL(kept.url);
          held.delete(blob);
        }, LINGER);
      };
    },
  };
}

/** The address of `blob` for as long as React subscribes to it, and a little past the last. */
export function useBlobUrl(blob: Blob | undefined) {
  const resource = useMemo(() => blobUrlResource(blob), [blob]);
  return useSyncExternalStore(resource.subscribe, resource.getSnapshot, () => undefined);
}
