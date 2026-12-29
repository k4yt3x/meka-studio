import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { blobUrlResource } from './blob-url';

let made: string[];
let revoked: string[];
beforeEach(() => {
  vi.useFakeTimers();
  made = [];
  revoked = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
    made.push(`blob:${made.length + 1}`);
    return made.at(-1)!;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => void revoked.push(url));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('gives everything showing a blob one address, let go once the last is done with it', () => {
  const blob = new Blob(['a']);
  const first = blobUrlResource(blob);
  expect(first.getSnapshot()).toBeUndefined();
  const leaveFirst = first.subscribe(() => {});
  const second = blobUrlResource(blob);
  // The second has the address at once, before it subscribes.
  expect(second.getSnapshot()).toBe('blob:1');
  const leaveSecond = second.subscribe(() => {});
  leaveFirst();
  vi.advanceTimersByTime(60_000);
  expect(revoked).toEqual([]);
  leaveSecond();
  vi.advanceTimersByTime(60_000);
  expect(revoked).toEqual(['blob:1']);
  expect(made).toEqual(['blob:1']);
});

it('keeps the address a while past its last use, for what shows the blob again at once', () => {
  const blob = new Blob(['a']);
  const leave = blobUrlResource(blob).subscribe(() => {});
  leave();
  vi.advanceTimersByTime(5_000);
  const again = blobUrlResource(blob);
  expect(again.getSnapshot()).toBe('blob:1');
  const leaveAgain = again.subscribe(() => {});
  // Taken up again, it is not let go when the first one's time is up.
  vi.advanceTimersByTime(60_000);
  expect(revoked).toEqual([]);
  expect(again.getSnapshot()).toBe('blob:1');
  leaveAgain();
  vi.advanceTimersByTime(60_000);
  expect(revoked).toEqual(['blob:1']);
  // Let go, the blob gets a new address when it is next shown.
  const later = blobUrlResource(blob);
  expect(later.getSnapshot()).toBeUndefined();
  let told = 0;
  later.subscribe(() => told++);
  expect(later.getSnapshot()).toBe('blob:2');
  expect(told).toBe(1);
});
