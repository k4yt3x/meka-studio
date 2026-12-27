import { describe, expect, it } from 'vitest';
import { PANEL_WIDTH } from '../connections/storage';
import {
  LIST_WIDTH,
  MAIN_MIN,
  RAIL_WIDTH,
  SIDEBAR_RAIL_WIDTH,
  WIDE_WIDTH,
  afterOpening,
  fitsBoth,
  standingAsk,
  workspaceAsked,
  workspaceLayout,
  workspaceShown,
  type LastOpened,
  type WorkspaceShown,
} from './workspace-layout';

const widths = { list: 236, panel: 400, conversation: 480 };
// All that is asked for shows, unless a test says otherwise.
const layout = (width: number, shown: WorkspaceShown, collapsed = false) =>
  workspaceLayout({ width, collapsed, desired: widths, asked: shown, shown });
/** The widths a layout gives the list, the conversation and the panel. */
const given = (columns: ReturnType<typeof layout>) => ({
  list: columns.list.width,
  conversation: columns.conversation.width,
  panel: columns.panel.width,
});

describe('workspace layout', () => {
  it('gives the conversation the rest beside the list and the rail', () => {
    const columns = layout(1200, { panel: false, wide: false });
    expect(columns.listCollapsed).toBe(false);
    expect(columns.columns).toBe('var(--sessions-width) minmax(0, 1fr) var(--rail-width)');
  });

  it('keeps the list beside a panel down to their narrowest, and collapses it below', () => {
    const fits = RAIL_WIDTH + LIST_WIDTH.min + MAIN_MIN + PANEL_WIDTH.min;
    expect(layout(fits, { panel: true, wide: false }).listCollapsed).toBe(false);
    const narrow = layout(fits - 1, { panel: true, wide: false });
    expect(narrow.listCollapsed).toBe(true);
    expect(narrow.columns).toBe(
      'var(--sidebar-rail-width) minmax(0, 1fr) var(--panel-width) var(--rail-width)',
    );
    expect(narrow.panel.width).toBe(400);
  });

  it('sets the conversation beside the workbench, which takes the rest', () => {
    const columns = layout(1300, { panel: false, wide: true });
    expect(columns.listCollapsed).toBe(false);
    expect(columns.columns).toBe(
      'var(--sessions-width) var(--conversation-width) minmax(0, 1fr) var(--rail-width)',
    );
    expect(columns.conversation).toEqual({
      width: 480,
      max: 1300 - RAIL_WIDTH - 236 - WIDE_WIDTH.min,
    });
  });

  it('keeps the list beside the workbench and a panel down to their narrowest', () => {
    const all = { panel: true, wide: true };
    const fits = RAIL_WIDTH + LIST_WIDTH.min + MAIN_MIN + WIDE_WIDTH.min + PANEL_WIDTH.min;
    const tight = layout(fits, all);
    expect(tight.listCollapsed).toBe(false);
    expect(given(tight)).toEqual({
      list: LIST_WIDTH.min,
      conversation: MAIN_MIN,
      panel: PANEL_WIDTH.min,
    });
    expect(layout(fits - 1, all).listCollapsed).toBe(true);
    // Shown by hand, it stays where it does not fit.
    expect(
      workspaceLayout({
        width: fits - 1,
        collapsed: false,
        shownByHand: true,
        desired: widths,
        asked: all,
        shown: all,
      }).listCollapsed,
    ).toBe(false);
  });

  it('narrows the workbench first, then the conversation, the panel, and the list last', () => {
    const all = { panel: true, wide: true };
    // Everything as asked, and the workbench at its least.
    const asked = RAIL_WIDTH + 236 + 480 + WIDE_WIDTH.min + 400;
    expect(given(layout(asked, all))).toEqual({ list: 236, conversation: 480, panel: 400 });
    expect(given(layout(asked - 100, all))).toEqual({ list: 236, conversation: 380, panel: 400 });
    // The conversation at its least, 140 narrower, the panel gives the next 100.
    expect(given(layout(asked - 240, all))).toEqual({
      list: 236,
      conversation: MAIN_MIN,
      panel: 300,
    });
    // The panel at its least, 120 narrower, the list gives the next 30.
    expect(given(layout(asked - 290, all))).toEqual({
      list: 206,
      conversation: MAIN_MIN,
      panel: PANEL_WIDTH.min,
    });
  });

  it('narrows the conversation, not below its least, to leave the workbench its least', () => {
    const columns = layout(1000, { panel: false, wide: true }, true);
    expect(columns.conversation.width).toBe(480);
    const tight = layout(RAIL_WIDTH + SIDEBAR_RAIL_WIDTH + MAIN_MIN + WIDE_WIDTH.min + 20, {
      panel: false,
      wide: true,
    });
    expect(tight.conversation.width).toBe(MAIN_MIN + 20);
    const tiny = layout(600, { panel: false, wide: true });
    expect(tiny.conversation.width).toBe(MAIN_MIN);
  });

  it('halves the room between the conversation and the workbench when no width is asked', () => {
    const even = (width: number, shown: WorkspaceShown) =>
      workspaceLayout({
        width,
        collapsed: false,
        desired: { ...widths, conversation: undefined },
        asked: shown,
        shown,
      }).conversation.width;
    // Beside the list alone, then beside a side panel too, as wide as the window makes them.
    expect(even(1600, { panel: false, wide: true })).toBe((1600 - RAIL_WIDTH - 236) / 2);
    expect(even(1920, { panel: true, wide: true })).toBe((1920 - RAIL_WIDTH - 236 - 400) / 2);
    expect(even(1300, { panel: true, wide: true })).toBeLessThan(
      even(1920, { panel: true, wide: true }),
    );
    // A room too small to halve leaves the workbench its least, then the conversation its own.
    const tight = RAIL_WIDTH + 236 + MAIN_MIN + WIDE_WIDTH.min;
    expect(even(tight + 10, { panel: false, wide: true })).toBe(MAIN_MIN + 10);
    expect(even(tight, { panel: false, wide: true })).toBe(MAIN_MIN);
    // A width asked for stands, whatever the window.
    expect(layout(1920, { panel: true, wide: true }).conversation.width).toBe(480);
  });

  it('lets the panel and the list widen as far beside an even split wherever they stand', () => {
    const most = (panel: number) =>
      workspaceLayout({
        width: 1600,
        collapsed: false,
        desired: { list: 236, panel, conversation: undefined },
        asked: { panel: true, wide: true },
        shown: { panel: true, wide: true },
      });
    // Down to the conversation's least and the workbench's, not to half of what is left now.
    const room = 1600 - RAIL_WIDTH - 236;
    expect(most(300).panel.max).toBe(room - MAIN_MIN - WIDE_WIDTH.min);
    expect(most(500).panel.max).toBe(most(300).panel.max);
    expect(most(500).list.max).toBe(1600 - RAIL_WIDTH - MAIN_MIN - WIDE_WIDTH.min - 500);
  });

  it('narrows the panel to its least before the conversation', () => {
    const columns = layout(RAIL_WIDTH + SIDEBAR_RAIL_WIDTH + MAIN_MIN + 300, {
      panel: true,
      wide: false,
    });
    expect(columns.panel.width).toBe(300);
    expect(columns.panel.max).toBe(300);
  });

  it('honours a list collapsed by hand', () => {
    expect(layout(2000, { panel: false, wide: false }, true).listCollapsed).toBe(true);
  });
});

