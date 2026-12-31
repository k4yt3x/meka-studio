import { useAction } from '../components/actions';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type CSSProperties,
} from 'react';
import {
  AppWindow,
  ChevronLeft,
  CornerUpLeft,
  Ellipsis,
  FolderOpen,
  GitCompareArrows,
  Info,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  RefreshCw,
  Share as Export,
} from 'lucide-react';
import { ApiError, download, segment, sessionPath, type Schema } from '../api/client';
import {
  useCan,
  useConnection,
  useDesktopApp,
  useGateway,
  useResource,
  useRuntime,
  useSettings,
  whileFailing,
} from '../connections/context';
import type { Gateway } from '../api/gateway';
import { FileBrowser, type FilesTarget } from './file-browser';
import { GitPanel } from './git-panel';
import { Workbench } from './workbench';
import { editorStore, saveFirst, useEditorStore } from '../editor/use-editor';
import { terminalOf, type Opening } from '../editor/store';
import { basename, join, parent } from '../files/paths';
import {
  findInConversation,
  focusMessage,
  WorkspaceProvider,
  type Workspace,
} from '../components/workspace';
import {
  sameFields,
  useSessionContext,
  useSessionMetadata,
  useSessionSelector,
  useSessionState,
} from '../session/hooks';
import { isSessionRunning, type SessionState } from '../session/controller';
import { compactionNote } from '../session/compaction';
import { useLocation, useNavigate, useParams } from '@tanstack/react-router';
import { Button } from '../components/ui/button';
import { Dialog } from '../components/ui/dialog';
import { SwitchField } from '../components/ui/switch';
import {
  Empty,
  ErrorNotice,
  Field,
  FoldedText,
  Json,
  Loading,
  PanelViews,
} from '../components/common';
import { Conversation } from './conversation';
import { NewConversation } from './new-conversation';
import { WorkingDirectoryField } from './working-directory-picker';
import { newConversationFolder, newConversationPlace } from './use-new-conversation';
import { SessionContext } from './session-context';
import { SessionList } from './session-list';
import { SessionDeleteDialog, SessionMetadataItems, SessionRenameDialog } from './session-metadata';
import { SessionHeading } from './session-heading';
import { SchedulesPage } from './schedules';
import { DESKTOP_LAYOUT_QUERY, useMediaQuery } from '../components/media-query';
import { PanelResizeHandle } from '../components/panel-resize-handle';
import { PANEL_WIDTH, PANELS, type Panel } from '../connections/storage';
import {
  LIST_WIDTH,
  MAIN_MIN,
  PANEL_TITLES,
  SIDEBAR_RAIL_WIDTH,
  afterOpening,
  fitsList,
  standingAsk,
  workspaceAsked,
  workspaceLayout,
  workspaceShown,
  type LastOpened,
  type Opened,
  type WorkbenchAsked,
  type WorkspaceSide,
} from './workspace-layout';
import { SessionRail } from './session-rail';
import { SidebarRail } from './sidebar-rail';
import { SIDEBAR_PAGES, sidebarPage, type SidebarPage } from './sidebar-pages';
import { ProjectsPage, ResourcesPage } from './pages';
import { ReadingOptionsControl, SessionContent } from '../components/reading-options';
import { useOverlayPadding } from '../components/visual-viewport';
import { useSessionNavigation } from './session-navigation';
import { useShortcut } from '../components/use-shortcut';
import { dragRegion } from '../components/title-bar';
import { InWindowFrame } from '../components/window-frame';
import { shortcutAttribute, shortcutHint } from '../components/shortcut-keys';
import { useOpenSettings } from '../components/settings-control';

const NO_TERMINALS: readonly Gateway['TerminalView'][] = [];

/** What the workspace shows of a session, which its turn's every word does not change. */
function workspaceView(state: SessionState | undefined) {
  return (
    state && {
      id: state.id,
      session: state.session,
      deleting: state.deleting,
      settingsPending: state.settingsPending,
      feed: state.feed,
      error: state.error,
      running: isSessionRunning(state),
    }
  );
}
/** The conversation of the session `id`, following its state as its turns stream in. */
function SessionConversation({ id }: { id: string }) {
  const state = useSessionState(id);
  return state ? <Conversation state={state} /> : null;
}
/** Gives the keyboard to the first of `selector` that shows, once the change before is drawn. */
function focusShown(selector: string) {
  requestAnimationFrame(() =>
    Array.from(document.querySelectorAll<HTMLElement>(selector))
      .find((each) => each.getClientRects().length > 0)
      ?.focus(),
  );
}

/**
 * The sessions, with the sidebar beside them, and in the conversation's place the pages the sidebar
 * leads to, `page`.
 */
