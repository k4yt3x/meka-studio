import type { Schema } from '../api/client';
import type { Gateway } from '../api/gateway';
import { isRoot, isWindows, within } from '../files/paths';
import { compareNames, isFolder } from '../files/tree-model';

type Entry = Gateway['Entry'];

const driveRoot = /^[A-Za-z]:[\\/]$/;
const homeStart = /^~(?:[\\/]|$)/;

function trimSeparators(path: string) {
  const trimmed = path.trim();
  if (trimmed.length <= 1 || driveRoot.test(trimmed)) return trimmed;
  return trimmed.replace(/[\\/]+$/, '') || trimmed.slice(0, 1);
}

/** Distinct working directories of the given sessions, most recently updated first. */
export function recentDirectories(
  sessions: Pick<Schema['SessionResponse'], 'working_directory' | 'updated_at'>[],
  limit = 6,
) {
  const time = (value: string) => Date.parse(value) || 0;
  const directories = new Set<string>();
  // Array.prototype.sort is stable, so equal timestamps keep the server's order.
  for (const session of [...sessions].sort((a, b) => time(b.updated_at) - time(a.updated_at))) {
    const path = session.working_directory ? trimSeparators(session.working_directory) : '';
    if (path) directories.add(path);
    if (directories.size >= limit) break;
  }
  return [...directories];
}

/** Splits a server path into its final component and the directory containing it. */
export function directoryLabel(path: string) {
  const trimmed = trimSeparators(path);
  if (trimmed.length <= 1 || driveRoot.test(trimmed)) return { name: trimmed, parent: '' };
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (index < 0) return { name: trimmed, parent: '' };
  return {
    name: trimmed.slice(index + 1),
    parent: trimmed.slice(0, index) || trimmed.slice(0, 1),
  };
}

export function sameDirectory(a: string, b: string) {
  return trimSeparators(a) === trimSeparators(b);
}

/**
 * A path being typed, split where its folders end: the folder to list, as typed, and the start of
 * a name in it. None for text Meka could not take, which is neither absolute nor from `~`. A name
 * of `.` or `..` is a folder of its own.
 */
export function typedPath(text: string): { folder: string; name: string } | undefined {
  const typed = text.trim();
  if (!isWindows(typed) && !typed.startsWith('/') && !homeStart.test(typed)) return undefined;
  // After `~`, `\` separates only where the path starts `~\`, as Files reads such a path.
  const backslash = isWindows(typed) || typed.startsWith('~\\');
  let index = typed.length - 1;
  while (index >= 0 && typed[index] !== '/' && !(backslash && typed[index] === '\\')) index--;
  const name = typed.slice(index + 1);
  if (index < 0 || name === '.' || name === '..') return { folder: typed, name: '' };
  return { folder: typed.slice(0, index + 1), name };
}

/**
 * The path `text` names, typed in the folder `base`: itself where it starts from a root or `~`,
 * else within `base`; `base` itself, as a folder, where nothing is typed.
 */
export function typedWithin(base: string, text: string): string {
  const typed = text.trim();
  if (typed && typedPath(typed)) return typed;
  const end = base.at(-1);
  const windows = isWindows(base);
  const folder = end === '/' || end === '\\' ? base : `${base}${windows ? '\\' : '/'}`;
  return folder + (windows ? typed.replaceAll('/', '\\') : typed);
}

/**
 * The folders among `entries` whose names start with `name`, case aside, in the order Files shows
 * them. Hidden ones are among them only once a name is typed.
 */
export function folderChoices(entries: readonly Entry[], name: string): Entry[] {
  const start = name.toLowerCase();
  return entries
    .filter(
      (entry) =>
        isFolder(entry) && (name ? entry.name.toLowerCase().startsWith(start) : !entry.hidden),
    )
    .sort((a, b) => compareNames(a.name, b.name));
}

/** Whether a folder named `name` is among `entries`, its case aside on Windows, as there. */
export function hasFolder(entries: readonly Entry[], name: string, windows: boolean): boolean {
  const same = windows
    ? (other: string) => other.toLowerCase() === name.toLowerCase()
    : (other: string) => other === name;
  return entries.some((entry) => isFolder(entry) && same(entry.name));
}

/** `path` as people read it, from `~` where it is within the home folder `home`. */
export function fromHome(path: string, home: string | undefined): string {
  if (!home || isRoot(home)) return path;
  const base = home.replace(/[\\/]+$/, '');
  return within(path, base) ? `~${path.slice(base.length)}` : path;
}
