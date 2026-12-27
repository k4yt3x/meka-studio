import { useEffect, useEffectEvent, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useInfiniteQuery, useQueries, useQuery, type InfiniteData } from '@tanstack/react-query';
import { ChevronLeft, Import, PanelLeftClose, Plus, Search, X } from 'lucide-react';
import { sessionPath, type Schema } from '../api/client';
import {
  useCan,
  useConnection,
  useResource,
  useRuntime,
  useSettings,
} from '../connections/context';
import {
  RUNNING_TASKS,
  sameFields,
  subagentsQuery,
  useSessionSelector,
  useSessionsWithTasks,
} from '../session/hooks';
import { isSessionRunning, type SessionState } from '../session/controller';
import {
  isUnread,
  mostUrgent,
  sessionStatus,
  useMarkSeen,
  useSeenSessions,
  type SessionStatus,
} from '../session/unread';
import { useAction } from '../components/actions';
import { ErrorNotice, Loading } from '../components/common';
import { Button } from '../components/ui/button';
import { AccountMenu } from '../components/account-menu';
import { Brand } from '../components/layout';
import { SessionListItem, type PinFocus } from './session-list-item';
import { foldTree, sessionTree, subtreeOf } from './session-tree';
import { useProjects } from './projects-query';
import { SessionGroupHeading, SessionListMenu } from './session-group-heading';
import {
  GROUP_FIRST,
  GROUP_MORE,
  PINNED,
  PINNED_FIRST,
  UNPROJECTED,
  fittingFirst,
  foldAll,
  groupName,
  groupOf,
  hideGroups,
  projectGroup,
  sessionGroupKey,
  sessionGroupQuery,
  sessionGroups,
  useFoldedGroups,
  type ListRoom,
  type SessionGroup,
} from './session-groups';
import { SIDEBAR_PAGES, type SidebarPage } from './sidebar-pages';
import { useShortcut } from '../components/use-shortcut';
import { dragRegion } from '../components/title-bar';
import { adjacentSession, shortcutAttribute, shortcutHint } from '../components/shortcut-keys';

/** What a row shows of a session this page follows, which its turn's every word does not change. */
function rowOf(state: SessionState) {
  return {
    id: state.id,
    session: state.session,
    approvals: state.approvals,
    running: isSessionRunning(state),
    deleting: state.deleting,
  };
}
type LiveRow = ReturnType<typeof rowOf>;

/**
 * What the session list's menu, which switches between the sessions and the hidden projects, is
 * known by where it is to take the focus.
 */
const LIST_MENU = 'menu';

// Outside the component, as the React Compiler takes this address change for one made in render.
function showSession(id: string) {
  location.hash = '/sessions/' + encodeURIComponent(id);
}

/** A session's row, a group's heading and Show more, in pixels, until the list shows them. */
const ROW = 41;
const HEADING = 38;
const MORE = 32;

/** The room `list` has for its groups, by the rows it shows, else as `before` measured them. */
function measureRoom(list: HTMLElement, before: ListRoom | undefined): ListRoom {
  const pitch = (selector: string, otherwise: number) => {
    const node = list.querySelector<HTMLElement>(selector);
    const height = node?.getBoundingClientRect().height;
    // Hidden, a row has no height to go by.
    if (!node || !height) return otherwise;
    const { marginTop, marginBottom } = getComputedStyle(node);
    return height + parseFloat(marginTop) + parseFloat(marginBottom);
  };
  const { paddingTop, paddingBottom } = getComputedStyle(list);
  return {
    height: list.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom),
    row: pitch('.session-list-entry', before?.row ?? ROW),
    // A heading after rows has space above it that one after another heading has not.
    heading: pitch(
      '.session-list-entry + .session-group-heading',
      pitch('.session-group-heading', before?.heading ?? HEADING),
    ),
    more: pitch('.session-group-more', before?.more ?? MORE),
  };
}

/**
 * Where a list read in parts ends, which reads on, by `onReach`, as it nears the view of `root`.
 * It is put in place only while nothing more is being read, and looks again each time, so a read
 * that leaves it in view reads on.
 */
