import { EditorState } from '@codemirror/state';
import { expect, it } from 'vitest';
import { comparison, lineCounts } from './codemirror-compare';

const line = (n: number) => `    let value_${n} = compute(${n}, "${'x'.repeat(n % 17)}");`;
const before = Array.from({ length: 2000 }, (_, index) => line(index + 1));

/** `before` with each of the lines `places` changed and one added after it. */
const changedAt = (places: number[]) =>
  before.flatMap((text, index) =>
    places.includes(index + 1) ? [`${text} // changed`, '    extra();'] : [text],
  );

const counts = (original: string, doc: string) =>
  lineCounts(EditorState.create({ doc, extensions: [comparison(original)] }));

it('counts only the lines that differ in a long file changed in several places', () => {
  const places = [10, 500, 1000, 1500, 1990];
  expect(counts(before.join('\n'), changedAt(places).join('\n'))).toEqual([10, 5]);
});
