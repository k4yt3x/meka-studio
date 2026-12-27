import { CONVERSATION_COLUMN, PANEL_WIDTH, type Panel } from '../connections/storage';

export const PANEL_TITLES: Record<Panel, string> = {
  files: 'Files',
  git: 'Git',
  context: 'Context',
  tasks: 'Tasks',
  schedules: 'Schedules',
};

/** The narrowest the conversation gets beside what is open. */
export const MAIN_MIN = CONVERSATION_COLUMN.min;
export const LIST_WIDTH = { default: 236, min: 180, max: 480 } as const;
/** The column of the panels' buttons, at the right. */
export const RAIL_WIDTH = 44;
/** The sidebar collapsed: its column of icons, at the left, as wide as the panels'. */
export const SIDEBAR_RAIL_WIDTH = RAIL_WIDTH;
/** The workbench beside the conversation: the narrowest it gets. */
export const WIDE_WIDTH = { min: 360 } as const;

export type WorkspaceSide = 'sessions' | 'panel' | 'conversation';

/**
 * The widths asked for: saved, or being dragged. With none for the conversation, it and the
 * workbench share their room evenly.
 */
export interface WorkspaceWidths {
  list: number;
  panel: number;
  conversation: number | undefined;
}

/**
 * What is beside the conversation, asked for or showing: the side panel, and the workbench, which
 * takes the conversation's side.
 */
export interface WorkspaceShown {
  panel: boolean;
  wide: boolean;
}

/** Which of the workbench and the side panel was opened last. */
export type LastOpened = 'panel' | 'workbench';

/** What is opened by hand: one of those, or the session list. */
export type Opened = 'list' | LastOpened;

/**
 * The workbench asked for, by hand or as a tab opened in it: in which place, how many times that
 * place's last tab had closed by then, and whether over the screen, as a phone shows it.
 */
export interface WorkbenchAsked {
  place: string;
  emptied: number;
  sheet: boolean;
}

/**
 * `asked`, while it stands: in the place it was asked for, until that place's last tab closes. So
 * a workbench shown with no tabs, or over a phone's screen, goes with the last of its tabs, and is
 * not there again when the place next has one.
 */
export function standingAsk(asked: WorkbenchAsked | undefined, place: string, emptied: number) {
  return asked?.place === place && asked.emptied === emptied ? asked : undefined;
}

/**
 * What is asked for beside the conversation on a wide screen: the side panel, where one is chosen,
 * and the workbench. A workbench with tabs is asked for unless hidden by hand; one with none, only
 * while it was asked for.
 */
export function workspaceAsked({
  tabs,
  hidden,
  empty,
  panel,
}: {
  /** Whether the workbench has tabs. */
  tabs: boolean;
  /** Whether the workbench was hidden by hand. */
  hidden: boolean;
  /** Whether the workbench was asked for with no tabs. */
  empty: boolean;
  /** Whether a side panel is chosen. */
  panel: boolean;
}): WorkspaceShown {
  return { panel, wide: tabs ? !hidden : empty };
}

/**
 * Whether the workbench and a side panel both fit beside the conversation at `width`, each at its
 * narrowest, the session list folded.
 */
export function fitsBoth(width: number) {
  return width >= SIDEBAR_RAIL_WIDTH + RAIL_WIDTH + MAIN_MIN + WIDE_WIDTH.min + PANEL_WIDTH.min;
}

/** Of what is `asked` for, what shows at `width`: both where they fit, else the one opened last. */
export function workspaceShown({
  width,
  asked,
  lastOpened,
}: {
  width: number;
  asked: WorkspaceShown;
  lastOpened: LastOpened;
}): WorkspaceShown {
  const both = fitsBoth(width);
  return {
    panel: asked.panel && (both || !asked.wide || lastOpened === 'panel'),
    wide: asked.wide && (both || !asked.panel || lastOpened === 'workbench'),
  };
}

/**
 * Whether the session list fits beside `beside` at `width`, each at its narrowest: all of them
 * narrow before one gives way to another.
 */
export function fitsList(width: number, beside: WorkspaceShown) {
  return (
    width >=
    RAIL_WIDTH +
      LIST_WIDTH.min +
      MAIN_MIN +
      (beside.wide ? WIDE_WIDTH.min : 0) +
      (beside.panel ? PANEL_WIDTH.min : 0)
  );
}

