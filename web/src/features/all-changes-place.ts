/**
 * One of the things a view shows one under another: how far down the view's content it starts, and
 * how tall it is.
 */
export interface Extent {
  key: string;
  top: number;
  height: number;
}

/**
 * Where a reader is among such things: `offset` pixels into the one at `index` of `order`, the
 * keys the things had then, in their order.
 */
export interface Held {
  order: readonly string[];
  index: number;
  offset: number;
}

/**
 * Where the reader of a view scrolled `scrollTop` down `extents` is: in the last of them that
 * starts at or above the view's top edge, and how far into it; none with nothing shown.
 */
export function heldAt(
  extents: readonly Extent[],
  scrollTop: number,
): Pick<Held, 'index' | 'offset'> | undefined {
  if (!extents.length) return undefined;
  let low = 0;
  let high = extents.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (extents[middle]!.top <= scrollTop) low = middle;
    else high = middle - 1;
  }
  return { index: low, offset: Math.max(0, scrollTop - extents[low]!.top) };
}

/**
 * How far down `extents`, as they are now, a view is scrolled for its reader to be where `held`
 * says again: as far into the same thing, or at its end where it is now shorter than that; at the
 * top of the first thing after it that is still there, where it is gone; at the end, where those
 * are gone too. None with nothing shown.
 */
export function scrollFor(extents: readonly Extent[], held: Held): number | undefined {
  const last = extents.at(-1);
  if (!last) return undefined;
  const key = held.order[held.index];
  // Mostly the things are those they were, and the one held is where it was among them.
  const unmoved = extents[held.index];
  if (unmoved && unmoved.key === key) return unmoved.top + Math.min(held.offset, unmoved.height);
  const now = new Map(extents.map((extent) => [extent.key, extent]));
  const same = now.get(key ?? '');
  if (same) return same.top + Math.min(held.offset, same.height);
  for (let index = held.index + 1; index < held.order.length; index++) {
    const next = now.get(held.order[index]!);
    if (next) return next.top;
  }
  return last.top + last.height;
}

/**
 * Whether a view scrolled `was` down when it last said so, and `scrollTop` down now, was scrolled
 * there by the browser and not by its reader: to its end, `end` down, from past it, as what the
 * view shows grew shorter than it was scrolled.
 */
export function cutShort(was: number, scrollTop: number, end: number): boolean {
  return was > end + 1 && scrollTop >= end - 1;
}