describe('what shows beside the conversation', () => {
  // The narrowest window the workbench and a side panel both fit in.
  const both = SIDEBAR_RAIL_WIDTH + RAIL_WIDTH + MAIN_MIN + WIDE_WIDTH.min + PANEL_WIDTH.min;
  const shows = (
    change: Partial<
      Parameters<typeof workspaceAsked>[0] & { width: number; lastOpened: LastOpened }
    > = {},
  ) => {
    const all = {
      width: both,
      tabs: true,
      hidden: false,
      empty: false,
      panel: true,
      lastOpened: 'panel' as LastOpened,
      ...change,
    };
    return workspaceShown({
      width: all.width,
      asked: workspaceAsked(all),
      lastOpened: all.lastOpened,
    });
  };

  it('shows the workbench and the panel where both fit, and the one opened last where not', () => {
    expect(shows()).toEqual({ panel: true, wide: true });
    expect(shows({ width: both - 1 })).toEqual({ panel: true, wide: false });
    expect(shows({ width: both - 1, lastOpened: 'workbench' })).toEqual({
      panel: false,
      wide: true,
    });
  });

  it('shows each alone where the other is not asked for', () => {
    expect(shows({ width: both - 1, panel: false })).toEqual({ panel: false, wide: true });
    expect(shows({ width: both - 1, tabs: false, lastOpened: 'workbench' })).toEqual({
      panel: true,
      wide: false,
    });
  });

  it('keeps a workbench hidden by hand out of sight, the panel taking its room', () => {
    expect(shows({ hidden: true })).toEqual({ panel: true, wide: false });
    expect(shows({ hidden: true, width: both - 1, lastOpened: 'workbench' })).toEqual({
      panel: true,
      wide: false,
    });
    expect(shows({ hidden: true, panel: false })).toEqual({ panel: false, wide: false });
  });

  it('shows a workbench with no tabs only while it is asked for, hidden before or not', () => {
    expect(shows({ tabs: false })).toEqual({ panel: true, wide: false });
    expect(shows({ tabs: false, empty: true })).toEqual({ panel: true, wide: true });
    expect(shows({ tabs: false, empty: true, hidden: true })).toEqual({ panel: true, wide: true });
    // Asked for with no tabs says nothing of one with tabs, hidden by hand.
    expect(shows({ empty: true, hidden: true })).toEqual({ panel: true, wide: false });
  });
});

