import { expect, it } from 'vitest';
import { cutShort, heldAt, scrollFor, type Extent, type Held } from './all-changes-place';

/** Things of the heights given, one under another, by their keys. */
const stack = (heights: Record<string, number>): Extent[] => {
  let top = 0;
  return Object.entries(heights).map(([key, height]) => {
    const extent = { key, top, height };
    top += height;
    return extent;
  });
};

const files = stack({ a: 100, b: 300, c: 50, d: 400 });
const held = (index: number, offset: number): Held => ({
  order: files.map((file) => file.key),
  index,
  offset,
});

it('finds the reader in the last thing that starts at or above the top of the view', () => {
  expect(heldAt(files, 0)).toEqual({ index: 0, offset: 0 });
  expect(heldAt(files, 99)).toEqual({ index: 0, offset: 99 });
  expect(heldAt(files, 100)).toEqual({ index: 1, offset: 0 });
  expect(heldAt(files, 420)).toEqual({ index: 2, offset: 20 });
  expect(heldAt(files, 5000)).toEqual({ index: 3, offset: 4550 });
  expect(heldAt([], 10)).toBeUndefined();
});

it('scrolls as far into the same thing, whatever those above it have become', () => {
  expect(scrollFor(files, held(2, 20))).toBe(420);
  expect(scrollFor(stack({ a: 900, b: 5, c: 50, d: 400 }), held(2, 20))).toBe(925);
  // One above it gone: it is no longer where it was among them.
  expect(scrollFor(stack({ b: 300, c: 50, d: 400 }), held(2, 20))).toBe(320);
  expect(scrollFor(stack({ n: 70, m: 30, a: 100, b: 300, c: 50 }), held(2, 20))).toBe(520);
});

it('stops at the end of a thing now shorter than the reader was into it', () => {
  expect(scrollFor(stack({ a: 100, b: 40, c: 50, d: 400 }), held(1, 250))).toBe(140);
});

it('goes to the first thing after one that is gone, or the end where those are gone too', () => {
  expect(scrollFor(stack({ a: 100, c: 50, d: 400 }), held(1, 250))).toBe(100);
  expect(scrollFor(stack({ a: 100, d: 400 }), held(1, 250))).toBe(100);
  expect(scrollFor(stack({ a: 100 }), held(1, 250))).toBe(100);
  expect(scrollFor([], held(1, 250))).toBeUndefined();
});

it('takes a view found at its end, from past it, for scrolled there by the browser', () => {
  // What it shows grew shorter than it was scrolled.
  expect(cutShort(5000, 1573, 1573)).toBe(true);
  // Its reader scrolled down to the end, or up from it.
  expect(cutShort(900, 1573, 1573)).toBe(false);
  expect(cutShort(1573, 300, 1573)).toBe(false);
  // Scrolled from past the end to before it, the reader did that.
  expect(cutShort(5000, 300, 1573)).toBe(false);
});