export function SessionsPage({
  id,
  page,
}: {
  id?: string | undefined;
  page?: SidebarPage | undefined;
}) {
  const state = useConnection();
  const desktopApp = useDesktopApp();
  const runtime = useRuntime();
  const openSettings = useOpenSettings();
  const canRead = useCan('sessions:r');
  const canCreate = useCan('sessions:w');
  const canSchedule = useCan('schedule:r');
  const {
    newSession,
    newConversation,
    searchRequested,
    finishSearch,
    mobileSessionsOpen,
    setMobileSessionsOpen,
  } = useSessionNavigation();
  const searchInput = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileDetails, setMobileDetails] = useState(false);
  const [mobileFiles, setMobileFiles] = useState(false);
  const [filesTab, setFilesTab] = useState<WorkspacePanel>('files');
  const { layout } = useSettings();
  const desktop = useMediaQuery(DESKTOP_LAYOUT_QUERY);
  const workspace = useRef<HTMLDivElement>(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(window.innerWidth);
  const [resizing, setResizing] = useState<{ side: WorkspaceSide; width: number }>();
  // Measured before the first paint, so the panels are not laid out for the window's width first.
  useLayoutEffect(() => {
    const element = workspace.current;
    if (!element) return;
    setWorkspaceWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWorkspaceWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [canRead]);
  const selected = useSessionSelector(
    (states) => workspaceView(states.find((s) => s.id === id)),
    (a, b) => a === b || (a !== undefined && b !== undefined && sameFields(a, b)),
  );
  // Both read again while failing, as what was open before a reload waits for them.
  const status = useGateway<Gateway['StatusView']>('/api/status', undefined, true, whileFailing);
  const terminalEnabled = status.data?.features.terminal ?? false;
  // Files, Git and terminals are there for a session, and for a new conversation's folder; the
  // other panels, for a session. A page has none.
  const hasWorkspace = !page && (Boolean(selected?.session) || !id);
  const panels = page
    ? []
    : PANELS.filter((panel) =>
        isWorkspacePanel(panel)
          ? hasWorkspace
          : Boolean(selected?.session) && (panel !== 'schedules' || canSchedule),
      );
  const terminalAvailable = hasWorkspace && terminalEnabled;
  const filesStart = newConversationFolder(
    (id ? selected?.session?.working_directory : newConversation.settings.workingDirectory) ?? '',
    state.info?.default_working_directory,
  );
  // Each session's Files and open files are its own; a new conversation's follow its folder.
  const filesPlace = selected?.id ?? newConversationPlace(filesStart);
  const editor = useEditorStore();
  // Read when a file opens: the page's one store, and where the files open now.
  const opening = useRef({ store: editor, place: filesPlace });
  useEffect(() => {
    opening.current = { store: editor, place: filesPlace };
  });
  const editorTabs = editor.tabs(filesPlace);
  const terminalActive =
    editorTabs.active !== undefined && terminalOf(editorTabs.active) !== undefined;
  // The workbench as last asked for, which shows it with no tabs, and over a phone's screen.
  const [asked, setAsked] = useState<WorkbenchAsked>();
  const standing = standingAsk(asked, filesPlace, editor.emptied(filesPlace));
  const mobileWorkbench = !desktop && Boolean(standing?.sheet);
  // When the workbench and the panel do not both fit beside the conversation, the one opened last
  // shows.
  const [lastOpened, setLastOpened] = useState<LastOpened>('panel');
  // The list shown by hand where it does not fit stays, what is beside it narrowed, until
  // something is opened beside it.
  const [listByHand, setListByHand] = useState(false);
  // Each session, and a new conversation, shows a panel of its own, Files until another is opened
  // or the panel is closed in it.
  const ownPanel = useSyncExternalStore(
    runtime.storage.subscribe,
    () => runtime.storage.workspace(filesPlace)?.panel,
  );
  const chosen = ownPanel === undefined ? 'files' : (ownPanel ?? undefined);
  // The panel asked for, where there is one.
  const panel = chosen && panels.includes(chosen) ? chosen : undefined;
  /** Shows `next`, or no panel, here. */
  const keepPanel = useCallback(
    (next: Panel | undefined) => runtime.storage.savePanel(filesPlace, next ?? null),
    [runtime, filesPlace],
  );
  // Each session, and a new conversation, hides its workbench or not, its tabs kept either way.
  const workbenchHidden = useSyncExternalStore(
    runtime.storage.subscribe,
    () => runtime.storage.workspace(filesPlace)?.workbenchHidden === true,
  );
  const keepWorkbenchHidden = useCallback(
    (hidden: boolean) => runtime.storage.saveWorkbenchHidden(filesPlace, hidden),
    [runtime, filesPlace],
  );
  // What is asked for beside the conversation, and what of it shows where not all of it fits.
  const beside = workspaceAsked({
    tabs: desktop && !page && editorTabs.keys.length > 0,
    hidden: workbenchHidden,
    empty: desktop && hasWorkspace && Boolean(standing),
    panel: desktop && Boolean(panel),
  });
  const shown = workspaceShown({ width: workspaceWidth, asked: beside, lastOpened });
  const workbenchShown = desktop ? shown.wide : mobileWorkbench;
  const unsavedOutOfSight = !workbenchShown && editor.dirtyIn(filesPlace).length > 0;
  const shownPanel = shown.panel ? panel : undefined;
  const saved = {
    list: layout.sessionsWidth ?? LIST_WIDTH.default,
    panel: layout.panelWidth ?? PANEL_WIDTH.default,
    conversation: layout.conversationWidth,
  };
  const desired = {
    list: resizing?.side === 'sessions' ? resizing.width : saved.list,
    panel: resizing?.side === 'panel' ? resizing.width : saved.panel,
    conversation: resizing?.side === 'conversation' ? resizing.width : saved.conversation,
  };
  const columns = workspaceLayout({
    width: workspaceWidth,
    collapsed: layout.sessionsCollapsed,
    shownByHand: listByHand,
    desired,
    asked: beside,
    shown,
  });
  const listCollapsed = desktop && columns.listCollapsed;
  // Read when something is opened by hand: what is asked for then, and how wide the page is.
  const fit = useRef({ width: workspaceWidth, beside, lastOpened });
  useEffect(() => {
    fit.current = { width: workspaceWidth, beside, lastOpened };
  });
  /** Hides the workbench, its tabs kept. */
  const hideWorkbench = useCallback(() => {
    if (desktop && editor.tabs(filesPlace).keys.length > 0) keepWorkbenchHidden(true);
    setAsked(undefined);
  }, [desktop, editor, filesPlace, keepWorkbenchHidden, setAsked]);
  /**
   * Makes way for `opened`, opened by hand on a wide screen: what does not fit beside it at
   * `width` is closed, not kept for a wider window.
   */
  const makeWay = useCallback(
    (opened: Opened, width = fit.current.width) => {
      if (!desktop) return;
      const { beside, lastOpened } = fit.current;
      const after = afterOpening(opened, { width, asked: beside, lastOpened });
      if (beside.panel && !after.panel) keepPanel(undefined);
      if (beside.wide && !after.wide) hideWorkbench();
      setListByHand(after.listByHand);
      // What is opened next in the same turn starts from this.
      fit.current = {
        width,
        beside: { panel: after.panel, wide: after.wide },
        lastOpened: opened === 'list' ? lastOpened : opened,
      };
    },
    [desktop, keepPanel, hideWorkbench],
  );
  /** Keeps `width` for `side`, or with none, forgets the one kept, for its default. */
  function commitWidth(side: WorkspaceSide, width: number | undefined) {
    runtime.storage.layout(
      side === 'sessions'
        ? { sessionsWidth: width }
        : side === 'panel'
          ? { panelWidth: width }
          : { conversationWidth: width },
    );
    setResizing(undefined);
  }
  /** Shows the session list at `width`, what leaves it no room making way. */
  function showList(width: number) {
    runtime.storage.layout({ sessionsCollapsed: false });
    makeWay('list', width);
  }
  const panelButtons = useRef(new Map<Panel, HTMLButtonElement>());
  const filesButton = useRef<HTMLButtonElement>(null);
  const detailsButton = useRef<HTMLButtonElement>(null);
  const [panelTab, setPanelTab] = useState<DetailsTab>('context');
  /** Shows `next`, or no panel. */
  function showPanel(next: Panel | undefined) {
    if (next) {
      setLastOpened('panel');
      makeWay('panel');
    }
    if (desktop) keepPanel(next);
    else if (next && isWorkspacePanel(next)) {
      setFilesTab(next);
      setMobileFiles(true);
      setMobileDetails(false);
    } else if (next) {
      setPanelTab(next);
      setMobileDetails(true);
      setMobileFiles(false);
    } else {
      setMobileFiles(false);
      setMobileDetails(false);
    }
  }
  // A request to show a place in Files, for the session it was made in.
  const [filesTarget, setFilesTarget] = useState<FilesTarget & { session: string }>();
  const target = filesTarget?.session === (id ?? '') ? filesTarget : undefined;
  const files = desktop ? shownPanel === 'files' : mobileFiles && panels.includes('files');
  const details = !desktop && mobileDetails && panels.includes('context');
  function togglePanel(name: Panel) {
    // Opened by hand, Files is where it was left, not where a link last sent it.
    if (name === 'files') setFilesTarget(undefined);
    const open = desktop
      ? shownPanel === name
      : isWorkspacePanel(name)
        ? files && filesTab === name
        : details && panelTab === name;
    showPanel(open ? undefined : name);
  }
  const action = useAction();
  /**
   * Shows the workbench, where a tab is opening or showing, or it was asked for: with no tabs,
   * empty, until one opens or it is hidden.
   */
  const showWorkbench = useCallback(() => {
    setLastOpened('workbench');
    makeWay('workbench');
    keepWorkbenchHidden(false);
    setAsked({ place: filesPlace, emptied: editor.emptied(filesPlace), sheet: !desktop });
    if (!desktop) {
      setMobileFiles(false);
      setMobileDetails(false);
    }
  }, [desktop, editor, filesPlace, keepWorkbenchHidden, setAsked, makeWay]);
  /**
   * Hides the workbench, its tabs kept, and on a wide screen hands the keyboard to the message;
   * hidden, or where the side panel took its place, shows it.
   */
  function toggleWorkbench() {
    if (!workbenchShown) return showWorkbench();
    hideWorkbench();
    if (desktop) focusMessage();
  }
  const startingTerminal = useRef(false);
  /**
   * Starts a terminal in `cwd`, the working directory unless given, in a tab of its own: the
   * session's, or for a new conversation, one of no session's, in the folder chosen for it.
   */
  function startTerminal(cwd?: string) {
    const session = selected?.session;
    if (!terminalAvailable || startingTerminal.current) return;
    const place = filesPlace;
    const folder = cwd ?? (session ? session.working_directory : filesStart);
    startingTerminal.current = true;
    showWorkbench();
    void action.run(async () => {
      try {
        const view = await runtime.gateway.send<Gateway['TerminalView']>('POST', '/api/terminals', {
          ...(session ? { session: session.id } : {}),
          ...(folder ? { cwd: folder } : {}),
          cols: 80,
          rows: 24,
        });
        editor.openTerminal(place, view);
        void runtime.queries.invalidateQueries({ queryKey: ['gateway'] });
      } finally {
        startingTerminal.current = false;
      }
    });
  }
  const terminalStarter = useRef(startTerminal);
  useEffect(() => {
    terminalStarter.current = startTerminal;
  });
  /**
   * As in an editor: shows the terminal last shown, or starts one; shown, it goes back to the file
   * last shown, or, with none, hands the keyboard to the message. On a phone it hides instead.
   */
  function toggleTerminal() {
    if (terminalActive && workbenchShown) {
      const back = editor.lastFile(filesPlace);
      if (!desktop) setAsked(undefined);
      else if (back) editor.show(filesPlace, back);
      else focusMessage();
      return;
    }
    const last = editor.lastTerminal(filesPlace);
    if (!last) return startTerminal();
    showWorkbench();
    editor.show(filesPlace, last);
  }
  const mentionTarget = useRef<((text: string) => void) | undefined>(undefined);
  const workspaceValue = useMemo<Workspace>(() => {
    /** Opens `path` in the workbench, at `lines` if given. */
    const openFile = (path: string, how?: Opening) => {
      opening.current.store.open(opening.current.place, path, how);
      showWorkbench();
    };
    /** Shows Files at the folder `path`, the entry `open` in it chosen. */
    const reveal = (path: string, open: string | undefined) => {
      setFilesTarget((previous) => ({
        session: id ?? '',
        path,
        open,
        nonce: (previous?.nonce ?? 0) + 1,
      }));
      setLastOpened('panel');
      makeWay('panel');
      if (desktop) keepPanel('files');
      else {
        setFilesTab('files');
        setMobileFiles(true);
        setMobileDetails(false);
        setAsked(undefined);
      }
    };
    return {
      openFile,
      openChanges: (path, repo, how) => {
        opening.current.store.openChanges(opening.current.place, path, repo, how);
        showWorkbench();
      },
      openCommitFile: (file, how) => {
        opening.current.store.openCommitFile(opening.current.place, file, how);
        showWorkbench();
      },
      openAllChanges: (repo) => {
        opening.current.store.openAllChanges(opening.current.place, repo);
        showWorkbench();
      },
      revealChange: (path, repo) => {
        opening.current.store.revealChange(opening.current.place, repo, path);
        showWorkbench();
      },
      folder: filesStart,
      openTerminal: terminalAvailable ? (cwd) => terminalStarter.current(cwd) : undefined,
      showFile: (path) => reveal(parent(path), basename(path)),
      // Where only one of them fits, the file shows rather than Files.
      openFiles: (path, open) => {
        reveal(path, open);
        if (open) openFile(join(path, open));
      },
      showContext: () => {
        setLastOpened('panel');
        makeWay('panel');
        if (desktop) keepPanel('context');
        else {
          setPanelTab('context');
          setMobileDetails(true);
          setMobileFiles(false);
        }
      },
      mention: (text) => {
        const insert = mentionTarget.current;
        if (!insert) return false;
        insert(text);
        // On a narrow screen the composer is under Files; Files makes way for it.
        if (!desktop) setMobileFiles(false);
        return true;
      },
      takeMentions: (insert) => {
        mentionTarget.current = insert;
        return () => {
          if (mentionTarget.current === insert) mentionTarget.current = undefined;
        };
      },
    };
  }, [
    desktop,
    id,
    setPanelTab,
    setAsked,
    showWorkbench,
    terminalAvailable,
    filesStart,
    keepPanel,
    makeWay,
  ]);

  const workbenchButton = hasWorkspace && (
    <Button
      size="icon"
      variant="ghost"
      className="workbench-toggle"
      aria-label={unsavedOutOfSight ? 'Workbench, changes not saved' : 'Workbench'}
      title={workbenchShown ? 'Hide workbench' : 'Show workbench'}
      aria-pressed={workbenchShown}
      onClick={toggleWorkbench}
    >
      <AppWindow size={18} />
      {unsavedOutOfSight && <span className="workbench-toggle-dot" aria-hidden="true" />}
    </Button>
  );

  function collapseList() {
    runtime.storage.layout({ sessionsCollapsed: true });
    setListByHand(false);
    focusShown('.sidebar-rail-logo');
  }
  useSessionMetadata(id, canRead && Boolean(selected?.session));
  const headingKey = `${state.connection?.id}:${state.connection?.authority}:${id}`;
  const [headingError, setHeadingError] = useState<{ key: string; error: unknown }>();
  const reportHeadingError = useCallback(
    (error: unknown) => {
      setHeadingError((previous) =>
        error ? { key: headingKey, error } : previous?.key === headingKey ? undefined : previous,
      );
    },
    [headingKey],
  );
  const selectedRunning = selected?.running ?? false;
  const runningTasks = useRunningTasks(
    selected?.session ? selected.id : undefined,
    selectedRunning,
  );
  // A new conversation's terminals are those of no session, picked from the list of all.
  const shells = useGateway<Gateway['TerminalView'][]>(
    '/api/terminals',
    id ? { session: id } : undefined,
    terminalAvailable,
    whileFailing,
  );
  const sessionId = selected?.session ? selected.id : undefined;
  // The terminals still running here, once known: none where Meka Studio runs none. Not known
  // while either list fails, which a later read may settle.
  const live = useMemo(
    () =>
      !hasWorkspace || !status.data
        ? undefined
        : !terminalEnabled
          ? NO_TERMINALS
          : sessionId
            ? shells.data
            : shells.data?.filter((view) => !view.session),
    [hasWorkspace, status.data, terminalEnabled, sessionId, shells.data],
  );
  // What the session had open before a reload comes back once they are known, and each terminal
  // has a tab, as one started elsewhere. A new conversation's files are not kept: they stay behind
  // as it becomes a session. Its terminals stay with it, in whichever folder it shows.
  useEffect(() => {
    if (!live) return;
    if (sessionId) editor.restore(sessionId, live);
    editor.addTerminals(filesPlace, live);
  }, [editor, sessionId, filesPlace, live]);
  useShortcut('toggleTerminal', toggleTerminal, terminalAvailable);
  useShortcut('newTerminal', () => startTerminal(), terminalAvailable);
  useShortcut('toggleFiles', () => togglePanel('files'), panels.includes('files'));
  useShortcut('toggleGit', () => togglePanel('git'), panels.includes('git'));
  useShortcut('toggleContext', () => togglePanel('context'), panels.includes('context'));
  useShortcut('toggleTasks', () => togglePanel('tasks'), panels.includes('tasks'));
  useShortcut('toggleSchedules', () => togglePanel('schedules'), panels.includes('schedules'));
  // The search bar is hidden until it is asked for.
  if (searchRequested && canRead && !searchOpen) setSearchOpen(true);
  // Making room for the list takes a render or two; past that, the search goes on as things are.
  const makingRoom = useRef(0);
  useLayoutEffect(() => {
    if (!searchRequested) makingRoom.current = 0;
    if (!searchRequested || !canRead || !searchInput.current) return;
    if (!desktop && !mobileSessionsOpen) return;
    // Read the committed width too: the initial ResizeObserver notification may still be pending.
    // The list is judged beside what is asked for, as the layout judges it.
    const width = Math.min(workspaceWidth, workspace.current?.clientWidth ?? workspaceWidth);
    if (
      (listCollapsed || (desktop && !listByHand && !fitsList(width, beside))) &&
      makingRoom.current++ < 3
    ) {
      showList(width);
      return;
    }
    searchInput.current.focus();
    searchInput.current.select();
    finishSearch();
  });
  useEffect(() => {
    if (canRead) state.controller?.select(id);
    return () => state.controller?.select(undefined);
  }, [state.controller, id, canRead]);
  // Without the sidebar, Settings and signing out are offered here.
  if (!canRead)
    return (
      <Empty title="Session access is unavailable">
        This token needs sessions:r to view sessions.
        <div className="actions">
          <Button variant="secondary" onClick={() => openSettings()}>
            <Settings size={16} />
            Settings
          </Button>
          {!desktopApp && (
            <Button
              variant="secondary"
              disabled={action.busy}
              onClick={() => void action.run(() => runtime.signOut())}
            >
              <LogOut size={16} />
              Sign out
            </Button>
          )}
        </div>
        <ErrorNotice error={action.error} />
      </Empty>
    );
  return (
    <WorkspaceProvider value={workspaceValue}>
      <div
        ref={workspace}
        style={
          {
            '--sessions-width': `${columns.list.width}px`,
            '--panel-width': `${columns.panel.width}px`,
            '--conversation-width': `${columns.conversation.width}px`,
            '--sidebar-rail-width': `${SIDEBAR_RAIL_WIDTH}px`,
            ...(desktop
              ? {
                  // A page takes the rest beside the sidebar, with no panels to open.
                  '--workspace-columns': page
                    ? `${listCollapsed ? 'var(--sidebar-rail-width)' : 'var(--sessions-width)'} minmax(0, 1fr)`
                    : columns.columns,
                }
              : {}),
          } as CSSProperties
        }
        className={`sessions-workspace ${desktop || !mobileSessionsOpen ? 'has-session' : ''} ${listCollapsed ? 'sessions-collapsed' : ''}`}
      >
        {/* Where the page draws the window's title bar, that takes the place of the sidebar's
            first row, and the sidebar's button stands in it, after the name. */}
        {desktop && (
          <InWindowFrame>
            <Button
              variant="ghost"
              size="icon"
              aria-label={listCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={listCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!listCollapsed}
              aria-controls="session-list"
              onClick={() => (listCollapsed ? showList(workspaceWidth) : collapseList())}
            >
              {listCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </Button>
          </InWindowFrame>
        )}
        <aside id="session-list" className="session-list" aria-label="Sidebar">
          {listCollapsed && (
            <SidebarRail
              page={page}
              canCreate={canCreate}
              onExpand={() => {
                showList(workspaceWidth);
                focusShown('[aria-label="Collapse sidebar"]');
              }}
              onCreate={() => newSession()}
              onSearch={() => {
                showList(workspaceWidth);
                setSearchOpen(true);
                // Open already, the search keeps what was typed, which the keyboard takes again.
                requestAnimationFrame(() => {
                  searchInput.current?.focus();
                  searchInput.current?.select();
                });
              }}
            />
          )}
          {/* Folded, the list stays, hidden, with its search, its sub-agents shown and its keys. */}
          <SessionList
            selectedId={id}
            page={page}
            onCreate={(setup) => newSession(setup)}
            searchInput={searchInput}
            searchOpen={searchOpen}
            onSearchOpen={setSearchOpen}
            onOpen={() => setMobileSessionsOpen(false)}
            onCollapse={desktop ? collapseList : undefined}
          />
          {desktop && !listCollapsed && (
            <PanelResizeHandle
              side="sessions"
              value={columns.list.width}
              min={LIST_WIDTH.min}
              max={columns.list.max}
              onResize={(width) => setResizing({ side: 'sessions', width })}
              onCommit={(width) => commitWidth('sessions', width)}
              onReset={() => commitWidth('sessions', undefined)}
              onCancel={() => setResizing(undefined)}
            />
          )}
        </aside>
        {page ? (
          <WorkspacePage page={page} />
        ) : (
          <>
            <SessionContent
              key={headingKey}
              beside={shown.wide}
              header={
                <header className="session-toolbar" {...dragRegion(true)}>
                  <Button
                    variant="ghost"
                    size={id ? 'icon' : 'default'}
                    className="mobile-back"
                    onClick={() => setMobileSessionsOpen(true)}
                    aria-label={id ? 'Show session list' : undefined}
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                    {!id && <span>Sessions</span>}
                  </Button>
                  {id && (
                    <div className="session-title">
                      {selected?.session ? (
                        <SessionHeading
                          key={headingKey}
                          session={selected.session}
                          disabled={selected.deleting || selected.settingsPending}
                          onError={reportHeadingError}
                        />
                      ) : (
                        <h1>New conversation</h1>
                      )}
                      {selected?.session?.parent_id && (
                        <a
                          className="parent-session-link"
                          href={`#/sessions/${encodeURIComponent(selected.session.parent_id)}`}
                          aria-label="Back to parent session"
                          title="Back to parent session"
                        >
                          <CornerUpLeft size={12} aria-hidden="true" />
                          Parent session
                        </a>
                      )}
                    </div>
                  )}
                  {(!id || selected?.session) && (
                    <div className="toolbar-actions">
                      <ReadingOptionsControl />
                      {selected?.session &&
                        selected.feed === 'unavailable' &&
                        !selected.session.parent_id && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Reconnect session feed"
                            onClick={() =>
                              void action.run(async () => state.controller?.reconnect(selected.id))
                            }
                          >
                            <RefreshCw size={18} />
                          </Button>
                        )}
                      {!desktop && workbenchButton}
                      {/* A wide screen has these in the column at its right. */}
                      {!desktop && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Files"
                          ref={filesButton}
                          title={files ? 'Hide files' : 'Show files'}
                          aria-pressed={files}
                          aria-controls="session-files"
                          onClick={() => (files ? showPanel(undefined) : togglePanel(filesTab))}
                        >
                          <FolderOpen size={18} />
                        </Button>
                      )}
                      {selected?.session && (
                        <>
                          {!desktop && (
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Session details"
                              ref={detailsButton}
                              title={details ? 'Hide session details' : 'Show session details'}
                              aria-pressed={details}
                              aria-controls="session-details"
                              onClick={() => showPanel(details ? undefined : panelTab)}
                            >
                              <Info size={18} />
                            </Button>
                          )}
                          <SessionActions
                            key={`${state.connection?.id}:${state.connection?.authority}:${selected.id}`}
                            session={selected.session}
                            running={selectedRunning}
                            deleting={selected.deleting}
                          />
                        </>
                      )}
                      {/* Last on a wide screen: at the seam the workbench opens along. */}
                      {desktop && workbenchButton}
                    </div>
                  )}
                </header>
              }
            >
              <ErrorNotice error={action.error} onDismiss={action.reset} />
              <div id="session-title-error">
                <ErrorNotice
                  error={headingError?.key === headingKey ? headingError.error : undefined}
                />
              </div>
              {!id ? (
                <NewConversation />
              ) : selected?.session ? (
                <SessionConversation
                  key={`${state.connection?.id}:${state.connection?.authority}:${selected.id}`}
                  id={selected.id}
                />
              ) : (
                <div className="page">
                  {state.connectionIssue ? null : selected?.error ? (
                    <Button
                      variant="secondary"
                      onClick={() => void action.run(async () => state.controller?.reconnect(id))}
                    >
                      Retry opening session
                    </Button>
                  ) : (
                    <Loading label="Opening session…" fill />
                  )}
                  <ErrorNotice error={selected?.error} />
                </div>
              )}
            </SessionContent>
            {desktop && (editorTabs.keys.length > 0 || shown.wide) && (
              // Hidden, the workbench stays, with its files, and its terminals attached to their
              // shells.
              <div className="work-area" hidden={!shown.wide}>
                <PanelResizeHandle
                  side="conversation"
                  value={columns.conversation.width}
                  min={MAIN_MIN}
                  max={columns.conversation.max}
                  onResize={(width) => setResizing({ side: 'conversation', width })}
                  onCommit={(width) => commitWidth('conversation', width)}
                  onReset={() => commitWidth('conversation', undefined)}
                  onCancel={() => setResizing(undefined)}
                />
                <Workbench place={filesPlace} full={false} shown={shown.wide} onHide={() => {}} />
              </div>
            )}
            {shownPanel && (
              <aside
                id="session-panel"
                className="session-details-panel"
                aria-label={PANEL_TITLES[shownPanel]}
              >
                <PanelResizeHandle
                  side="panel"
                  value={columns.panel.width}
                  min={PANEL_WIDTH.min}
                  max={columns.panel.max}
                  onResize={(width) => setResizing({ side: 'panel', width })}
                  onCommit={(width) => commitWidth('panel', width)}
                  onReset={() => commitWidth('panel', undefined)}
                  onCancel={() => setResizing(undefined)}
                />
                {shownPanel === 'files' ? (
                  <div className="details-panel-body headed-panel-body">
                    <FileBrowser
                      key={filesPlace}
                      place={filesPlace}
                      start={filesStart}
                      keep={Boolean(sessionId)}
                      target={target}
                    />
                  </div>
                ) : shownPanel === 'git' ? (
                  <div className="details-panel-body headed-panel-body">
                    <GitPanel key={filesPlace} place={filesPlace} start={filesStart} />
                  </div>
                ) : (
                  selected?.session && (
                    <div
                      className={`details-panel-body ${shownPanel === 'tasks' ? 'headed-panel-body' : ''}`}
                    >
                      <SessionDetails
                        key={selected.id}
                        session={selected.session}
                        tab={shownPanel}
                      />
                    </div>
                  )
                )}
              </aside>
            )}
            {desktop && (
              <SessionRail
                panels={panels}
                shown={shownPanel}
                onPanel={togglePanel}
                running={runningTasks}
                buttons={panelButtons}
              />
            )}
            {!desktop && (editorTabs.keys.length > 0 || mobileWorkbench) && (
              <div className="code-sheet" hidden={!mobileWorkbench}>
                <Workbench
                  place={filesPlace}
                  full
                  shown={mobileWorkbench}
                  onHide={() => setAsked(undefined)}
                />
              </div>
            )}
            {!desktop && (
              <>
                <Dialog
                  open={files}
                  onOpenChange={(open) => showPanel(open ? filesTab : undefined)}
                  title={PANEL_TITLES[filesTab]}
                  placement="right"
                  className="files-sheet"
                  headerActions={
                    filesTab === 'files' ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Git"
                        title="Git"
                        onClick={() => setFilesTab('git')}
                      >
                        <GitCompareArrows size={18} />
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Files"
                        title="Files"
                        onClick={() => setFilesTab('files')}
                      >
                        <FolderOpen size={18} />
                      </Button>
                    )
                  }
                >
                  <div id="session-files" className="files-sheet-body">
                    {filesTab === 'files' ? (
                      <FileBrowser
                        key={filesPlace}
                        place={filesPlace}
                        start={filesStart}
                        keep={Boolean(sessionId)}
                        target={target}
                      />
                    ) : (
                      <GitPanel key={filesPlace} place={filesPlace} start={filesStart} />
                    )}
                  </div>
                </Dialog>
                <Dialog
                  open={details}
                  onOpenChange={(open) => showPanel(open ? panelTab : undefined)}
                  title="Session details"
                  placement="right"
                >
                  <div id="session-details">
                    {selected?.session && (
                      <SidePanel
                        key={selected.id}
                        session={selected.session}
                        tab={panelTab}
                        onTab={setPanelTab}
                      />
                    )}
                  </div>
                </Dialog>
              </>
            )}
          </>
        )}
      </div>
    </WorkspaceProvider>
  );
}
function SessionActions({
  session,
  running,
  deleting,
}: {
  session: Schema['SessionResponse'];
  running: boolean;
  deleting: boolean;
}) {
  const { api, controller } = useConnection();
  const runtime = useRuntime();
  const canWrite = useCan('sessions:w');
  const [menu, setMenu] = useState(false);
  const collisionPadding = useOverlayPadding();
  const [dialog, setDialog] = useState('');
  const dialogIntent = useRef('');
  // Finding text starts once the menu has closed, to keep the focus it takes.
  const finding = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [workingDirectory, setWorkingDirectory] = useState('');
  const [turns, setTurns] = useState(1);
  const [instructions, setInstructions] = useState('');
  const [keep, setKeep] = useState(false);
  const action = useAction();
  const mutable = canWrite && !session.parent_id;
  function openAction(name: string) {
    action.reset();
    dialogIntent.current = name;
    setDialog(name);
    setMenu(false);
  }
  function closeAction() {
    dialogIntent.current = '';
    setDialog('');
  }
  useShortcut(
    'deleteSession',
    () => openAction('delete'),
    canWrite && !running && !deleting && !action.busy,
  );
  function exportSession() {
    openAction('export');
    void action.run(async () => {
      if (!api) return;
      download(await api.blob(sessionPath(session.id) + '/export'), `meka-${session.id}.json`);
      closeAction();
    });
  }
  async function togglePin() {
    const result = await action.run(async () =>
      controller?.patchSettings(session.id, { pinned: !session.pinned_at }),
    );
    if (!result && runtime.getSnapshot().controller === controller) {
      dialogIntent.current = 'pin';
      setDialog('pin');
    }
  }
  async function remove() {
    await action.run(async () => {
      if (!controller || !canWrite || running || deleting) return;
      // Its files' changes would have nowhere to be saved from.
      const unsaved = saveFirst(
        editorStore(runtime).dirtyIn(session.id).length,
        ' in this session',
      );
      if (unsaved) throw new Error(unsaved);
      const deleted = await controller.deleteSession(session.id);
      if (!deleted.length || runtime.getSnapshot().controller !== controller) return;
      editorStore(runtime).forget(deleted);
      closeAction();
      if (deleted.some((id) => location.hash === `#/sessions/${encodeURIComponent(id)}`))
        location.hash = '/sessions';
    });
  }
  async function execute(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      if (!api) return;
      if (dialog === 'fork') {
        const result = await api.mutate<Schema['SessionResponse']>(
          'POST',
          sessionPath(session.id) + '/fork',
          (workingDirectory
            ? { working_directory: workingDirectory }
            : {}) satisfies Schema['ForkSessionBody'],
        );
        runtime.storage.showProject(result.project);
        location.hash = '/sessions/' + result.id;
        closeAction();
      } else if (dialog === 'rewind') {
        return controller?.rewindLast(session.id, turns);
      } else if (dialog === 'compact') {
        await controller?.attend(session.id);
        const result = await api.mutate<Schema['HistoryItem']>(
          'POST',
          sessionPath(session.id) + '/compact',
          {
            ...(instructions ? { instructions } : {}),
            ...(keep ? { keep_recent: true } : {}),
          } satisfies Schema['CompactRequestBody'],
        );
        await controller?.refresh(session.id, true);
        return result;
      }
      await runtime.queries.invalidateQueries();
    });
  }
  return (
    <>
      <DropdownMenu.Root open={menu} onOpenChange={setMenu} modal={false}>
        <DropdownMenu.Trigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            size="icon"
            disabled={action.busy || deleting}
            aria-label="Session actions"
            title="Session actions"
          >
            <Ellipsis size={20} />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="menu-panel"
            align="end"
            sideOffset={6}
            collisionPadding={collisionPadding}
            onCloseAutoFocus={(event) => {
              if (dialogIntent.current || finding.current) event.preventDefault();
              if (finding.current) findInConversation();
              finding.current = false;
            }}
          >
            <SessionMetadataItems
              menu={DropdownMenu}
              session={session}
              disabled={action.busy || deleting}
              onRename={() => openAction('rename')}
              onPin={() => void togglePin()}
            />
            <DropdownMenu.Item
              className="menu-item"
              aria-keyshortcuts={shortcutAttribute('find')}
              title={`Find (${shortcutHint('find')})`}
              onSelect={() => {
                finding.current = true;
              }}
            >
              Find
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="menu-item"
              disabled={!canWrite || running}
              onSelect={() => openAction('fork')}
            >
              Fork session
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="menu-item"
              disabled={!mutable || running}
              onSelect={() => openAction('compact')}
            >
              Compact context
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="menu-item"
              disabled={!mutable || running}
              onSelect={() => openAction('rewind')}
            >
              Rewind conversation
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item className="menu-item" onSelect={() => openAction('tools')}>
              Available tools
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item
              className="menu-item"
              disabled={action.busy || running}
              onSelect={() => exportSession()}
            >
              <Export size={14} />
              Export archive
            </DropdownMenu.Item>
            <DropdownMenu.Separator className="menu-separator" />
            <DropdownMenu.Item
              className="menu-item menu-item-danger"
              disabled={!canWrite || running}
              aria-keyshortcuts={shortcutAttribute('deleteSession')}
              title={`Delete session (${shortcutHint('deleteSession')})`}
              onSelect={() => openAction('delete')}
            >
              Delete session
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      {dialog === 'rename' && (
        <SessionRenameDialog session={session} onClose={closeAction} trigger={trigger} />
      )}
      <SessionDeleteDialog
        title={session.title}
        open={dialog === 'delete'}
        onOpenChange={(open) => {
          if (!open) closeAction();
        }}
        onDelete={() => void remove()}
        disabled={!canWrite || running || deleting}
        busy={action.busy}
        error={action.error}
        trigger={trigger}
      />
      <Dialog
        open={Boolean(dialog) && dialog !== 'rename' && dialog !== 'delete'}
        onOpenChange={(open) => {
          if (!open) closeAction();
        }}
        title={
          dialog === 'pin'
            ? 'Could not update pin'
            : dialog === 'fork'
              ? 'Fork session'
              : dialog === 'compact'
                ? 'Compact context'
                : dialog === 'export'
                  ? 'Export session'
                  : dialog === 'tools'
                    ? 'Available tools'
                    : 'Rewind conversation'
        }
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (document.activeElement === document.body) trigger.current?.focus();
        }}
      >
        {dialog === 'pin' ? (
          <ErrorNotice error={action.error} />
        ) : dialog === 'tools' ? (
          <SessionTools sessionId={session.id} />
        ) : dialog === 'export' ? (
          <>
            {action.busy && <Loading label="Preparing download…" />}
            <ErrorNotice error={action.error} />
          </>
        ) : (
          <form className="form-stack" onSubmit={(event) => void execute(event)}>
            {dialog === 'fork' && (
              <WorkingDirectoryField
                value={workingDirectory}
                start={session.working_directory ?? ''}
                disabled={action.busy}
                onChange={setWorkingDirectory}
              />
            )}
            {dialog === 'rewind' && (
              <>
                <p className="notice">
                  Remove the last turns from this conversation. Export a copy first if needed.
                </p>
                <Field label="Turns to remove">
                  <input
                    type="number"
                    min="1"
                    required
                    value={turns}
                    onChange={(event) => setTurns(Number(event.target.value))}
                  />
                </Field>
              </>
            )}
            {dialog === 'compact' && (
              <>
                <Field label="Compaction instructions">
                  <textarea
                    value={instructions}
                    placeholder="Optional instructions"
                    onChange={(event) => setInstructions(event.target.value)}
                  />
                </Field>
                <SwitchField label="Keep recent turns" checked={keep} onCheckedChange={setKeep} />
              </>
            )}

            <ErrorNotice error={action.error} />
            {action.result !== undefined && (
              <div role="status">
                <ActionResult value={action.result} />
              </div>
            )}
            <Button
              type="submit"
              variant={dialog === 'rewind' ? 'destructive' : 'default'}
              disabled={action.busy}
            >
              {action.busy
                ? 'Working…'
                : dialog === 'rewind'
                  ? 'Confirm rewind'
                  : dialog === 'fork'
                    ? 'Create fork'
                    : 'Compact now'}
            </Button>
          </form>
        )}
      </Dialog>
    </>
  );
}
function ActionResult({ value }: { value: unknown }) {
  if (!value || typeof value !== 'object') return <Json value={value} />;
  // A rewind or a compaction answers with its item as the history lists it.
  const item = 'type' in value ? (value as Schema['HistoryItem']) : undefined;
  return (
    <div className="action-result">
      {item?.type === 'rewind' ? (
        <p>
          Removed {item.turns} {item.turns === 1 ? 'turn' : 'turns'}.
        </p>
      ) : item?.type === 'compaction' ? (
        <p>{compactionNote(item)}</p>
      ) : null}
      <details>
        <summary>Result details</summary>
        <Json value={value} />
      </details>
    </div>
  );
}
function SessionTools({ sessionId }: { sessionId: string }) {
  const tools = useResource<Schema['ToolsResponse']>(sessionPath(sessionId) + '/tools');
  return (
    <div>
      <ErrorNotice error={tools.error} />
      {tools.isPending && <Loading label="Loading available tools…" fill />}
      {tools.data?.tools.length === 0 && <Empty title="No tool catalog available" />}
      {tools.data?.tools.map((tool) => (
        <article className="tool-catalog-entry" key={tool.name}>
          <h3>
            {tool.name} <span className="badge">{tool.required_permission}</span>
            {tool.deferred && <span className="badge">Deferred</span>}
          </h3>
          <p>{tool.description}</p>
        </article>
      ))}
    </div>
  );
}
/** The panels of what the session works on, there for a new conversation's folder too. */
const WORKSPACE_PANELS = ['files', 'git'] as const satisfies readonly Panel[];
type WorkspacePanel = (typeof WORKSPACE_PANELS)[number];

