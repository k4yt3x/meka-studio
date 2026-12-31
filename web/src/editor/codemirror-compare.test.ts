import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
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
  lineCounts(EditorState.create({ doc, extensions: [comparison(original, false)] }));

it('counts only the lines that differ in a long file changed in several places', () => {
  const places = [10, 500, 1000, 1500, 1990];
  expect(counts(before.join('\n'), changedAt(places).join('\n'))).toEqual([10, 5]);
});

/** How many lines of `doc`, compared with `original`, are folded away. */
function folded(original: string, doc: string, unchanged: boolean) {
  const state = EditorState.create({ doc, extensions: [comparison(original, unchanged)] });
  let lines = 0;
  for (const decorations of state.facet(EditorView.decorations)) {
    if (typeof decorations === 'function') continue;
    // What is taken out shows at a point; only what is folded away stands for text.
    for (let each = decorations.iter(); each.value; each.next())
      if (each.to > each.from)
        lines += state.doc.lineAt(each.to).number - state.doc.lineAt(each.from).number + 1;
  }
  return lines;
}

it('folds the long stretches the same away, unless they are to show', () => {
  const doc = changedAt([1000]).join('\n');
  // All but the lines changed and three to either side of them.
  expect(folded(before.join('\n'), doc, false)).toBe(2001 - 8);
  expect(folded(before.join('\n'), doc, true)).toBe(0);
});
