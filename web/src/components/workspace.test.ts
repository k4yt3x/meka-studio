import { expect, it } from 'vitest';
import { mentionLines } from './workspace';

it('adds a file’s lines to a message after its path, quoted whole when it holds white space', () => {
  expect(mentionLines('/work/src/a.rs', { line: 10 })).toBe('/work/src/a.rs:10');
  expect(mentionLines('/work/src/a.rs', { line: 10, end: 20 })).toBe('/work/src/a.rs:10-20');
  expect(mentionLines('/work/src/a.rs', { line: 10, end: 10 })).toBe('/work/src/a.rs:10');
  expect(mentionLines('/work/my notes.md', { line: 3, end: 5 })).toBe('`/work/my notes.md:3-5`');
});
