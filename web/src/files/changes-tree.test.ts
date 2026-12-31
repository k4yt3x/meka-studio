import { expect, it } from 'vitest';
import type { Gateway } from '../api/gateway';
import { changeKey, changeRows, changesListed, pathspecsOf, stagedOf } from './changes-tree';

const change = (
  path: string,
  kind: Gateway['ChangeKind'] = 'modified',
  staged: Gateway['Staged'] = 'none',
  from?: string,
): Gateway['Change'] => ({ path, kind, from: from ?? null, submodule: false, staged });

const shown = (rows: ReturnType<typeof changeRows>) =>
  rows.map(
    (row) => `${'  '.repeat(row.depth)}${row.kind === 'folder' ? `${row.name}/` : row.name}`,
  );

const changes = [
  change('crates/meka-studio/src/git.rs'),
  change('crates/meka-studio/src/api/git.rs'),
  change('docs/usage.md'),
  change('README.md'),
  change('fresh/', 'untracked'),
  change('build/', 'ignored'),
  change('a10.txt', 'untracked'),
  change('a9.txt', 'untracked'),
];

it('lists changes under their folders, a folder holding one folder alone as one with it', () => {
  expect(shown(changeRows(changes, { tree: true, closed: new Set() }))).toEqual([
    'crates/meka-studio/src/',
    '  api/',
    '    git.rs',
    '  git.rs',
    'docs/',
    '  usage.md',
    'fresh',
    'a9.txt',
    'a10.txt',
    'README.md',
  ]);
  const folder = changeRows(changes, { tree: true, closed: new Set() })[0];
  expect(folder).toMatchObject({ kind: 'folder', path: 'crates/meka-studio/src' });
  expect(folder?.kind === 'folder' && folder.changes.length).toBe(2);
});

it('leaves out what a closed folder holds', () => {
  expect(
    shown(changeRows(changes, { tree: true, closed: new Set(['crates/meka-studio/src']) })),
  ).toEqual([
    'crates/meka-studio/src/',
    'docs/',
    '  usage.md',
    'fresh',
    'a9.txt',
    'a10.txt',
    'README.md',
  ]);
});

it('lists changes flat by name, then by folder', () => {
  const rows = changeRows(changes, { tree: false, closed: new Set() });
  expect(rows.map((row) => row.kind === 'change' && `${row.name} ${row.folder}`)).toEqual([
    'a9.txt ',
    'a10.txt ',
    'fresh ',
    'git.rs crates/meka-studio/src',
    'git.rs crates/meka-studio/src/api',
    'README.md ',
    'usage.md docs',
  ]);
});

it('lists every change in the order of its rows, whatever folders are closed, without the folders', () => {
  const paths = (tree: boolean) => changesListed(changes, tree).map((row) => row.change.path);
  expect(paths(true)).toEqual([
    'crates/meka-studio/src/api/git.rs',
    'crates/meka-studio/src/git.rs',
    'docs/usage.md',
    'fresh/',
    'a9.txt',
    'a10.txt',
    'README.md',
  ]);
  expect(paths(false)).toEqual([
    'a9.txt',
    'a10.txt',
    'fresh/',
    'crates/meka-studio/src/git.rs',
    'crates/meka-studio/src/api/git.rs',
    'README.md',
    'docs/usage.md',
  ]);
});

it('says how much of several changes is staged, and stages a rename with where it was', () => {
  expect(stagedOf([change('a', 'modified', 'all'), change('b', 'added', 'all')])).toBe('all');
  expect(stagedOf([change('a'), change('b', 'modified', 'all')])).toBe('some');
  expect(stagedOf([change('a'), change('b', 'modified', 'some')])).toBe('some');
  expect(stagedOf([change('a'), change('b')])).toBe('none');
  expect(
    pathspecsOf([change('new.rs', 'renamed', 'all', 'old.rs'), change('fresh/', 'untracked')]),
  ).toEqual(['new.rs', 'old.rs', 'fresh/']);
});

it('tells a change by its path as staging changes its kind, and a deletion from a new file there', () => {
  expect(changeKey(change('src/a.ts', 'added', 'all'))).toBe(
    changeKey(change('src/a.ts', 'untracked')),
  );
  expect(changeKey(change('src/a.ts', 'modified'))).toBe(
    changeKey(change('src/a.ts', 'conflicted')),
  );
  expect(changeKey(change('src/a.ts', 'deleted', 'all'))).not.toBe(
    changeKey(change('src/a.ts', 'untracked')),
  );
});