function ListEnd({ root, onReach }: { root: RefObject<HTMLElement | null>; onReach: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const reach = useEffectEvent(onReach);
  useEffect(() => {
    const element = end.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (records) => {
        if (records.some((record) => record.isIntersecting)) reach();
      },
      { root: root.current, rootMargin: '0px 0px 200px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [root]);
  return <div ref={end} className="session-list-end" />;
}

/**
 * The app's sidebar: the pages of what the agent works with, the sessions, searched and started
 * from their heading, and at its foot who is signed in, with Settings. Once sessions are on
 * projects, they are grouped by them. On a wide screen it collapses, by `onCollapse`, to a column
 * of icons.
 */
export function SessionList({
  selectedId,
  page,
  onCreate,
  searchInput,
  searchOpen,
  onSearchOpen,
  onOpen,
  onCollapse,
}: {
  selectedId: string | undefined;
  /** The page shown, whose row is marked so. */
  page: SidebarPage | undefined;
  /** Starts a new session, on `setup.project` where given. */
  onCreate: (setup?: { project: string }) => void;
  searchInput: RefObject<HTMLInputElement | null>;
  searchOpen: boolean;
  onSearchOpen: (open: boolean) => void;
  onOpen: () => void;
  onCollapse: (() => void) | undefined;
}) {
  const { api, controller, connection, info } = useConnection();
  const authority = connection?.authority;
  const runtime = useRuntime();
  const canWrite = useCan('sessions:w');
  const sessions = useSessionSelector(
    (states) => states.map(rowOf),
    (a, b) => a.length === b.length && a.every((row, index) => sameFields(row, b[index]!)),
  );
  const action = useAction();
  const sessionItems = useRef<HTMLDivElement>(null);
  // The sessions whose sub-agents were shown from their row; every other session's stay hidden.
  const [folds, setFolds] = useState<ReadonlySet<string>>(() => new Set());
  const [search, setSearch] = useState('');
  const query = search.trim();
  const [debounced, setDebounced] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const searching = Boolean(query);
  // A closed search finds nothing, so closing it lists every session again.
  function closeSearch() {
    setSearch('');
    onSearchOpen(false);
    // The menu it was opened from takes the focus the search held.
    setHeadingFocus(LIST_MENU);
  }
  const waiting = searching && query !== debounced;
  const list = useInfiniteQuery({
    queryKey: [connection?.id, authority, 'session-list', 'roots'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!api) throw new Error('Connect first.');
      return api.get<Schema['ListSessionsResponse']>(
        '/v1/sessions',
        { limit: 40, cursor: pageParam },
        signal,
      );
    },
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    enabled: Boolean(api) && !searching,
    // Meka's server feed says when to read it again; this only covers a feed that is down.
    refetchInterval: 300_000,
    retry: false,
  });
  // Search finds sub-agents too, which the list only reaches through their parents.
  const matches = useResource<Schema['ListSessionsResponse']>(
    '/v1/sessions',
    { q: debounced, limit: 100, include_children: true },
    searching && !waiting,
    120_000,
  );
  useEffect(
    () =>
      controller?.onServerChange(() => {
        // The open session's record too, so a sub-agent's page sees a follow-up begin, and the
        // projects, whose counts head their groups.
        for (const key of [
          ['session-list'],
          ['/v1/sessions'],
          ['session-metadata'],
          ['/v1/projects'],
          RUNNING_TASKS,
        ])
          void runtime.queries.invalidateQueries({ queryKey: [connection?.id, authority, ...key] });
      }),
    [controller, connection?.id, authority, runtime.queries],
  );
  const projects = useProjects();
  // Once a session is on a project, the list is grouped: the pinned sessions, each project's, then
  // those on none.
  const onProjects = (projects.data?.projects ?? []).filter((project) => project.sessions > 0);
  const grouped = !searching && onProjects.length > 0;
  const folded = useFoldedGroups();
  const { hiddenProjects } = useSettings();
  // Whether the list is of the hidden projects, in place of the sessions; there, a group is open
  // only once opened, so many hidden at once read as a short list.
  const [hiddenView, setHiddenView] = useState(false);
  const [openHidden, setOpenHidden] = useState<ReadonlySet<string>>(() => new Set());
  // The room the list has, once measured, and how many sessions every group lists at first, as
  // many as fit it.
  const [room, setRoom] = useState<ListRoom>();
  const [first, setFirst] = useState(GROUP_FIRST);
  // How many sessions each group was asked to list, past what it lists at first.
  const [asked, setAsked] = useState<Readonly<Record<string, number>>>({});
  const base = (group: SessionGroup) => (group.key === PINNED.key ? PINNED_FIRST : first);
  const limit = (group: SessionGroup) => Math.max(asked[group.key] ?? 0, base(group));
  /** Has `keys`' groups list as many sessions as at first. */
  function forgetAsked(keys: readonly string[]) {
    setAsked((asked) =>
      Object.fromEntries(Object.entries(asked).filter(([key]) => !keys.includes(key))),
    );
  }
  // The pinned are read always, and those on none even folded, to know whether there are any; a
  // project's only while it is shown, as Meka counts its sessions.
  const read = grouped
    ? [
        PINNED,
        UNPROJECTED,
        ...onProjects
          .map((project) => projectGroup(project.name))
          .filter((group) =>
            hiddenProjects.includes(group.project!)
              ? hiddenView && openHidden.has(group.key)
              : !hiddenView && !folded.includes(group.key),
          ),
      ]
    : [];
  const groupReads = useQueries({
    queries: read.map((group) =>
      // The pinned are listed whatever the room; the others wait to know it.
      sessionGroupQuery(api, connection, group, limit(group), group === PINNED || Boolean(room)),
    ),
  });
  const reads = new Map(read.map((group, index) => [group.key, groupReads[index]]));
  const allGroups = grouped
    ? sessionGroups(
        onProjects,
        reads.get(PINNED.key)?.data?.sessions ?? [],
        Boolean(reads.get(UNPROJECTED.key)?.data?.sessions.length),
      ).filter((group) => reads.get(group.key)?.data?.sessions.length !== 0)
    : [];
  const { listed: groups, hidden: hiddenGroups } = hideGroups(allGroups, hiddenProjects);
  // With none left hidden, the list is of the sessions again.
  if (hiddenView && grouped && !hiddenGroups.length) setHiddenView(false);
  const viewingHidden = hiddenView && grouped;
  const shownGroups = viewingHidden ? hiddenGroups : groups;
  const isFolded = (key: string) => (viewingHidden ? !openHidden.has(key) : folded.includes(key));
  // As many sessions as fit, every group showing the same number, which changes with the room and
  // what the groups hold.
  const pinnedRows = viewingHidden ? 0 : (reads.get(PINNED.key)?.data?.sessions.length ?? 0);
  const fitting =
    room && grouped
      ? fittingFirst(
          shownGroups
            .filter((group) => group.key !== PINNED.key)
            .map((group) => {
              const page = reads.get(group.key)?.data;
              return {
                // Those on none Meka does not count, so they count as read, and as many as there is
                // room for until they are.
                count: group.count ?? (page && !page.cursor ? page.sessions.length : Infinity),
                folded: isFolded(group.key),
              };
            }),
          pinnedRows * room.row + (pinnedRows ? room.more : 0),
          room,
        )
      : first;
  if (fitting !== first) setFirst(fitting);
  // A group asked for more than it has read, where Meka has more, is read again for them, once for
  // each number asked of what it had read, so a read that fails waits to be asked again or tried
  // again.
  const readFor = useRef(new Map<string, { wanted: number; had: number }>());
  useEffect(() => {
    for (const [index, group] of read.entries()) {
      const query = groupReads[index];
      const page = query?.data;
      const wanted = limit(group);
      if (!query || !page?.cursor || page.sessions.length >= wanted || query.isFetching) continue;
      const tried = readFor.current.get(group.key);
      if (tried?.wanted === wanted && tried.had === query.dataUpdatedAt) continue;
      readFor.current.set(group.key, { wanted, had: query.dataUpdatedAt });
      void runtime.queries.refetchQueries({
        queryKey: sessionGroupKey(connection, group),
        exact: true,
      });
    }
  });
  // Grouped, the ungrouped list is read for its first page only, so pages read before are let go.
  const listPages = list.data?.pages.length ?? 0;
  useEffect(() => {
    if (grouped && listPages > 1)
      runtime.queries.setQueryData<
        InfiniteData<Schema['ListSessionsResponse'], string | undefined>
      >(
        [connection?.id, authority, 'session-list', 'roots'],
        (data) =>
          data && { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) },
      );
  }, [grouped, listPages, runtime.queries, connection?.id, authority]);
  function saveFolded(next: readonly string[]) {
    if (!connection) return;
    // A project since renamed or removed is let go.
    const known = new Set([
      UNPROJECTED.key,
      ...(projects.data?.projects ?? []).map((project) => projectGroup(project.name).key),
    ]);
    runtime.storage.saveFoldedGroups(
      connection.id,
      next.filter((key) => known.has(key)),
    );
  }
  // Folded, a group lists as many as at first once unfolded again.
  function foldGroup(group: SessionGroup) {
    const { key } = group;
    if (!isFolded(key)) forgetAsked([key]);
    if (viewingHidden) {
      const next = new Set(openHidden);
      if (!next.delete(key)) next.add(key);
      setOpenHidden(next);
    } else saveFolded(isFolded(key) ? folded.filter((each) => each !== key) : [...folded, key]);
  }
  const anyUnfolded = shownGroups.some((group) => group.key !== PINNED.key && !isFolded(group.key));
  function foldEvery() {
    if (viewingHidden)
      setOpenHidden(new Set(anyUnfolded ? [] : hiddenGroups.map((group) => group.key)));
    else saveFolded(foldAll(folded, groups, anyUnfolded));
    if (anyUnfolded) setAsked({});
  }
  function hideProject(project: string) {
    if (hiddenProjects.includes(project)) runtime.storage.showProject(project);
    else
      runtime.storage.hideProject(
        project,
        (projects.data?.projects ?? []).map((each) => each.name),
      );
    // Its heading leaves the list, and the menu that switches lists takes the focus it held.
    setHeadingFocus(LIST_MENU);
  }
  const unfolded = (id: string) => folds.has(id);
  const spawners = searching ? [] : [...folds];
  const subagents = useQueries({
    queries: spawners.map((id) => subagentsQuery(api, connection, id)),
  });
  const spawned = new Map(spawners.map((id, index) => [id, subagents[index]]));
  /** `rows` with the sub-agents shown beneath them, however deep. */
  function withSubagents(rows: readonly Schema['SessionResponse'][]) {
    // A session can move across page boundaries while the server is being updated.
    // Keep the server's order before grouping descendants (pin order or search relevance).
    const listed = new Map(rows.map((item) => [item.id, item]));
    // A map visits what is added while it is read, which reaches sub-agents' own sub-agents.
    if (!searching)
      for (const item of listed.values())
        if (unfolded(item.id))
          for (const child of spawned.get(item.id)?.data?.sessions ?? [])
            listed.set(child.id, child);
    return [...listed.values()];
  }
  // The open session, which shows in its group though past the sessions the group lists.
  const opened = selectedId ? sessions.find((row) => row.id === selectedId) : undefined;
  const openRoot =
    opened?.session && !opened.session.parent_id && !opened.deleting ? opened.session : undefined;
  // The list shown is the one the open session is in, once for each session opened: a hidden
  // project's lists the hidden projects with its own open, and any other the sessions. A
  // sub-agent is in the list its parent's row is, which it was opened from.
  const [revealed, setRevealed] = useState<string>();
  if (openRoot && revealed !== openRoot.id) {
    setRevealed(openRoot.id);
    if (hiddenProjects.includes(openRoot.project) && groupOf(openRoot) !== PINNED.key) {
      setHiddenView(true);
      setOpenHidden(new Set(openHidden).add(projectGroup(openRoot.project).key));
    } else if (hiddenView) setHiddenView(false);
  }
  // A session moving between groups can be in two until both are read again; it shows in the first.
  const taken = new Set<string>();
  const listed = list.data?.pages.flatMap((page) => page.sessions) ?? [];
  // The pinned stand apart at the top, a line between them and the rest, whether or not the rest
  // are grouped; ungrouped, they are the first Meka lists.
  const pinnedApart = !grouped && !searching && listed.some((row) => row.pinned_at);
  const sections = (grouped ? shownGroups : pinnedApart ? [PINNED, undefined] : [undefined]).map(
    (group) => {
      const rows = group
        ? grouped
          ? (reads.get(group.key)?.data?.sessions.slice(0, limit(group)) ?? [])
          : listed.filter((row) => row.pinned_at)
        : searching
          ? (matches.data?.sessions ?? [])
          : listed;
      const own = rows.filter((row) => !taken.has(row.id));
      if (
        grouped &&
        group &&
        openRoot &&
        groupOf(openRoot) === group.key &&
        !taken.has(openRoot.id) &&
        !own.some((row) => row.id === openRoot.id)
      )
        own.push(openRoot);
      for (const row of own) taken.add(row.id);
      const items = withSubagents(own);
      const shown = !group || group.key === PINNED.key || !isFolded(group.key);
      const tree = searching ? [] : sessionTree(items);
      const entries = searching
        ? items.map((session) => ({ session, depth: 0, branches: [] }))
        : foldTree(
            // Folded, a group still shows the open session, so where it is stays in sight.
            shown ? tree : openRoot ? subtreeOf(tree, openRoot.id) : [],
            unfolded,
          );
      return { group, shown, items, entries };
    },
  );
  const items = sections.flatMap((section) => section.items);
  const entries = sections.flatMap((section) => section.entries);
  // A pin toggle pressed from the keyboard keeps focus as pinning moves its row; a row that moves
  // into a folded group leaves focus to that group's heading.
  const [pinFocus, setPinFocus] = useState<PinFocus & { id: string }>();
  const [headingFocus, setHeadingFocus] = useState<string>();
  const movedTo = pinFocus?.moved && groupOf(pinFocus.moved);
  // A row that moves into the other list leaves focus to the way to that list.
  const movedOut =
    grouped &&
    movedTo !== undefined &&
    viewingHidden !== hiddenGroups.some((group) => group.key === movedTo);
  if (
    pinFocus &&
    movedTo &&
    (movedOut || isFolded(movedTo)) &&
    !entries.some(({ session }) => session.id === pinFocus.id)
  ) {
    setPinFocus(undefined);
    // Only a heading that is there takes focus; a group with no rows to show has none.
    setHeadingFocus(
      movedOut
        ? LIST_MENU
        : shownGroups.some((group) => group.key === movedTo)
          ? movedTo
          : undefined,
    );
  }
  function fold(id: string) {
    const next = new Set(folds);
    if (!next.delete(id)) next.add(id);
    setFolds(next);
  }
  // The room the list has, measured as its size changes, and once it settles while it keeps changing,
  // and as its rows first show, which it is measured by.
  const hasRows = entries.length > 0;
  useEffect(() => {
    const list = sessionItems.current;
    if (!list) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = () =>
      setRoom((room) => {
        const next = measureRoom(list, room);
        return room && sameFields(room, next) ? room : next;
      });
    // Measured at once, whether or not it shows, as not every browser tells the size of a list
    // that does not, so its groups are read either way.
    const now = setTimeout(measure);
    let observed = false;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      if (observed) timer = setTimeout(measure, 150);
      observed = true;
    });
    observer.observe(list);
    const row = list.querySelector('.session-list-entry');
    if (row) observer.observe(row);
    return () => {
      observer.disconnect();
      clearTimeout(now);
      clearTimeout(timer);
    };
  }, [hasRows]);
  const state = (id: string) => sessions.find((s) => s.id === id);
  const record = selectedId
    ? (state(selectedId)?.session ?? items.find((item) => item.id === selectedId))
    : undefined;
  const parent = record?.parent_id;
  const hidden = Boolean(parent) && !entries.some(({ session }) => session.id === selectedId);
  // An open sub-agent hidden beneath a folded session has its parents read up to the root, however
  // deep it sits, so moving to the next session starts from the row it is hidden beneath. A
  // session's parents never change, so this is read once rather than with the list.
  const ancestry = useQuery({
    queryKey: [connection?.id, authority, 'session-ancestry', selectedId, parent],
    queryFn: async ({ signal }) => {
      if (!api) throw new Error('Connect first.');
      const chain: string[] = [];
      for (let id = parent; id && !chain.includes(id);) {
        chain.push(id);
        const record =
          items.find((item) => item.id === id) ??
          (await api.get<Schema['SessionResponse']>(sessionPath(id), undefined, signal));
        id = record.parent_id ?? undefined;
      }
      return chain;
    },
    enabled: Boolean(api) && hidden && !searching,
    staleTime: Infinity,
    retry: false,
  });
  const lineage = selectedId ? [selectedId, ...(parent ? (ancestry.data ?? [parent]) : [])] : [];
  const seen = useSeenSessions();
  const withTasks = useSessionsWithTasks();
  const firstPage = list.data?.pages[0]?.sessions;
  useEffect(() => {
    if (!connection || !firstPage) return;
    // Everything listed when tracking starts counts as read; only later activity is unread.
    const newest = firstPage.reduce<string | undefined>(
      (latest, session) =>
        latest === undefined || Date.parse(session.updated_at) > Date.parse(latest)
          ? session.updated_at
          : latest,
      undefined,
    );
    runtime.storage.seenBaseline(connection.id, newest ?? new Date(0).toISOString());
  }, [runtime.storage, connection, firstPage]);
  // Attended sessions can read their record after a turn before the list is read again.
  const latest = <T extends Schema['SessionResponse']>(item: T, live: LiveRow | undefined) =>
    live?.session && Date.parse(live.session.updated_at) > Date.parse(item.updated_at)
      ? { ...item, ...live.session }
      : item;
  /** A listed session as this page last knows it, with the state its row shows. */
  function statusOf<T extends Schema['SessionResponse']>(listed: T) {
    const live = state(listed.id);
    const item = latest(listed, live);
    const running = item.turn_in_flight || Boolean(live?.running);
    const status = sessionStatus({
      session: item,
      live,
      running,
      tasks: withTasks.has(item.id),
      seen,
      selected: item.id === selectedId,
    });
    // Waiting for approval and running, a session shows that alone; with tasks running, both.
    const unread =
      ['failed', 'completed', 'unread'].includes(status) ||
      (status === 'background' && item.id !== selectedId && isUnread(item, seen, false));
    return { item, running, status, unread };
  }
  const selected =
    items.find((item) => item.id === selectedId) ??
    firstPage?.find((item) => item.id === selectedId);
  useMarkSeen(selected?.id, selected && latest(selected, state(selected.id)).updated_at);
  // Grouped, the list waits for the pinned and those on none; a project's group waits on its own.
  const firstGroups = [reads.get(PINNED.key), reads.get(UNPROJECTED.key)];
  const pending =
    waiting ||
    (searching
      ? matches.isPending
      : projects.isPending ||
        (grouped ? firstGroups.some((group) => group?.isPending) : list.isPending));
  const error = waiting
    ? undefined
    : searching
      ? matches.error
      : grouped
        ? firstGroups.find((group) => group?.error)?.error
        : list.error;
  // The sessions read anyway: the newest, those listed, those in groups read even folded, and
  // those this page follows. A folded group's heading shows the most urgent state of those in it.
  const known = new Map([...(firstPage ?? []), ...items].map((item) => [item.id, item]));
  for (const live of sessions)
    if (live.session && !live.deleting && !known.has(live.id)) known.set(live.id, live.session);
  const attention = new Map<string, SessionStatus>();
  // The last change to any of them, which marking all read reads them up to, and whether one is
  // marked as not read. Meka's times, as a session's own mark goes by.
  let lastChange: string | undefined;
  let anyUnread = false;
  for (const listed of known.values()) {
    const { item, status, unread } = statusOf(listed);
    if (lastChange === undefined || Date.parse(item.updated_at) > Date.parse(lastChange))
      lastChange = item.updated_at;
    if (item.parent_id) continue;
    anyUnread ||= unread;
    if (!grouped) continue;
    const key = groupOf(item);
    attention.set(key, mostUrgent([attention.get(key) ?? 'read', status]));
  }
  const hiddenStatus = mostUrgent(hiddenGroups.map((group) => attention.get(group.key) ?? 'read'));
  // A choice is kept only while its session is listed, so the sub-agents of one hidden beneath a
  // folded session, or of one no longer listed, stop being read, and one listed again starts over.
  // Every group shown is waited for, so one still being read keeps its rows' choices.
  if (!searching && !pending && !groupReads.some((read) => read.isPending)) {
    const visible = new Set(entries.map(({ session }) => session.id));
    if ([...folds].some((id) => !visible.has(id)))
      setFolds(new Set([...folds].filter((id) => visible.has(id))));
  }
  function moveSession(direction: -1 | 1) {
    const ids = entries.map(({ session }) => session.id);
    // An open session hidden beneath a folded parent sits just after that parent.
    const shown = lineage.find((id) => ids.includes(id));
    const next =
      shown && shown !== selectedId
        ? direction < 0
          ? shown
          : adjacentSession(ids, shown, direction)
        : adjacentSession(ids, selectedId, direction);
    if (!next) return;
    const link = sessionItems.current?.querySelector<HTMLAnchorElement>(
      `a[href="#/sessions/${encodeURIComponent(next)}"]`,
    );
    if (link?.getClientRects().length) {
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: 'nearest' });
    } else document.getElementById('main-content')?.focus({ preventScroll: true });
    showSession(next);
    onOpen();
  }
  /** The heading and rows of `sections[at]`, with what reads on in its group. */
  function renderSection(at: number) {
    const { group, shown, entries: rows } = sections[at]!;
    const rendered: ReactNode[] = [];
    const groupRead = group && shown ? reads.get(group.key) : undefined;
    // The pinned need no heading: a line parts them from the rest.
    if (group && group.key !== PINNED.key) {
      const { project } = group;
      rendered.push(
        <SessionGroupHeading
          key={'group:' + group.key}
          group={group}
          folded={!shown}
          status={attention.get(group.key) ?? 'read'}
          onFold={() => foldGroup(group)}
          onCreate={onCreate}
          hidden={Boolean(project && hiddenProjects.includes(project))}
          onHide={() => project && hideProject(project)}
          takeFocus={headingFocus === group.key}
          onFocusTaken={() => setHeadingFocus(undefined)}
        />,
      );
      if (project && groupRead?.error)
        rendered.push(<ErrorNotice key={'error:' + group.key} error={groupRead.error} />);
      if (groupRead?.isPending) rendered.push(<Loading key={'loading:' + group.key} />);
    }
    for (const [index, { session: listed, depth, branches }] of rows.entries()) {
      const unfoldedRow = unfolded(listed.id);
      const { item, running, status, unread } = statusOf(listed);
      rendered.push(
        <SessionListItem
          key={item.id}
          session={item}
          depth={depth}
          branches={branches}
          selected={item.id === selectedId}
          onOpen={onOpen}
          excerpt={'excerpt' in item && typeof item.excerpt === 'string' ? item.excerpt : undefined}
          project={searching ? item.project : undefined}
          pinFocus={pinFocus?.id === item.id ? pinFocus.pinned : undefined}
          onPinFocus={(focus) => setPinFocus(focus && { ...focus, id: item.id })}
          running={running}
          subagents={
            searching
              ? undefined
              : {
                  shown: unfoldedRow,
                  loading: unfoldedRow && Boolean(spawned.get(item.id)?.isPending),
                  found: (rows[index + 1]?.depth ?? 0) > depth,
                  onToggle: () => fold(item.id),
                }
          }
          status={status}
          unread={unread}
        />,
      );
    }
    const page = groupRead?.data;
    if (group && groupRead && page) {
      const { key } = group;
      const name = groupName(group);
      const wanted = limit(group);
      const count = Math.min(page.sessions.length, wanted);
      const waits = groupRead.isFetching;
      // A read for more that failed is tried again from here, rather than by itself.
      const retry = !waits && Boolean(groupRead.error) && page.sessions.length < wanted;
      // Listing more than it does at first, a group can go back to that, however many it was asked
      // for.
      const fewer = count > base(group);
      const more = (page.sessions.length > wanted || Boolean(page.cursor)) && (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${retry ? 'Try again' : 'Show more'}: ${name}`}
          // Kept, not disabled, while it waits, so the keyboard stays on it.
          aria-disabled={waits || undefined}
          aria-busy={(waits && page.sessions.length < wanted) || undefined}
          onClick={() => {
            if (waits) return;
            if (retry) {
              readFor.current.delete(key);
              void groupRead.refetch();
            } else setAsked((asked) => ({ ...asked, [key]: wanted + GROUP_MORE }));
          }}
        >
          {retry ? 'Try again' : 'Show more'}
        </Button>
      );
      const less = fewer && (
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Show less: ${name}`}
          onClick={() => {
            forgetAsked([key]);
            // Where it goes with the rows it showed, its group's heading takes the focus.
            setHeadingFocus(key);
          }}
        >
          Show less
        </Button>
      );
      // Once there are no more, Show less takes the first place, and with it Show more's focus.
      if (more || less)
        rendered.push(
          <div key={'more:' + key} className="session-group-more">
            {more || less}
            {more && less}
          </div>,
        );
    }
    if (
      group?.key === PINNED.key &&
      rows.length &&
      sections.slice(at + 1).some((next) => next.group || next.entries.length)
    )
      rendered.push(<hr key="pinned-end" className="session-pinned-end" />);
    return rendered;
  }
  useShortcut('previousSession', () => moveSession(-1), !pending && !error);
  useShortcut('nextSession', () => moveSession(1), !pending && !error);
  return (
    <>
      <header {...dragRegion(true)}>
        <Brand />
        {onCollapse && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            onClick={onCollapse}
          >
            <PanelLeftClose size={17} />
          </Button>
        )}
      </header>
      <nav className="sidebar-pages" aria-label="Pages">
        {SIDEBAR_PAGES.filter((each) => !each.scope || info?.scopes.includes(each.scope)).map(
          (each) => (
            <a
              key={each.id}
              href={`#${each.path}`}
              className="sidebar-page"
              aria-current={each.id === page ? 'page' : undefined}
              onClick={onOpen}
            >
              <each.icon size={17} aria-hidden="true" />
              {each.name}
            </a>
          ),
        )}
      </nav>
      <div className="sidebar-heading">
        <h2>
          {viewingHidden ? (
            <button
              type="button"
              className="session-hidden-back"
              aria-label="Hidden projects: back to sessions"
              title="Back to sessions"
              onClick={() => {
                setHiddenView(false);
                // The menu that switched lists takes the focus the heading held.
                setHeadingFocus(LIST_MENU);
              }}
            >
              <ChevronLeft size={12} strokeWidth={2.5} aria-hidden="true" />
              Hidden
            </button>
          ) : (
            'Sessions'
          )}
        </h2>
        <div className="session-list-actions">
          <SessionListMenu
            fold={
              shownGroups.some((group) => group.key !== PINNED.key)
                ? anyUnfolded
                  ? 'collapse'
                  : 'expand'
                : undefined
            }
            onFold={foldEvery}
            onMarkRead={
              connection && lastChange && anyUnread
                ? () => runtime.storage.markAllSeen(connection.id, lastChange)
                : undefined
            }
            hidden={
              grouped && hiddenGroups.length > 0
                ? {
                    count: hiddenGroups.length,
                    shown: viewingHidden,
                    status: hiddenStatus,
                    onChange: setHiddenView,
                  }
                : undefined
            }
            onSearch={() => {
              onSearchOpen(true);
              searchInput.current?.focus();
            }}
            takeFocus={headingFocus === LIST_MENU}
            onFocusTaken={() => setHeadingFocus(undefined)}
          />
          <Button
            variant="ghost"
            size="icon"
            aria-label="New session"
            title={`New session (${shortcutHint('newSession')})`}
            aria-keyshortcuts={shortcutAttribute('newSession')}
            disabled={!canWrite}
            onClick={() => onCreate()}
          >
            <Plus size={17} />
          </Button>
        </div>
      </div>
      {searchOpen && (
        <div className="session-search">
          <Search size={15} aria-hidden="true" />
          <input
            ref={searchInput}
            aria-label="Search sessions"
            placeholder="Search sessions…"
            value={search}
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              closeSearch();
            }}
          />
          <Button variant="ghost" size="icon" aria-label="Close search" onClick={closeSearch}>
            <X size={14} />
          </Button>
        </div>
      )}
      <div className="session-items" aria-busy={pending} ref={sessionItems}>
        <ErrorNotice error={error} />
        {pending && <Loading label={searching ? 'Searching…' : 'Loading…'} />}
        {/* One list of rows and headings, so a row moving to another group keeps its place. */}
        {!waiting && sections.flatMap((_, index) => renderSection(index))}
        {!pending && !error && (grouped ? !allGroups.length : !items.length) && (
          <p className="muted list-empty" role="status">
            {searching ? 'No matching sessions.' : 'No sessions yet.'}
          </p>
        )}
        {/* Its end waits for a read of the list again, which a further page would cut short. */}
        {!searching &&
          !grouped &&
          list.hasNextPage &&
          (list.isFetchingNextPage ? (
            <Loading />
          ) : list.isFetchNextPageError ? (
            <Button variant="ghost" onClick={() => void list.fetchNextPage()}>
              Try again
            </Button>
          ) : (
            !list.isFetching && (
              <ListEnd root={sessionItems} onReach={() => void list.fetchNextPage()} />
            )
          ))}
        {searching && !pending && items.length === 100 && (
          <p className="muted list-empty">Top 100 matches. Refine your search to find more.</p>
        )}
      </div>
      <div className="list-footer">
        <ErrorNotice error={action.error} onDismiss={action.reset} />
        <AccountMenu>
          <label className={`account-action ${!canWrite ? 'disabled' : ''}`} title="Import archive">
            <Import size={16} aria-hidden="true" />
            <span className="sr-only">Import archive</span>
            <input
              className="sr-only"
              type="file"
              accept="application/json,.json"
              disabled={!canWrite || action.busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file)
                  void action.run(async () => {
                    if (file.size > 25 * 1024 * 1024)
                      throw new Error('This archive exceeds the browser import limit of 25 MiB.');
                    const body: unknown = JSON.parse(await file.text());
                    const result = await api?.mutate<Schema['ImportResponse']>(
                      'POST',
                      '/v1/sessions/import',
                      body,
                    );
                    if (result && runtime.getSnapshot().api === api) {
                      await runtime.queries.invalidateQueries();
                      if (runtime.getSnapshot().api === api)
                        location.hash = '/sessions/' + result.session_id;
                    }
                  });
                event.target.value = '';
              }}
            />
          </label>
        </AccountMenu>
      </div>
    </>
  );
}
