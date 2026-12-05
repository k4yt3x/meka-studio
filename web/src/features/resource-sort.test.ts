import { expect, it } from 'vitest';
import type { Schema } from '../api/client';
import { nextSort, sortEntries } from './resource-sort';

const memory = (
  name: string,
  priority: number,
  load: string,
  created_at = '2026-12-01T00:00:00Z',
): Schema['MemoryDetail'] =>
  ({
    name,
    priority,
    load,
    created_at,
    project: '',
    description: '',
    tags: [],
  }) as unknown as Schema['MemoryDetail'];
const names = (entries: readonly { name: string }[]) => entries.map((entry) => entry.name);

it('keeps Meka’s order among entries alike, either way round', () => {
  // As Meka lists them: by priority, then newest first.
  const listed = [
    memory('a', 0, 'inline'),
    memory('b', 1, 'index'),
    memory('c', 1, 'inline'),
    memory('d', 2, 'index'),
    memory('e', 3, 'search'),
  ];
  expect(names(sortEntries(listed, { column: 'load', descending: false }))).toEqual([
    'a',
    'c',
    'b',
    'd',
    'e',
  ]);
  expect(names(sortEntries(listed, { column: 'load', descending: true }))).toEqual([
    'e',
    'b',
    'd',
    'a',
    'c',
  ]);
  expect(sortEntries(listed, undefined)).toBe(listed);
});

it('puts a load Meka adds later last, and names by their numbers', () => {
  const listed = [memory('note-10', 0, 'later'), memory('note-2', 0, 'search')];
  expect(names(sortEntries(listed, { column: 'load', descending: false }))).toEqual([
    'note-2',
    'note-10',
  ]);
  expect(names(sortEntries(listed, { column: 'name', descending: false }))).toEqual([
    'note-2',
    'note-10',
  ]);
});

it('sorts by when a memory was recorded, oldest first', () => {
  const listed = [
    memory('new', 0, 'index', '2026-12-04T00:00:00Z'),
    memory('old', 0, 'index', '2026-10-01T00:00:00Z'),
  ];
  expect(names(sortEntries(listed, { column: 'recorded', descending: false }))).toEqual([
    'old',
    'new',
  ]);
});

it('moves a heading’s sort up, down, then back to Meka’s order', () => {
  const up = nextSort(undefined, 'name');
  expect(up).toEqual({ column: 'name', descending: false });
  const down = nextSort(up, 'name');
  expect(down).toEqual({ column: 'name', descending: true });
  expect(nextSort(down, 'name')).toBeUndefined();
  expect(nextSort(down, 'priority')).toEqual({ column: 'priority', descending: false });
});
