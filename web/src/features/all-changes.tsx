import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  TriangleAlert,
  UnfoldVertical,
} from 'lucide-react';
import { ApiError } from '../api/client';
import type { Gateway } from '../api/gateway';
import { Empty, ErrorNotice, Loading } from '../components/common';
import { Button } from '../components/ui/button';
import { useMediaQuery } from '../components/media-query';
import { useDarkTheme } from '../components/theme';
import { useWorkspace } from '../components/workspace';
import { useGateway, useRuntime, useSettings } from '../connections/context';
import { allChangesTab, readText, type EditorStore } from '../editor/store';
import { CompareSurface, type Fit } from '../editor/surface';
import {
  changeKey,
  changePath,
  changesListed,
  isFolderChange,
  MAX_LISTED,
  type ChangeRow,
} from '../files/changes-tree';
import { GIT_STATUS, LETTERS, markWords } from '../files/git';
import { fileIconName, folderIconName, iconUrl } from '../files/icons';
import { join } from '../files/paths';
import { cutShort, heldAt, scrollFor, type Extent, type Held } from './all-changes-place';
import { useCommittedText, useDiffStat, useRepositoryFollowed } from './git-status';
import { LineCounts } from './line-counts';

type Row = Extract<ChangeRow, { kind: 'change' }>;
type FileStat = Gateway['FileStat'];
/** How tall a file's changes are, and whether with the lines the same on both sides showing. */
type Tall = { height: number; unchanged: boolean };

/** How tall a file's name is, over its changes: on a touch screen, enough to press what it holds. */
const HEAD = { mouse: 30, touch: 38 };
/** How near the view a file is before its changes are read and compared. */
const NEAR = '1000px 0px';

/** A change among those listed, the same as it is staged: see {@link changeKey}. */
const rowKey = (row: Row) => changeKey(row.change);

/**
 * Whether the lines of `change` show under its name, to fold away: a folder's, or a submodule's,
 * do not, and neither do a deleted file's, which is all of it: in one column an editor draws every
 * line taken out at once, however many.
 */
const compares = (change: Row['change']) => !isFolderChange(change) && change.kind !== 'deleted';

/** Tells whoever follows an element whether it is near what `root` shows, as that changes. */
class Nearness {
  private told = new Map<Element, (near: boolean) => void>();
  private observer: IntersectionObserver;

  constructor(root: Element) {
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) this.told.get(entry.target)?.(entry.isIntersecting);
      },
      { root, rootMargin: NEAR },
    );
  }

  follow(element: Element, tell: (near: boolean) => void) {
    this.told.set(element, tell);
    this.observer.observe(element);
    return () => {
      this.told.delete(element);
      this.observer.unobserve(element);
    };
  }

  disconnect() {
    this.observer.disconnect();
  }
}

/**
 * All that changed in the repository `repo` since its last commit, to read in one go: each file's
 * changes under its name, in the order Changes lists them, compared as a file alone is but not to
 * edit. A file's changes are read and compared as they come near the view, and let go once far
 * from it. What the reader is at stays where it is while files above it are compared, and while
 * the repository changes; the file it is in is told to the store, for Changes to mark, and the one
 * Changes asks for is scrolled to. A file's name folds its changes away, and a button over them all
 * folds every file's, for as long as the tab is open.
 */
