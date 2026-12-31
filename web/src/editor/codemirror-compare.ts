import { getChunks, getOriginalDoc, unifiedMergeView } from '@codemirror/merge';
import type { EditorState, Extension, Text } from '@codemirror/state';

/**
 * What makes a document a comparison with `original`: what was taken out shows above what came
 * in, and long stretches the same are folded away unless `unchanged` has them show.
 */
export function comparison(original: string, unchanged: boolean): Extension {
  return unifiedMergeView({
    original: original.replaceAll('\r\n', '\n'),
    mergeControls: false,
    ...(!unchanged && { collapseUnchanged: {} }),
    // The library's own setting gives up on an exact diff past a few thousand characters and then
    // takes all between a long file's first change and its last for changed, which suits a
    // document diffed at each keystroke. This one is diffed once, so exactly, for up to a second.
    diffConfig: { timeout: 1000 },
  });
}

/** How many lines the document of `state`, a comparison's, adds and removes. */
export function lineCounts(state: EditorState): [number, number] {
  const before = getOriginalDoc(state);
  const lines = (doc: Text, from: number, to: number) =>
    to > from ? doc.lineAt(Math.min(to - 1, doc.length)).number - doc.lineAt(from).number + 1 : 0;
  let added = 0;
  let removed = 0;
  for (const chunk of getChunks(state)?.chunks ?? []) {
    added += lines(state.doc, chunk.fromB, chunk.toB);
    removed += lines(before, chunk.fromA, chunk.toA);
  }
  return [added, removed];
}