const all = { panel: true, wide: true };
/** The narrowest window the list fits in beside `beside`. */
const listFits = (beside: WorkspaceShown) =>
  RAIL_WIDTH +
  LIST_WIDTH.min +
  MAIN_MIN +
  (beside.wide ? WIDE_WIDTH.min : 0) +
  (beside.panel ? PANEL_WIDTH.min : 0);

describe('a window made narrower', () => {
  /** What shows at `width` of the list, the workbench and the side panel. */
  const showing = (
    width: number,
    asked: WorkspaceShown,
    lastOpened: LastOpened,
    shownByHand = false,
  ) => {
    const shown = workspaceShown({ width, asked, lastOpened });
    const columns = workspaceLayout({
      width,
      collapsed: false,
      shownByHand,
      desired: widths,
      asked,
      shown,
    });
    return { list: !columns.listCollapsed, wide: shown.wide, panel: shown.panel };
  };

  it('only takes away, whatever is asked for and whichever was opened last', () => {
    for (const panel of [false, true])
      for (const wide of [false, true])
        for (const lastOpened of ['panel', 'workbench'] as const)
          for (const shownByHand of [false, true]) {
            const asked = { panel, wide };
            let before = showing(2000, asked, lastOpened, shownByHand);
            for (let width = 1999; width > 820; width--) {
              const now = showing(width, asked, lastOpened, shownByHand);
              for (const part of ['list', 'wide', 'panel'] as const)
                expect(
                  before[part] || !now[part],
                  `the ${part} came back at ${width}, of ${JSON.stringify(asked)}, ${lastOpened} last`,
                ).toBe(true);
              before = now;
            }
          }
  });

  it('folds the list first, then leaves the one opened last, the list still folded', () => {
    const fits = listFits(all);
    expect(showing(fits, all, 'workbench')).toEqual({ list: true, wide: true, panel: true });
    expect(showing(fits - 1, all, 'workbench')).toEqual({ list: false, wide: true, panel: true });
    // The list would fit beside the one left, and stays folded: the other is still asked for.
    expect(fitsBoth(listFits({ panel: false, wide: true }))).toBe(false);
    expect(showing(listFits({ panel: false, wide: true }), all, 'workbench')).toEqual({
      list: false,
      wide: true,
      panel: false,
    });
    expect(showing(listFits({ panel: true, wide: false }), all, 'panel')).toEqual({
      list: false,
      wide: false,
      panel: true,
    });
  });
});