export function AllChangesBody({
  store,
  place,
  repo,
  menu,
  fontSize,
  onZoom,
}: {
  store: EditorStore;
  place: string;
  repo: string;
  /** The bar's "…" menu. */
  menu: ReactNode;
  fontSize: number;
  onZoom: (step: -1 | 0 | 1) => void;
}) {
  const workspace = useWorkspace();
  const runtime = useRuntime();
  const coarse = useMediaQuery('(pointer: coarse)');
  // The editor loaded first stays, even if the pointer changes.
  const touch = store.documents ? store.documents.touch : coarse;
  const dark = useDarkTheme();
  const { editorWordWrap: wrap, compareSideBySide, unchangedLines, changesTree } = useSettings();
  const status = useGateway<Gateway['GitStatus']>(GIT_STATUS, { repo });
  const read = status.dataUpdatedAt;
  const lines = useDiffStat(repo, read);
  useRepositoryFollowed(place, repo, status.data);
  const changes = status.data?.changes;
  const rows = useMemo(() => changesListed(changes ?? [], changesTree), [changes, changesTree]);
  const shown = useMemo(() => rows.slice(0, MAX_LISTED), [rows]);
  const order = useMemo(() => shown.map(rowKey), [shown]);
  // What the last commit holds of a file listed as new is there to compare it with: one taken
  // out of git but left on disk is told twice, as deleted and as new.
  const deleted = useMemo(
    () => new Set((changes ?? []).flatMap((each) => (each.kind === 'deleted' ? [each.path] : []))),
    [changes],
  );
  const lastCommit = status.data?.commit ?? undefined;
  const committed = (change: Row['change']) =>
    change.kind === 'added' || (change.kind === 'untracked' && !deleted.has(change.path))
      ? undefined
      : lastCommit;
  const stats = useMemo(
    () => new Map((lines.data?.files ?? []).map((file) => [file.path, file])),
    [lines.data],
  );
  const total = (lines.data?.files ?? []).reduce<[number, number]>(
    (sum, file) => [sum[0] + (file.added ?? 0), sum[1] + (file.removed ?? 0)],
    [0, 0],
  );
  const tab = allChangesTab(repo);
  // What scrolls: held to scroll it, and kept as state for what is made for it once it is there.
  const view = useRef<HTMLDivElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const attach = useCallback((element: HTMLDivElement | null) => {
    view.current = element;
    setScroller(element);
  }, []);
  const list = useRef<HTMLDivElement>(null);
  const nearness = useMemo(() => (scroller ? new Nearness(scroller) : undefined), [scroller]);
  useEffect(() => () => nearness?.disconnect(), [nearness]);
  const head = touch ? HEAD.touch : HEAD.mouse;
  const fit = useMemo(() => (scroller ? { scroller, top: head } : undefined), [scroller, head]);

  /** Where the reader is, as last scrolled to or asked for. */
  const held = useRef<Held | undefined>(undefined);
  /** Where each file's part is, while nothing has changed its size since it was measured. */
  const extents = useRef<Extent[] | undefined>(undefined);
  const now = useRef({ order, shown });
  useLayoutEffect(() => {
    now.current = { order, shown };
    extents.current = undefined;
  });
  const measure = useCallback(
    (): Extent[] =>
      [...(list.current?.children ?? [])].flatMap((child) =>
        child instanceof HTMLElement && child.dataset.key !== undefined
          ? [{ key: child.dataset.key, top: child.offsetTop, height: child.offsetHeight }]
          : [],
      ),
    [],
  );
  /** Tells the store where the reader is, by the file's path. */
  const tell = useCallback(() => {
    const at = held.current;
    const key = at?.order[at.index];
    const row = now.current.shown.find((each) => rowKey(each) === key);
    if (at && row) store.read(tab, join(repo, changePath(row.change)), at.offset);
  }, [store, tab, repo]);
  /** How far the view was last scrolled to hold the reader's place, until its scroll says so. */
  const put = useRef<number | undefined>(undefined);
  /** How far the view was scrolled when it last said. */
  const heard = useRef(0);
  /** Whether the reader has scrolled the view, or pressed in it, since it showed. */
  const engaged = useRef(false);
  const engage = useCallback(() => {
    engaged.current = true;
  }, []);
  /** How far the view is scrolled with the reader where they were, or as near it as it goes. */
  const wanted = useCallback((element: HTMLElement, all: readonly Extent[]) => {
    const want = held.current && scrollFor(all, held.current);
    return want === undefined
      ? undefined
      : Math.max(0, Math.min(want, element.scrollHeight - element.clientHeight));
  }, []);
  /** Scrolls the view to where the reader was, where its content moved under them. */
  const hold = useCallback(() => {
    const element = view.current;
    if (!element) return;
    const to = wanted(element, (extents.current = measure()));
    if (to === undefined || Math.abs(to - element.scrollTop) < 1) return;
    element.scrollTop = to;
    put.current = element.scrollTop;
  }, [measure, wanted]);
  // The browser's own anchoring is off: it does not know which file the reader is in.
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const observer = new ResizeObserver(hold);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hold]);
  // And at once as what is drawn changes: while it does, the view may for a moment show less than
  // it is scrolled past, and be scrolled back by the browser, which it would then tell of first.
  useLayoutEffect(() => {
    hold();
  });
  /** Shows the file `path` from its name down, if it is among those shown. */
  const reveal = useCallback(
    (path: string, offset = 0) => {
      const index = now.current.shown.findIndex(
        (row) => join(repo, changePath(row.change)) === path,
      );
      if (index < 0) return false;
      held.current = { order: now.current.order, index, offset };
      hold();
      tell();
      return true;
    },
    [repo, hold, tell],
  );
  // Shown again, as after another tab, the view is where it was left; at first, at its start.
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (placed.current || !scroller || !order.length) return;
    placed.current = true;
    const was = store.readingIn(tab);
    if (!was || !reveal(was.path, was.offset)) {
      held.current = { order, index: 0, offset: 0 };
      tell();
    }
  }, [scroller, order, store, tab, reveal, tell]);
  // What Changes asks for is shown once, however often the view is drawn.
  useEffect(() => {
    if (!scroller || !order.length) return;
    const asked = store.takeReveal(tab);
    if (asked !== undefined) reveal(asked);
  });
  const onScroll = () => {
    const element = view.current;
    if (!element) return;
    // A scroll made to hold the place noted leaves that as it was, even where the view's content
    // has moved again since; so does the browser's, to where that place now puts the view, as what
    // is under a view scrolled to its end grows shorter.
    const all = (extents.current ??= measure());
    const to = wanted(element, all);
    const own = put.current !== undefined && Math.abs(put.current - element.scrollTop) < 1;
    put.current = undefined;
    // Neither does the browser's scroll of a view cut short: the place noted may still be there
    // to show, before the view's end.
    const end = element.scrollHeight - element.clientHeight;
    const cut = cutShort(heard.current, element.scrollTop, end);
    heard.current = element.scrollTop;
    if (!own && (to === undefined || Math.abs(to - element.scrollTop) >= 1)) {
      // Before the reader has touched the view, a scroll is the browser's, putting a page loaded
      // again where it was scrolled to before, over files not yet as tall as they were then.
      if (cut || !engaged.current) return hold();
      const at = heldAt(all, element.scrollTop);
      held.current = at && { order: now.current.order, ...at };
    }
    tell();
  };
  /**
   * The comparison of the file `key` moved its text up by `moved` by itself. Where the reader is
   * in that file, they are that much further into it, and the view scrolls as far; where its
   * editor has the keyboard, the view scrolls as far too, to where the reader then is.
   */
  const follow = useCallback(
    (key: string, moved: number, focused: boolean) => {
      const element = view.current;
      const at = held.current;
      if (!element || !at) return;
      if (at.order[at.index] === key) {
        held.current = { ...at, offset: Math.max(0, at.offset + moved) };
        hold();
      } else if (focused) {
        element.scrollTop += moved;
        put.current = element.scrollTop;
        const to = heldAt((extents.current = measure()), element.scrollTop);
        held.current = to && { order: now.current.order, ...to };
      }
    },
    [hold, measure],
  );
  const folds = store.foldedIn(tab);
  /**
   * Folds the changes of the file `key`, at `path`, away, or shows them again. Folded from within
   * them, the file keeps its name at the top of the view, where it was held.
   */
  const fold = useCallback(
    (key: string, path: string, folded: boolean) => {
      const at = held.current;
      if (folded && at && at.order[at.index] === key) held.current = { ...at, offset: 0 };
      store.fold(tab, path, folded);
    },
    [store, tab],
  );
  const foldable = useMemo(
    () => shown.flatMap(({ change }) => (compares(change) ? [join(repo, changePath(change))] : [])),
    [shown, repo],
  );
  const allFolded = foldable.every((path) => folds.has(path));
  /**
   * Folds every file's changes away, the file the reader is in keeping its name at the top of the
   * view; or, with all of them folded, shows them again.
   */
  const foldAll = () => {
    const at = held.current;
    if (!allFolded && at) held.current = { ...at, offset: 0 };
    store.foldAll(tab, allFolded ? [] : foldable);
  };
  // A status that fails to be read again leaves what was read before showing, with why over it.
  const showing = !status.data
    ? status.error
      ? 'error'
      : 'reading'
    : // The lines git counts say how tall each file's changes are before they are compared:
      // without them many more would be taken for near the view, and compared at once.
      lines.isPending
      ? 'reading'
      : status.data.too_many
        ? 'too many'
        : shown.length
          ? 'files'
          : 'none';
  const open = useCallback(
    (path: string) =>
      workspace
        ? workspace.openChanges(path, repo, { preview: true })
        : store.openChanges(place, path, repo, { preview: true }),
    [workspace, store, place, repo],
  );
  const show = useCallback((path: string) => workspace?.showFile(path), [workspace]);
  return (
    <>
      <div className="code-file-bar">
        <span className="code-file-path" title={repo}>
          {`\u200e${repo}\u200e`}
        </span>
        {shown.length > 0 && lines.data && !lines.data.too_many && (
          <LineCounts added={total[0]} removed={total[1]} />
        )}
        {showing === 'files' && foldable.length > 0 && (
          <Button
            size="icon"
            variant="ghost"
            aria-label={allFolded ? 'Unfold all' : 'Fold all'}
            title={allFolded ? 'Unfold all' : 'Fold all'}
            onClick={foldAll}
          >
            {allFolded ? <ChevronsUpDown size={15} /> : <ChevronsDownUp size={15} />}
          </Button>
        )}
        <Button
          size="icon"
          variant="ghost"
          aria-label="Unchanged lines"
          aria-pressed={unchangedLines}
          title="Unchanged lines"
          onClick={() => runtime.storage.unchangedLines(!unchangedLines)}
        >
          <UnfoldVertical size={15} />
        </Button>
        {/* A touch screen's comparison is always one column. */}
        {!touch && (
          <Button
            size="icon"
            variant="ghost"
            aria-label="Side by side"
            aria-pressed={compareSideBySide}
            title="Side by side"
            onClick={() => runtime.storage.compareSideBySide(!compareSideBySide)}
          >
            <Columns2 size={15} />
          </Button>
        )}
        {menu}
      </div>
      {showing !== 'error' && <ErrorNotice error={status.error} />}
      {showing === 'error' ? (
        <div className="code-empty">
          <ErrorNotice error={status.error} />
        </div>
      ) : showing === 'reading' ? (
        <Loading fill />
      ) : showing === 'too many' ? (
        <div className="code-empty">
          <p className="changes-note">
            <TriangleAlert size={14} aria-hidden="true" />
            Too many changes to list.
          </p>
        </div>
      ) : showing === 'none' ? (
        <Empty title="No changes" />
      ) : (
        <div
          ref={attach}
          className="all-changes"
          style={{ '--head': `${head}px` } as CSSProperties}
          onScroll={onScroll}
          onWheelCapture={engage}
          onTouchStartCapture={engage}
          onPointerDownCapture={engage}
          onKeyDownCapture={engage}
        >
          <div ref={list} className="all-changes-list">
            {shown.map((row) => (
              <ChangedFile
                key={rowKey(row)}
                row={row}
                repo={repo}
                stat={stats.get(changePath(row.change))}
                commit={committed(row.change)}
                read={read}
                fit={fit}
                nearness={nearness}
                dark={dark}
                fontSize={fontSize}
                wrap={wrap}
                sideBySide={compareSideBySide}
                unchanged={unchangedLines}
                touch={touch}
                onZoom={onZoom}
                folded={folds.has(join(repo, changePath(row.change)))}
                onFold={fold}
                onOpen={open}
                onShow={show}
                onFollow={follow}
              />
            ))}
          </div>
          {rows.length > shown.length && (
            <p className="changes-more muted">
              {(rows.length - shown.length).toLocaleString()} more not shown
            </p>
          )}
        </div>
      )}
    </>
  );
}