function isWorkspacePanel(panel: Panel): panel is WorkspacePanel {
  return (WORKSPACE_PANELS as readonly Panel[]).includes(panel);
}

/** The panels that tell of a session, which a narrow screen shows together in one sheet. */
type DetailsTab = Exclude<Panel, WorkspacePanel>;

/**
 * How many of the session `id`'s background tasks are running: read as it opens, as its turns
 * start and end, which is when tasks start and report, and every few seconds while some run.
 */
function useRunningTasks(id: string | undefined, turning: boolean) {
  const [polling, setPolling] = useState(false);
  const tasks = useResource<Schema['BackgroundTasksResponse']>(
    '/v1/tasks',
    id ? { session: id } : undefined,
    Boolean(id),
    polling ? 5000 : 120_000,
  );
  const running = tasks.data?.tasks.filter((task) => task.status === 'running').length ?? 0;
  if (polling !== running > 0) setPolling(running > 0);
  const seen = useRef(turning);
  const refetch = tasks.refetch;
  useEffect(() => {
    if (seen.current === turning) return;
    seen.current = turning;
    if (id) void refetch();
  }, [turning, id, refetch]);
  return id ? running : 0;
}

/** The session details sheet, on a narrow screen: a session's context, tasks, and schedules. */
function SidePanel({
  session,
  tab,
  onTab,
}: {
  session: Schema['SessionResponse'];
  tab: DetailsTab;
  onTab: (tab: DetailsTab) => void;
}) {
  const canSchedule = useCan('schedule:r');
  const tabs: DetailsTab[] = ['context', 'tasks', ...(canSchedule ? (['schedules'] as const) : [])];
  return (
    <div className="stack side-panel">
      <div className="detail-tabs" role="group" aria-label="Session details views">
        {tabs.map((name) => (
          <Button
            key={name}
            variant={tab === name ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={tab === name}
            onClick={() => onTab(name)}
          >
            {name[0]?.toUpperCase()}
            {name.slice(1)}
          </Button>
        ))}
      </div>
      <SessionDetails session={session} tab={tab} />
    </div>
  );
}

function SessionDetails({ session, tab }: { session: Schema['SessionResponse']; tab: DetailsTab }) {
  const { api, connection } = useConnection();
  const runtime = useRuntime();
  const canWrite = useCan('sessions:w');
  const action = useAction();
  // The message box's meter reads it again whenever Meka measures it.
  const context = useSessionContext(session.id, { enabled: tab === 'context' });
  const tasks = useResource<Schema['BackgroundTasksResponse']>(
    '/v1/tasks',
    { session: session.id },
    tab === 'tasks',
    5000,
  );
  const [allTasks, setAllTasks] = useState(false);
  const shownTasks = tasks.data?.tasks.filter((task) => allTasks || task.status === 'running');
  if (tab === 'tasks')
    return (
      <div className="session-tasks">
        <PanelViews
          label="Tasks shown"
          shown={allTasks ? 'all' : 'running'}
          onShow={(view) => setAllTasks(view === 'all')}
          views={[
            { id: 'running', name: 'Running' },
            { id: 'all', name: 'All' },
          ]}
        />
        <div className="stack">
          <ErrorNotice error={tasks.error ?? action.error} />
          {shownTasks?.map((task) => (
            <article className="panel task-card" key={task.id}>
              <header className="card-heading">
                <span className="muted">{task.tool}</span>
                <span className="badge">{task.status}</span>
              </header>
              <FoldedText text={task.label} className="plain-text task-label" />
              {task.outcome && <FoldedText text={task.outcome} className="plain-text" />}
              <details>
                <summary>Task details and delivery</summary>
                <Json value={task} />
              </details>
              <Button
                variant="secondary"
                tone="danger"
                disabled={!canWrite || task.status !== 'running' || action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await api?.mutate('DELETE', '/v1/tasks/' + segment(task.id));
                    // No feed says so: the count beside the panels and the session list read again.
                    await runtime.queries.invalidateQueries({
                      queryKey: [connection?.id, connection?.authority, '/v1/tasks'],
                    });
                  })
                }
              >
                Cancel task
              </Button>
            </article>
          ))}
          {shownTasks?.length === 0 && (
            <Empty title={allTasks ? 'No background tasks' : 'No running tasks'} />
          )}
        </div>
      </div>
    );
  return (
    <div className="stack">
      {tab === 'context' && (
        <>
          <ErrorNotice error={context.error} />
          {context.data ? (
            <SessionContext context={context.data} session={session} />
          ) : context.isPending ? (
            <Loading fill />
          ) : null}
        </>
      )}
      {tab === 'schedules' && <SchedulesPage sessionId={session.id} />}
    </div>
  );
}

