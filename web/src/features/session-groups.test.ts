import { expect, it } from 'vitest';
import {
  PINNED,
  UNPROJECTED,
  fittingFirst,
  foldAll,
  groupName,
  groupOf,
  hideGroups,
  projectGroup,
  sessionGroups,
} from './session-groups';

it('lists the pinned first, then each project with sessions by name, then those on none', () => {
  const groups = sessionGroups(
    [
      { name: 'web', sessions: 2 },
      { name: 'Api', sessions: 1 },
      { name: 'empty', sessions: 0 },
    ],
    [{ project: '' }],
    true,
  );
  expect(groups.map(groupName)).toEqual(['Pinned', 'Api', 'web', 'No project']);
  expect(groups.map((group) => group.count)).toEqual([undefined, 1, 2, undefined]);
});

it('counts a project’s pinned sessions with the pinned, dropping a project of only those', () => {
  const groups = sessionGroups(
    [
      { name: 'web', sessions: 3 },
      { name: 'docs', sessions: 1 },
    ],
    [{ project: 'web' }, { project: 'docs' }],
    false,
  );
  expect(groups).toEqual([PINNED, { key: 'project:web', project: 'web', count: 2 }]);
});

it('leaves out the pinned and those on none when there are none', () => {
  expect(sessionGroups([{ name: 'web', sessions: 1 }], [], false).map(groupName)).toEqual(['web']);
});

it('puts a session in its group by its pin, then its project', () => {
  expect(groupOf({ pinned_at: '2026-11-02T00:00:00Z', project: 'web' })).toBe(PINNED.key);
  expect(groupOf({ project: 'web' })).toBe('project:web');
  expect(groupOf({ project: '' })).toBe(UNPROJECTED.key);
  expect(projectGroup('')).toBe(UNPROJECTED);
});

it('sets the hidden projects apart in order, never the pinned or those on none', () => {
  const groups = [
    PINNED,
    projectGroup('api'),
    projectGroup('web'),
    projectGroup('docs'),
    UNPROJECTED,
  ];
  const { listed, hidden } = hideGroups(groups, ['docs', 'api', 'Web', '']);
  expect(listed.map(groupName)).toEqual(['Pinned', 'web', 'No project']);
  expect(hidden.map(groupName)).toEqual(['api', 'docs']);
});

it('folds or unfolds every group given, but the pinned, leaving the others as they were', () => {
  const listed = [PINNED, projectGroup('web'), UNPROJECTED];
  const all = foldAll(['project:old'], listed, true);
  expect([...all].sort()).toEqual(['none', 'project:old', 'project:web']);
  expect(foldAll(all, listed, false)).toEqual(['project:old']);
});

const room = { height: 1000, row: 30, heading: 40, more: 20 };
const open = (...counts: number[]) => counts.map((count) => ({ count, folded: false }));

it('lists in every group as many as fit, the same number, with Show more where some are left', () => {
  // 13 each: 4 headings, 1 + 1 + 12 + 13 rows and one Show more come to 990 of 1000.
  expect(fittingFirst(open(1, 1, 12, 30), 0, room)).toBe(13);
  expect(fittingFirst(open(1, 1, 12, 30), 100, room)).toBe(10);
  expect(fittingFirst(open(1, 8), 0, room)).toBe(8);
});

it('counts a folded group by its heading, and one of unknown size by the room', () => {
  expect(fittingFirst([{ count: 50, folded: true }, ...open(8)], 0, { ...room, height: 320 })).toBe(
    8,
  );
  // 40 + 11 rows + Show more is 390 of 400.
  expect(fittingFirst(open(Infinity), 0, { ...room, height: 400 })).toBe(11);
});

it('never lists fewer than five, however little room there is', () => {
  expect(fittingFirst(open(1, 2), 0, room)).toBe(5);
  expect(fittingFirst(open(30), 0, { ...room, height: 100 })).toBe(5);
});