/**
 * A change among all of a repository's: the entry's name, the folder it is in, its lines and its
 * letter, in the colour of its change, staying in sight over its changes while they pass. A file's
 * changes are there while it is near the view, and for as long after as comparing them takes; not
 * all have lines to show, see {@link compares}. The name of a file whose changes show folds them
 * away, and shows them again; folded, they are not compared.
 */
const ChangedFile = memo(function ChangedFile({
  row,
  repo,
  stat,
  commit,
  read,
  fit,
  nearness,
  dark,
  fontSize,
  wrap,
  sideBySide,
  unchanged,
  touch,
  onZoom,
  folded,
  onFold,
  onOpen,
  onShow,
  onFollow,
}: {
  row: Row;
  repo: string;
  stat: FileStat | undefined;
  /** The repository's last commit, to compare the file with; none where it does not hold it. */
  commit: string | undefined;
  /** When the repository's status was read, after which the file is read again. */
  read: number;
  fit: Pick<Fit, 'scroller' | 'top'> | undefined;
  nearness: Nearness | undefined;
  dark: boolean;
  fontSize: number;
  wrap: boolean;
  sideBySide: boolean;
  unchanged: boolean;
  touch: boolean;
  onZoom: (step: -1 | 0 | 1) => void;
  /** Whether its changes are folded away. */
  folded: boolean;
  onFold: (key: string, path: string, folded: boolean) => void;
  /** Opens the file at `path` in a tab of its own, beside the last commit. */
  onOpen: (path: string) => void;
  onShow: (path: string) => void;
  /** As {@link Fit.follow}, of the comparison of the file `key`. */
  onFollow: (key: string, moved: number, focused: boolean) => void;
}) {
  const { change, name, folder } = row;
  const whole = isFolderChange(change);
  const bare = !compares(change);
  const path = join(repo, changePath(change));
  const words = markWords({ kind: change.kind, own: true }, whole);
  const root = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [compared, setCompared] = useState(false);
  /** How tall its changes were when last compared. */
  const [kept, setKept] = useState<Tall>();
  /** How tall they are, compared and in sight. */
  const tall = useRef<Tall>(undefined);
  useLayoutEffect(() => {
    const element = body.current;
    if (!element || !compared) return;
    tall.current = undefined;
    const observer = new ResizeObserver(() => {
      // Folded away they have no height.
      if (element.offsetHeight) tall.current = { height: element.offsetHeight, unchanged };
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [compared, unchanged]);
  /**
   * Whether it is near the view with its changes showing, which is when they are compared; whether
   * they have been, since they were last let go; and whether they are folded away.
   */
  const state = useRef({ near: false, settled: false, folded });
  useEffect(() => {
    state.current.folded = folded;
  });
  const leave = useCallback(() => {
    const seen = tall.current;
    setKept((before) => seen ?? before);
    setCompared(false);
  }, []);
  // Followed only while its changes show: shown again, it is told afresh whether it is near, as
  // what was near with every file folded may be far with them all showing.
  useEffect(() => {
    const element = root.current;
    if (!element || !nearness || bare || folded) return;
    const now = state.current;
    const unfollow = nearness.follow(element, (near) => {
      now.near = near;
      if (near) setCompared(true);
      // Let go only once compared: an editor let go in the middle of comparing fails.
      else if (now.settled) leave();
    });
    return () => {
      unfollow();
      now.near = false;
      if (now.settled) leave();
    };
  }, [nearness, bare, folded, leave]);
  const settled = useCallback(() => {
    state.current.settled = true;
    if (!state.current.near) leave();
  }, [leave]);
  // Only once they are gone: let go and near again at once, they stay as they were, compared.
  const gone = useCallback(() => {
    state.current.settled = false;
  }, []);
  const key = rowKey(row);
  const followed = useCallback(
    (moved: number, focused: boolean) => {
      // Folded away while being compared, they are out of sight, and move nothing.
      if (!state.current.folded) onFollow(key, moved, focused);
    },
    [onFollow, key],
  );
  const named = (
    <>
      <span className="file-tree-twisty" aria-hidden="true">
        {!bare && <ChevronRight />}
      </span>
      <img
        className="file-tree-icon"
        src={iconUrl(whole ? folderIconName(name, false) : fileIconName(name), dark)}
        alt=""
        draggable={false}
      />
      <span className="all-changes-name">
        {name}
        {folder && <span className="changes-folder">{folder}</span>}
      </span>
    </>
  );
  const title = `${changePath(change)}\n${change.from ? `Renamed from ${change.from}` : words}`;
  // Until they are compared, its changes are taken to be as tall as they were when last compared
  // as they are to show now, or else as the lines git counts.
  const height =
    kept?.unchanged === unchanged
      ? kept.height
      : Math.max(2, (stat?.added ?? 0) + (stat?.removed ?? 0) + 6) * Math.round(fontSize * 1.35);
  return (
    <section ref={root} className="all-changes-file" data-key={rowKey(row)}>
      <header className="all-changes-head" data-git={change.kind}>
        {bare ? (
          <span className="all-changes-fold" title={title}>
            {named}
          </span>
        ) : (
          <button
            type="button"
            className="all-changes-fold"
            aria-expanded={!folded}
            title={title}
            onClick={() => onFold(key, path, !folded)}
          >
            {named}
          </button>
        )}
        {stat?.added != null && stat.removed != null && (
          <LineCounts added={stat.added} removed={stat.removed} />
        )}
        <span className="file-tree-git" aria-label={words}>
          {LETTERS[change.kind]}
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-label={whole ? `Show in Files: ${name}` : `Open ${name}`}
          onClick={() => (whole ? onShow(path) : onOpen(path))}
        >
          {whole ? 'Show in Files' : 'Open'}
        </Button>
      </header>
      {!bare && (
        <div
          ref={body}
          className="all-changes-body"
          hidden={folded}
          style={compared ? undefined : { height }}
        >
          {compared && fit && (
            <ChangedText
              repo={repo}
              path={path}
              from={change.from ?? changePath(change)}
              commit={commit}
              read={read}
              name={name}
              fit={fit}
              height={height}
              dark={dark}
              fontSize={fontSize}
              wrap={wrap}
              sideBySide={sideBySide}
              unchanged={unchanged}
              touch={touch}
              onZoom={onZoom}
              onSettled={settled}
              onGone={gone}
              onFollow={followed}
            />
          )}
        </div>
      )}
    </section>
  );
});

/**
 * The changes since the last commit to a file still on disk: what the commit holds at `from`
 * beside what is on disk at `path`, read again whenever the repository's status is; or why the two
 * cannot be compared.
 */
function ChangedText({
  repo,
  path,
  from,
  commit,
  read,
  name,
  fit,
  height,
  dark,
  fontSize,
  wrap,
  sideBySide,
  unchanged,
  touch,
  onZoom,
  onSettled,
  onGone,
  onFollow,
}: {
  repo: string;
  path: string;
  /** Where it is in the repository as the last commit holds it. */
  from: string;
  /** The commit to compare the file with; none where it is in none, and compared with nothing. */
  commit: string | undefined;
  read: number;
  name: string;
  fit: Pick<Fit, 'scroller' | 'top'>;
  /** How tall the changes are taken to be until they are compared. */
  height: number;
  dark: boolean;
  fontSize: number;
  wrap: boolean;
  sideBySide: boolean;
  unchanged: boolean;
  touch: boolean;
  onZoom: (step: -1 | 0 | 1) => void;
  /** Told once there is nothing more to wait for: the two are compared, or cannot be. */
  onSettled: () => void;
  /** Told as this goes. */
  onGone: () => void;
  onFollow: Fit['follow'];
}) {
  useEffect(() => onGone, [onGone]);
  const committed = useCommittedText(repo, commit, from);
  const disk = useGateway<Gateway['Text']>('/api/files/text', { path, edit: true });
  // Read before the status was, as when it was let go and is near again, it is read again.
  const last = Math.max(disk.dataUpdatedAt, disk.errorUpdatedAt);
  const reread = disk.refetch;
  useEffect(() => {
    if (last < read) void reread({ cancelRefetch: false });
  }, [last, read, reread]);
  // The comparison keeps what it was made with, and so this tells whoever is told now.
  const told = useRef(onFollow);
  useEffect(() => {
    told.current = onFollow;
  });
  const [fitted] = useState<Fit>(() => ({
    ...fit,
    height,
    follow: (moved, focused) => told.current(moved, focused),
  }));
  // Deleted since the status was read, it shows as all taken out until that is read again.
  const missing = disk.error instanceof ApiError && disk.error.status === 404;
  const error = committed.error ?? (missing ? undefined : disk.error);
  const text = missing ? '' : disk.data && readText(disk.data.text).text;
  const why = error
    ? undefined
    : committed.binary || disk.data?.binary
      ? 'Not text, to compare.'
      : committed.tooLarge || disk.data?.truncated
        ? 'Too large to compare.'
        : undefined;
  const said = Boolean(error) || why !== undefined;
  useEffect(() => {
    if (said) onSettled();
  }, [said, onSettled]);
  if (error)
    return (
      <div className="all-changes-note">
        <ErrorNotice error={error} />
      </div>
    );
  if (why) return <p className="all-changes-note muted">{why}</p>;
  if (committed.text === undefined || text === undefined) return <div style={{ height }} />;
  return (
    <CompareSurface
      name={name}
      language={undefined}
      original={committed.text}
      modified={{ text }}
      readOnly
      dark={dark}
      fontSize={fontSize}
      wrap={wrap}
      sideBySide={sideBySide}
      unchanged={unchanged}
      onZoom={onZoom}
      onStats={onSettled}
      fit={fitted}
      touch={touch}
    />
  );
}