/**
 * What is still asked for beside the conversation once `opened` is opened by hand at `width`, and
 * whether the session list then shows by hand, narrowing what is beside it. What does not fit
 * beside what was opened is closed, not kept for a wider window: so a window made narrower only
 * takes away, in one order, and made wider gives back in the reverse. Where the workbench and a
 * side panel do not both fit, opening one closes the other. Showing the list closes whichever of
 * the two was not showing, then the side panel where the list does not fit beside it; the workbench
 * stays, holding its tabs, and the list narrows it where that is not enough.
 */
export function afterOpening(
  opened: Opened,
  { width, asked, lastOpened }: { width: number; asked: WorkspaceShown; lastOpened: LastOpened },
): WorkspaceShown & { listByHand: boolean } {
  if (opened === 'panel')
    return { panel: true, wide: asked.wide && fitsBoth(width), listByHand: false };
  if (opened === 'workbench')
    return { panel: asked.panel && fitsBoth(width), wide: true, listByHand: false };
  const shown = workspaceShown({ width, asked, lastOpened });
  const beside = { panel: shown.panel && fitsList(width, shown), wide: shown.wide };
  return { ...beside, listByHand: !fitsList(width, beside) };
}

/**
 * The workspace's columns at `width`: the session list, or its column of icons where it is
 * collapsed, as asked or for want of room; the conversation; the workbench; the side panel; and
 * the panels' buttons. The conversation takes the width asked for it, or half the room it shares
 * with the workbench, which takes the rest. Where they are tight the workbench narrows first, then
 * the conversation, then the panel, then the list, each to its narrowest. The list collapses where
 * it does not fit beside all that is `asked` for, unless it was shown by hand: beside what is asked
 * for, not what shows, so that it does not come back as the window narrows and one of them goes.
 */
export function workspaceLayout({
  width,
  collapsed,
  shownByHand = false,
  desired,
  asked,
  shown,
}: {
  width: number;
  /** Whether the list was collapsed by hand. */
  collapsed: boolean;
  /** Whether it was shown by hand where it does not fit, to narrow what is beside it. */
  shownByHand?: boolean;
  /** The widths asked for: saved, or being dragged. */
  desired: WorkspaceWidths;
  /** What is asked for beside the conversation. */
  asked: WorkspaceShown;
  /** What of it shows. */
  shown: WorkspaceShown;
}) {
  const listCollapsed = collapsed || (!shownByHand && !fitsList(width, asked));
  // The least the conversation, and the workbench beside it, take.
  const main = shown.wide ? MAIN_MIN + WIDE_WIDTH.min : MAIN_MIN;
  const list = Math.min(
    desired.list,
    Math.max(LIST_WIDTH.min, width - RAIL_WIDTH - main - (shown.panel ? PANEL_WIDTH.min : 0)),
  );
  const room = width - RAIL_WIDTH - (listCollapsed ? SIDEBAR_RAIL_WIDTH : list);
  const panel = Math.min(
    desired.panel,
    Math.max(PANEL_WIDTH.min, Math.min(PANEL_WIDTH.max, room - main)),
  );
  const panelSpace = shown.panel ? panel : 0;
  const conversationMax = Math.max(MAIN_MIN, room - panelSpace - WIDE_WIDTH.min);
  const even = Math.floor((room - panelSpace) / 2);
  const conversation = Math.min(Math.max(MAIN_MIN, desired.conversation ?? even), conversationMax);
  // What the conversation keeps as the list or the panel widens: the width asked for it, or its
  // least where it shares the room, so how far they widen does not move as they do.
  const kept = desired.conversation === undefined ? MAIN_MIN : conversation;
  const beside = shown.wide ? kept + WIDE_WIDTH.min : MAIN_MIN;
  return {
    listCollapsed,
    list: {
      width: list,
      max: Math.max(
        LIST_WIDTH.min,
        Math.min(LIST_WIDTH.max, width - RAIL_WIDTH - beside - panelSpace),
      ),
    },
    panel: {
      width: panel,
      max: Math.max(PANEL_WIDTH.min, Math.min(PANEL_WIDTH.max, room - beside)),
    },
    conversation: { width: conversation, max: conversationMax },
    columns: [
      listCollapsed ? 'var(--sidebar-rail-width)' : 'var(--sessions-width)',
      shown.wide ? 'var(--conversation-width)' : 'minmax(0, 1fr)',
      shown.wide ? 'minmax(0, 1fr)' : undefined,
      shown.panel ? 'var(--panel-width)' : undefined,
      'var(--rail-width)',
    ]
      .filter(Boolean)
      .join(' '),
  };
}