describe('what is opened by hand', () => {
  // The narrowest window the workbench and a side panel both fit in.
  const both = SIDEBAR_RAIL_WIDTH + RAIL_WIDTH + MAIN_MIN + WIDE_WIDTH.min + PANEL_WIDTH.min;
  const open = (
    opened: Parameters<typeof afterOpening>[0],
    width: number,
    asked: WorkspaceShown,
    lastOpened: LastOpened = 'workbench',
  ) => afterOpening(opened, { width, asked, lastOpened });

  it('closes the workbench or the side panel for the other where both do not fit', () => {
    const workbench = { panel: false, wide: true };
    const panel = { panel: true, wide: false };
    expect(open('panel', both, workbench)).toEqual({ ...all, listByHand: false });
    expect(open('panel', both - 1, workbench)).toEqual({ ...panel, listByHand: false });
    expect(open('workbench', both, panel)).toEqual({ ...all, listByHand: false });
    expect(open('workbench', both - 1, panel)).toEqual({ ...workbench, listByHand: false });
  });

  it('shows the list beside the one that shows, and closes the one out of sight', () => {
    expect(open('list', both - 1, all, 'panel')).toEqual({
      panel: true,
      wide: false,
      listByHand: false,
    });
    expect(open('list', both - 1, all, 'workbench')).toEqual({
      panel: false,
      wide: true,
      listByHand: false,
    });
  });

  it('closes the side panel for the list where the list does not fit beside it', () => {
    expect(open('list', listFits(all), all)).toEqual({ ...all, listByHand: false });
    // The workbench stays, holding its tabs.
    expect(open('list', listFits(all) - 1, all)).toEqual({
      panel: false,
      wide: true,
      listByHand: false,
    });
    const panel = { panel: true, wide: false };
    expect(open('list', listFits(panel), panel)).toEqual({ ...panel, listByHand: false });
    expect(open('list', listFits(panel) - 1, panel)).toEqual({
      panel: false,
      wide: false,
      listByHand: false,
    });
  });

  it('shows the list by hand, narrowing the workbench, where it does not fit beside it', () => {
    const workbench = { panel: false, wide: true };
    expect(open('list', listFits(workbench), workbench).listByHand).toBe(false);
    expect(open('list', listFits(workbench) - 1, workbench)).toEqual({
      ...workbench,
      listByHand: true,
    });
  });

  it('leaves what was opened in sight, and nothing asked for out of it', () => {
    for (const opened of ['list', 'panel', 'workbench'] as const)
      for (const panel of [false, true])
        for (const wide of [false, true])
          for (const lastOpened of ['panel', 'workbench'] as const)
            for (let width = 821; width <= 1500; width++) {
              const after = open(opened, width, { panel, wide }, lastOpened);
              const asked = { panel: after.panel, wide: after.wide };
              const shown = workspaceShown({
                width,
                asked,
                lastOpened: opened === 'list' ? lastOpened : opened,
              });
              const columns = workspaceLayout({
                width,
                collapsed: false,
                shownByHand: after.listByHand,
                desired: widths,
                asked,
                shown,
              });
              const state = `${opened} opened at ${width}, of ${JSON.stringify({ panel, wide })}`;
              expect(shown, state).toEqual(asked);
              if (opened === 'panel') expect(shown.panel, state).toBe(true);
              if (opened === 'workbench') expect(shown.wide, state).toBe(true);
              if (opened === 'list') expect(columns.listCollapsed, state).toBe(false);
            }
  });
});

describe('the workbench asked for', () => {
  const asked = { place: 's1', emptied: 2, sheet: true };

  it('stands in its place until the place loses its last tab', () => {
    expect(standingAsk(asked, 's1', 2)).toBe(asked);
    expect(standingAsk(asked, 's1', 3)).toBeUndefined();
    expect(standingAsk(asked, 's2', 2)).toBeUndefined();
    expect(standingAsk(undefined, 's1', 0)).toBeUndefined();
  });
});
