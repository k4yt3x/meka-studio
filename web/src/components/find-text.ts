/**
 * What `query` looks for, whatever its letters' case: its text as written or, with `regex`, a
 * regular expression, whose `^` and `$` are a line's. Undefined for one this browser cannot read.
 */
export function patternOf(query: string, regex: boolean): RegExp | undefined {
  try {
    return new RegExp(regex ? query : query.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), 'gimu');
  } catch {
    return undefined;
  }
}

/**
 * Where `pattern`, a global one, is in `text`: each match's start and end, in UTF-16 code units, at
 * most `limit` of them, none overlapping and none empty.
 */
export function matchesIn(text: string, pattern: RegExp, limit: number): [number, number][] {
  const found: [number, number][] = [];
  for (const match of text.matchAll(pattern)) {
    if (found.length >= limit) break;
    if (match[0]) found.push([match.index, match.index + match[0].length]);
  }
  return found;
}

/** The index, in `starts`, ascending, of the last that is at or before `offset`. */
export function pieceAt(starts: readonly number[], offset: number) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle]! <= offset) low = middle;
    else high = middle - 1;
  }
  return low;
}