/** A page the sidebar leads to, beside it; on a phone, with the way back to the list. */
function WorkspacePage({ page }: { page: SidebarPage }) {
  const { setMobileSessionsOpen } = useSessionNavigation();
  return (
    <section
      className="workspace-page"
      aria-label={SIDEBAR_PAGES.find((each) => each.id === page)?.name}
    >
      <header className="session-toolbar page-toolbar" {...dragRegion(true)}>
        <Button variant="ghost" className="mobile-back" onClick={() => setMobileSessionsOpen(true)}>
          <ChevronLeft size={18} aria-hidden="true" />
          <span>Sessions</span>
        </Button>
      </header>
      <Suspense fallback={<Loading fill />}>
        {page === 'projects' ? (
          <ProjectsPage />
        ) : page === 'schedules' ? (
          <SchedulesPage />
        ) : (
          <ResourcesPage kind={page === 'memory' ? 'memory' : 'skills'} />
        )}
      </Suspense>
    </section>
  );
}

export function SessionRoute() {
  const { sessionId } = useParams({ strict: false });
  const page = sidebarPage(useLocation().pathname);
  // Switching servers leaves the address's session before the router follows. Mounted for the
  // new connection, never open a session the address no longer names; it belongs elsewhere.
  const [left, setLeft] = useState(() =>
    sessionId &&
    window.location.hash.split('?')[0] !== '#/sessions/' + encodeURIComponent(sessionId)
      ? sessionId
      : undefined,
  );
  if (left && sessionId !== left) setLeft(undefined);
  const id = sessionId === left ? undefined : sessionId;
  const { storage } = useRuntime();
  const connection = useConnection().connection?.id;
  useEffect(() => {
    if (connection && id) storage.keepLastSession(connection, id);
  }, [storage, connection, id]);
  return <SessionsPage id={id} page={page} />;
}

/**
 * The address of the session this browser had open last, where the desktop app opens its window:
 * on to that session, or to a new conversation when there is none or Meka no longer has it. Where
 * it goes takes this address's place in the history.
 */
export function LastSessionRoute() {
  const { api, connection } = useConnection();
  const { storage } = useRuntime();
  const navigate = useNavigate();
  const last = connection && storage.lastSession(connection.id);
  useEffect(() => {
    const leaving = new AbortController();
    const open = (id: string | undefined) => {
      if (leaving.signal.aborted) return;
      void (id
        ? navigate({ to: '/sessions/$sessionId', params: { sessionId: id }, replace: true })
        : navigate({ to: '/sessions', replace: true }));
    };
    if (!api || !last) open(undefined);
    else
      api.get(sessionPath(last), undefined, leaving.signal).then(
        () => open(last),
        // Only Meka's word that it is gone gives the session up: its page tells of any other
        // failure, and offers to try again.
        (error: unknown) =>
          open(error instanceof ApiError && error.status === 404 ? undefined : last),
      );
    return () => leaving.abort();
  }, [api, last, navigate]);
  return null;
}
