/** The shortest ending kept whole: long enough to tell apart names that share a prefix. */
const TAIL = 6;

/**
 * A name split before its last part of at least six characters that follows a `-`, `_`, `.`, `/`
 * or space, so the head can be cut while the tail stays; a name with no such part is all head.
 */
export function splitName(name: string): [head: string, tail: string] {
  for (let index = name.length - TAIL - 1; index > 0; index--) {
    if (/[-_./ ]/.test(name[index] ?? '')) return [name.slice(0, index + 1), name.slice(index + 1)];
  }
  return [name, ''];
}
