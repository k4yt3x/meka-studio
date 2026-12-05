import type { Schema } from '../api/client';
import type { ResourceSort } from '../connections/storage';

type Entry = Schema['MemoryDetail'] | Schema['SkillView'];

/** Memories' loads by how much of a memory reaches the agent, most first; another comes last. */
const LOADS = ['inline', 'index', 'search'];
function loadRank(entry: Entry) {
  const rank = 'load' in entry ? LOADS.indexOf(entry.load) : -1;
  return rank < 0 ? LOADS.length : rank;
}

/** Names by their words, `note-2` before `note-10`. */
const NAMES = new Intl.Collator(undefined, { numeric: true });

const columns: Readonly<Record<string, (a: Entry, b: Entry) => number>> = {
  name: (a, b) => NAMES.compare(a.name, b.name),
  project: (a, b) =>
    NAMES.compare('project' in a ? a.project : '', 'project' in b ? b.project : ''),
  priority: (a, b) => a.priority - b.priority,
  load: (a, b) => loadRank(a) - loadRank(b),
  recorded: (a, b) =>
    ('created_at' in a ? Date.parse(a.created_at) : 0) -
    ('created_at' in b ? Date.parse(b.created_at) : 0),
};

/** `entries` sorted by `sort`, those alike in the order given, which is Meka's; without, as given. */
export function sortEntries<T extends Entry>(
  entries: readonly T[],
  sort: ResourceSort | undefined,
) {
  const compare = sort && columns[sort.column];
  if (!sort || !compare) return entries;
  const sign = sort.descending ? -1 : 1;
  return [...entries].sort((a, b) => sign * compare(a, b));
}

/** The sort a click on `column`'s heading moves to: ascending, then descending, then none. */
export function nextSort(sort: ResourceSort | undefined, column: string): ResourceSort | undefined {
  if (sort?.column !== column) return { column, descending: false };
  return sort.descending ? undefined : { column, descending: true };
}
