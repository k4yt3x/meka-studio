import { expect, it } from 'vitest';
import {
  BrowserStorage,
  CONVERSATION_FONT,
  CONVERSATION_OFFSET,
  TERMINAL_FONT,
  EDITOR_FONT,
  FILES_FONT,
  CONVERSATION_WIDTH,
  conversationAnchorIn,
  keepsDraft,
} from './storage';
function storage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
    clear: () => map.clear(),
  };
}

it('defaults to saving no data and reads older settings without their connections', () => {
  const local = storage();
  local.setItem(
    'meka-studio:v1:settings',
    JSON.stringify({
      version: 1,
      connections: [{ id: 'old', name: 'Old', endpoint: 'https://old.example/', authority: 'a' }],
      turnNotifications: true,
      theme: 'dark',
      animation: 'off',
    }),
  );
  const snapshot = new BrowserStorage(local).getSnapshot();
  expect(snapshot.theme).toBe('dark');
  expect(snapshot.animation).toBe('off');
  expect(snapshot.dataSaver).toBe(false);
  expect(snapshot).not.toHaveProperty('connections');
  expect(snapshot).not.toHaveProperty('turnNotifications');
});

it('expands thinking as it streams unless that was turned off', () => {
  const kept = (settings?: object) => {
    const local = storage();
    if (settings) local.setItem('meka-studio:v1:settings', JSON.stringify(settings));
    return new BrowserStorage(local).getSnapshot().expandThinking;
  };
  expect(kept()).toBe(true);
  expect(kept({ version: 1, theme: 'dark' })).toBe(true);
  expect(kept({ version: 1, expandThinking: false })).toBe(false);
});

it('takes shared preferences from Meka Studio, checked, and leaves this device’s own alone', () => {
  const local = storage();
  const adapter = new BrowserStorage(local);
  adapter.dataSaver(true);
  adapter.layout({ sessionsWidth: 200 });
  adapter.conversationFontSize(18);
  const changes: unknown[] = [];
  adapter.subscribe(() => changes.push(adapter.getSnapshot()));
  adapter.applyPreferences({
    theme: 'light',
    animation: 'off',
    foldSteps: false,
    conversationFontSize: 12,
    conversationOffset: 40,
    terminalFontSize: 20,
    editorFontSize: 20,
    filesFontSize: 20,
    showTurnContext: true,
    expandThinking: true,
    completionSound: 'yes',
    providerOrder: { accounts: ['work', 'work', 3], profiles: 'opus' },
    hiddenProjects: ['old', 'old', '', 4],
    trustedSites: ['example.org', 'example.org', '', 4, 'example.net'],
    dataSaver: false,
    layout: { sessionsWidth: 300 },
  });
  expect(adapter.getSnapshot()).toMatchObject({
    theme: 'system',
    animation: 'system',
    conversationFontSize: 18,
    conversationOffset: CONVERSATION_OFFSET.default,
    terminalFontSize: TERMINAL_FONT.default,
    editorFontSize: EDITOR_FONT.default,
    filesFontSize: FILES_FONT.default,
    showTurnContext: true,
    foldSteps: false,
    expandThinking: true,
    completionSound: true,
    dataSaver: true,
    layout: { sessionsWidth: 200 },
  });
  expect(changes).toHaveLength(1);
  adapter.applyPreferences({ showTurnContext: true });
  expect(changes).toHaveLength(1);
  expect(adapter.preferences()).toEqual({
    showTurnContext: true,
    foldSteps: false,
    expandThinking: true,
    inAppNotifications: true,
    completionSound: true,
    providerOrder: { accounts: ['work'], profiles: [] },
    hiddenProjects: ['old'],
    trustedSites: ['example.org', 'example.net'],
  });
});

it('merges preference changes across tabs without replacing other settings or drafts', () => {
  const local = storage();
  const first = new BrowserStorage(local);
  const draft = first.saveDraft('meka-studio', 's', 'Keep this draft');
  const other = new BrowserStorage(local);
  first.conversationMaxWidth(1250);
  other.conversationFontSize(18);
  first.layout({ sessionsCollapsed: true });
  other.refresh();
  expect(other.getSnapshot()).toMatchObject({
    conversationMaxWidth: 1250,
    conversationFontSize: 18,
    layout: { sessionsCollapsed: true },
  });
  expect(other.draft('meka-studio', 's')).toEqual(draft);
});

it('detects conflicting drafts and clears an accepted one while keeping newer edits', () => {
  const adapter = new BrowserStorage(storage());
  const submitted = adapter.saveDraft('meka-studio', 's', 'submitted');
  expect(adapter.saveDraft('meka-studio', 's', 'stale edit', 'other-revision')).toBeUndefined();
  adapter.clearSubmittedDraft('meka-studio', 's', 'submitted');
  const cleared = adapter.draft('meka-studio', 's');
  expect(cleared?.text).toBe('');
  expect(cleared?.clearedRevision).toBe(submitted?.revision);
  adapter.saveDraft('meka-studio', 's', 'newer edit', cleared?.revision);
  adapter.clearSubmittedDraft('meka-studio', 's', 'submitted');
  expect(adapter.draft('meka-studio', 's')?.text).toBe('newer edit');
});

it('keeps working in memory when storage is unavailable, and says so', () => {
  const adapter = new BrowserStorage(undefined);
  adapter.theme('dark');
  expect(adapter.getSnapshot().theme).toBe('dark');
  expect(adapter.warning).toMatch(/Could not save/);
  expect(adapter.saveDraft('meka-studio', 's', 'text')?.text).toBe('text');
});

it('tells of what the browser refused until all of it is stored', () => {
  const local = storage();
  let full = true;
  const adapter = new BrowserStorage({
    ...local,
    setItem: (key, value) => {
      if (full) throw new Error('The quota has been exceeded.');
      local.setItem(key, value);
    },
  });
  adapter.theme('dark');
  const draft = adapter.saveDraft('meka-studio', 's', 'text');
  expect(adapter.warning).toMatch(/Could not save/);
  full = false;
  adapter.theme('light');
  expect(adapter.warning).toMatch(/Could not save/);
  adapter.saveDraft('meka-studio', 's', 'more text', draft?.revision);
  expect(adapter.warning).toBe('');
  expect(new BrowserStorage(local).draft('meka-studio', 's')?.text).toBe('more text');
});

it('keeps long drafts, the most recent within what they may take together', () => {
  const local = storage();
  const adapter = new BrowserStorage(local);
  const long = 'x'.repeat(60_000);
  const longer = 'y'.repeat(900_000);
  expect(adapter.saveDraft('meka-studio', 'first', long)?.text).toBe(long);
  adapter.saveDraft('meka-studio', 'second', longer);
  adapter.saveDraft('meka-studio', 'third', longer);
  expect(new BrowserStorage(local).draft('meka-studio', 'first')?.text).toBe(long);
  adapter.saveDraft('meka-studio', 'fourth', longer);
  expect(adapter.draft('meka-studio', 'first')).toBeUndefined();
  expect(adapter.draft('meka-studio', 'second')).toBeUndefined();
  expect(adapter.draft('meka-studio', 'third')?.text).toBe(longer);
  expect(adapter.draft('meka-studio', 'fourth')?.text).toBe(longer);
  for (let session = 0; session < 19; session++)
    adapter.saveDraft('meka-studio', `short-${session}`, 'short');
  expect(adapter.draft('meka-studio', 'third')).toBeUndefined();
  expect(adapter.draft('meka-studio', 'fourth')?.text).toBe(longer);
  expect(adapter.warning).toBe('');
});

it('holds a draft too long to keep while the page is open, and stores none of its text', () => {
  const local = storage();
  const adapter = new BrowserStorage(local);
  const earlier = adapter.saveDraft('meka-studio', 's', 'an earlier note');
  const long = 'x'.repeat(2_000_001);
  expect(keepsDraft(long)).toBe(false);
  expect(keepsDraft(long.slice(1))).toBe(true);
  const held = adapter.saveDraft('meka-studio', 's', long, earlier?.revision);
  expect(held?.text).toBe(long);
  expect(adapter.draft('meka-studio', 's')).toEqual(held);
  expect(adapter.warning).toBe('');
  // The page loaded anew, and another tab, have its revision and none of its text.
  const other = new BrowserStorage(local);
  expect(other.draft('meka-studio', 's')).toMatchObject({ text: '', revision: held?.revision });
  // What another tab writes since is the draft, which the long one cannot silently replace.
  const theirs = other.saveDraft('meka-studio', 's', 'theirs', held?.revision);
  expect(adapter.draft('meka-studio', 's')).toEqual(theirs);
  expect(adapter.saveDraft('meka-studio', 's', long, held?.revision)).toBeUndefined();
  const again = adapter.saveDraft('meka-studio', 's', long, theirs?.revision);
  adapter.clearSubmittedDraft('meka-studio', 's', long);
  expect(adapter.draft('meka-studio', 's')).toMatchObject({
    text: '',
    clearedRevision: again?.revision,
  });
});

it('forgets a width given as none, leaving the others', () => {
  const adapter = new BrowserStorage(storage());
  adapter.layout({ sessionsWidth: 200, conversationWidth: 600 });
  adapter.layout({ conversationWidth: undefined });
  expect(adapter.getSnapshot().layout).toEqual({ sessionsCollapsed: false, sessionsWidth: 200 });
});

it('bounds stored panel widths, fonts, widths and offsets', () => {
  const local = storage();
  local.setItem(
    'meka-studio:v1:settings',
    JSON.stringify({
      version: 1,
      layout: { sessionsWidth: -100, panelWidth: 90000, conversationWidth: 1 },
      terminalFontSize: 99,
      editorFontSize: 2,
      filesFontSize: 40,
      conversationFontSize: '24px',
      conversationMaxWidth: '100vw',
      conversationAnchor: 'left',
      conversationOffset: 1e9,
    }),
  );
  expect(new BrowserStorage(local).getSnapshot()).toMatchObject({
    layout: { sessionsWidth: 180, panelWidth: 900, conversationWidth: 340 },
    terminalFontSize: 32,
    editorFontSize: 8,
    filesFontSize: 32,
    conversationFontSize: CONVERSATION_FONT.default,
    conversationMaxWidth: CONVERSATION_WIDTH.default,
    conversationAnchor: undefined,
    conversationOffset: 10_000,
  });
  const adapter = new BrowserStorage(local);
  adapter.conversationMaxWidth('full');
  adapter.conversationOffset(40.6);
  expect(new BrowserStorage(local).getSnapshot()).toMatchObject({
    conversationMaxWidth: 'full',
    conversationOffset: 41,
  });
});

it('takes the panel width kept before one panel showed at a time', () => {
  const saved = (layout: Record<string, unknown>) => {
    const local = storage();
    local.setItem('meka-studio:v1:settings', JSON.stringify({ version: 1, layout }));
    return new BrowserStorage(local).getSnapshot().layout;
  };
  expect(saved({ filesOpen: true, detailsOpen: true, filesWidth: 520, detailsWidth: 300 })).toEqual(
    { sessionsCollapsed: false, panelWidth: 520 },
  );
  expect(saved({ detailsOpen: true, detailsWidth: 300, panel: 'files' })).toEqual({
    sessionsCollapsed: false,
    panelWidth: 300,
  });
});

it('restores the reading defaults without touching the theme', () => {
  const adapter = new BrowserStorage(storage());
  adapter.theme('dark');
  adapter.conversationAppearance({ fontSize: 18, maxWidth: 'full', anchor: 'area', offset: -90 });
  adapter.resetConversationAppearance();
  expect(adapter.getSnapshot()).toMatchObject({
    theme: 'dark',
    conversationFontSize: CONVERSATION_FONT.default,
    conversationMaxWidth: CONVERSATION_WIDTH.default,
    conversationAnchor: undefined,
    conversationOffset: CONVERSATION_OFFSET.default,
  });
});

it('centers the conversation on its area in the desktop app and on the page in a browser', () => {
  expect(conversationAnchorIn(undefined, true)).toBe('area');
  expect(conversationAnchorIn(undefined, false)).toBe('page');
  expect(conversationAnchorIn('page', true)).toBe('page');
  expect(conversationAnchorIn('area', false)).toBe('area');
});

it('tracks seen sessions only forward, shares them across tabs, and bounds them', () => {
  const local = storage();
  const a = new BrowserStorage(local);
  const b = new BrowserStorage(local);
  expect(a.seen('meka-studio')).toEqual({ sessions: {} });
  a.seenBaseline('meka-studio', '2026-09-26T10:00:00Z');
  a.seenBaseline('meka-studio', '2026-09-27T10:00:00Z');
  a.markSeen('meka-studio', 's', '2026-09-26T12:00:00Z');
  a.markSeen('meka-studio', 's', '2026-09-26T11:00:00Z');
  a.markSeen('meka-studio', 't', 'not a time');
  const seen = a.seen('meka-studio');
  expect(seen).toEqual({
    baseline: '2026-09-26T10:00:00Z',
    sessions: { s: '2026-09-26T12:00:00Z' },
  });
  // Stable until it changes, as useSyncExternalStore requires.
  expect(a.seen('meka-studio')).toBe(seen);
  expect(b.seen('meka-studio')).toEqual(seen);
  const at = (minute: number) => new Date(Date.UTC(2026, 9, 1, 0, minute)).toISOString();
  for (let index = 0; index < 502; index++) a.markSeen('meka-studio', `s${index}`, at(index));
  const bounded = a.seen('meka-studio');
  expect(Object.keys(bounded.sessions)).toHaveLength(500);
  expect(bounded.sessions.s0).toBeUndefined();
  expect(bounded.baseline).toBe(at(1));
});

it('marks every session seen up to a time, moving none backward', () => {
  const local = storage();
  const a = new BrowserStorage(local);
  const b = new BrowserStorage(local);
  a.seenBaseline('meka-studio', '2026-09-26T10:00:00Z');
  a.markSeen('meka-studio', 'before', '2026-09-26T11:00:00Z');
  a.markSeen('meka-studio', 'after', '2026-09-26T13:00:00Z');
  let changes = 0;
  a.subscribe(() => changes++);
  a.markAllSeen('meka-studio', '2026-09-26T12:00:00Z');
  // The baseline speaks for what was viewed before it; what was viewed since keeps its own time.
  const seen = { baseline: '2026-09-26T12:00:00Z', sessions: { after: '2026-09-26T13:00:00Z' } };
  expect(a.seen('meka-studio')).toEqual(seen);
  expect(b.seen('meka-studio')).toEqual(seen);
  expect(changes).toBe(1);
  // An earlier time, the same one, or none at all, changes nothing, and tells nobody.
  a.markAllSeen('meka-studio', '2026-09-26T11:30:00Z');
  a.markAllSeen('meka-studio', '2026-09-26T12:00:00Z');
  a.markAllSeen('meka-studio', 'not a time');
  expect(a.seen('meka-studio')).toEqual(seen);
  expect(changes).toBe(1);
  // Before the list was first read, there is no baseline to rise: this sets it.
  a.markAllSeen('another', '2026-09-26T12:00:00Z');
  expect(a.seen('another')).toEqual({ baseline: '2026-09-26T12:00:00Z', sessions: {} });
});

it('forgets the account’s drafts and seen sessions, keeping this device’s settings', () => {
  const local = storage();
  const store = new BrowserStorage(local);
  store.dataSaver(true);
  store.saveDraft('meka-studio', 's1', 'draft');
  store.markSeen('meka-studio', 's1', '2026-10-21T00:00:00Z');
  store.saveWorkspace('s1', { tabs: ['/a.ts'] });
  store.saveEditorView('/a.ts', { line: 3 });
  store.saveFoldedGroups('meka-studio', ['pinned']);
  store.keepLastSession('meka-studio', 's1');
  store.forgetAccount();
  const kept = [...Array(local.length).keys()].map((index) => local.key(index));
  expect(kept).toEqual(['meka-studio:v1:settings']);
  expect(new BrowserStorage(local).getSnapshot().dataSaver).toBe(true);
  store.saveDraft('meka-studio', 's1', 'late');
  store.saveWorkspace('s1', { tabs: ['/late.ts'] });
  store.keepLastSession('meka-studio', 's1');
  expect(local.length).toBe(1);
  store.keepAccount();
  store.saveDraft('meka-studio', 's1', 'kept again');
  expect(store.draft('meka-studio', 's1')?.text).toBe('kept again');
});

it('keeps the session open last for each connection, whichever tab opened it', () => {
  const local = storage();
  const a = new BrowserStorage(local);
  expect(a.lastSession('meka-studio')).toBeUndefined();
  a.keepLastSession('meka-studio', 's1');
  const b = new BrowserStorage(local);
  expect(b.lastSession('meka-studio')).toBe('s1');
  b.keepLastSession('meka-studio', 's2');
  expect(a.lastSession('meka-studio')).toBe('s2');
  expect(a.lastSession('other')).toBeUndefined();
});

it('keeps the session list’s groups folded for each connection, stable between changes', () => {
  const local = storage();
  const a = new BrowserStorage(local);
  expect(a.foldedGroups('meka-studio')).toEqual([]);
  a.saveFoldedGroups('meka-studio', ['pinned', 'project:web']);
  const folded = a.foldedGroups('meka-studio');
  expect(folded).toEqual(['pinned', 'project:web']);
  expect(a.foldedGroups('meka-studio')).toBe(folded);
  expect(new BrowserStorage(local).foldedGroups('meka-studio')).toEqual(folded);
  expect(a.foldedGroups('other')).toEqual([]);
  a.saveFoldedGroups('meka-studio', []);
  expect(local.getItem('meka-studio:v1:folded-groups:meka-studio')).toBeNull();
  local.setItem('meka-studio:v1:folded-groups:meka-studio', '{"not":"a list"}');
  expect(a.foldedGroups('meka-studio')).toEqual([]);
});

it('hides projects, letting go of those no longer there', () => {
  const adapter = new BrowserStorage(storage());
  adapter.hideProject('old', ['old', 'web']);
  adapter.hideProject('web', ['web', 'docs']);
  expect(adapter.getSnapshot().hiddenProjects).toEqual(['web']);
  adapter.hideProject('docs', ['web', 'docs']);
  adapter.hideProject('docs', ['web', 'docs']);
  adapter.showProject('web');
  adapter.showProject('none');
  expect(adapter.getSnapshot().hiddenProjects).toEqual(['docs']);
  expect(adapter.preferences().hiddenProjects).toEqual(['docs']);
});

it('keeps the sites a link opens to without asking, the latest where there are too many', () => {
  const local = storage();
  const adapter = new BrowserStorage(local);
  adapter.trustSite('example.org');
  adapter.trustSite('example.net');
  adapter.trustSite('example.org');
  expect(adapter.getSnapshot().trustedSites).toEqual(['example.org', 'example.net']);
  expect(adapter.preferences().trustedSites).toEqual(['example.org', 'example.net']);
  expect(new BrowserStorage(local).getSnapshot().trustedSites).toEqual([
    'example.org',
    'example.net',
  ]);
  adapter.distrustSite('example.org');
  adapter.distrustSite('none.example');
  expect(adapter.getSnapshot().trustedSites).toEqual(['example.net']);
  for (let site = 0; site < 200; site++) adapter.trustSite(`site-${site}.example`);
  const kept = adapter.getSnapshot().trustedSites;
  expect(kept).toHaveLength(200);
  expect(kept[0]).toBe('site-0.example');
  expect(kept.at(-1)).toBe('site-199.example');
});

it('keeps how Memories and Skills are sorted, only by columns each has', () => {
  const local = storage();
  local.setItem(
    'meka-studio:v1:settings',
    JSON.stringify({
      version: 1,
      resourceSorts: {
        memory: { column: 'load', descending: 'yes' },
        skills: { column: 'load', descending: true },
        sessions: { column: 'name', descending: false },
      },
    }),
  );
  const adapter = new BrowserStorage(local);
  expect(adapter.getSnapshot().resourceSorts).toEqual({
    memory: { column: 'load', descending: false },
  });
  adapter.resourceSort('skills', { column: 'priority', descending: true });
  adapter.resourceSort('memory', undefined);
  expect(new BrowserStorage(local).getSnapshot().resourceSorts).toEqual({
    skills: { column: 'priority', descending: true },
  });
});

it('keeps what each place has open, checked, the most recent places only', () => {
  const local = storage();
  const store = new BrowserStorage(local);
  store.saveWorkspace('s1', { tabs: ['/a.ts', 'terminal:t1'], active: 'terminal:t1' });
  store.saveWorkspace('s1', { folder: '/work', open: ['/work/src'] });
  expect(store.workspace('s1')).toEqual({
    tabs: ['/a.ts', 'terminal:t1'],
    active: 'terminal:t1',
    folder: '/work',
    open: ['/work/src'],
  });
  // The tab shown goes once it is closed, and a place with nothing open is not kept.
  store.saveWorkspace('s1', { tabs: ['/a.ts'], active: undefined });
  expect(store.workspace('s1')?.active).toBeUndefined();
  store.saveWorkspace('s2', { tabs: [] });
  expect(store.workspace('s2')).toBeUndefined();
  // Hidden files shown are kept with nothing else open, until they are hidden again.
  store.saveWorkspace('s3', { hidden: true });
  expect(store.workspace('s3')).toEqual({ tabs: [], open: [], hidden: true });
  store.saveWorkspace('s3', { hidden: undefined });
  expect(store.workspace('s3')).toBeUndefined();
  local.setItem(
    'meka-studio:v1:workspaces',
    JSON.stringify({
      odd: { tabs: ['/b.ts', 4], active: '/elsewhere', open: 'no', hidden: 'yes', at: 1 },
    }),
  );
  expect(store.workspace('odd')).toEqual({ tabs: ['/b.ts'], open: [] });
  for (let index = 0; index < 60; index++) store.saveWorkspace(`p${index}`, { tabs: ['/c.ts'] });
  expect(store.workspace('p59')).toBeDefined();
  expect(store.workspace('p9')).toBeUndefined();
  expect(store.workspace('p10')).toBeDefined();
  store.forgetWorkspaces(['p10', 'p11']);
  expect(store.workspace('p10')).toBeUndefined();
  expect(store.workspace('p12')).toBeDefined();
});

it('keeps the side panel each session shows, a closed one apart from one never chosen', () => {
  const local = storage();
  const store = new BrowserStorage(local);
  let changes = 0;
  store.subscribe(() => changes++);
  store.savePanel('s1', 'git');
  store.savePanel('s2', null);
  expect(changes).toBe(2);
  expect(store.workspace('s1')).toEqual({ tabs: [], open: [], panel: 'git' });
  expect(store.workspace('s2')?.panel).toBeNull();
  expect(store.workspace('s3')?.panel).toBeUndefined();
  // What else the place has open leaves its panel be, until the panel is forgotten.
  store.saveWorkspace('s1', { tabs: ['/a.ts'], folder: '/work' });
  expect(store.workspace('s1')?.panel).toBe('git');
  store.savePanel('s1', undefined);
  expect(store.workspace('s1')).toEqual({ tabs: ['/a.ts'], folder: '/work', open: [] });
  store.savePanel('s2', undefined);
  expect(store.workspace('s2')).toBeUndefined();
  local.setItem(
    'meka-studio:v1:workspaces',
    JSON.stringify({ old: { tabs: ['/b.ts'], open: [], panel: 'outline', at: 1 } }),
  );
  expect(store.workspace('old')).toEqual({ tabs: ['/b.ts'], open: [] });
});

it('keeps how many of a place’s tabs are pinned, and no number its tabs cannot have', () => {
  const local = storage();
  const store = new BrowserStorage(local);
  const kept = { tabs: ['/a.ts', '/b.ts'], open: [] };
  store.saveWorkspace('s1', { tabs: kept.tabs, pinned: 2 });
  expect(store.workspace('s1')).toEqual({ ...kept, pinned: 2 });
  store.saveWorkspace('s1', { pinned: undefined });
  expect(store.workspace('s1')).toEqual(kept);
  for (const pinned of [3, 0, -1, 1.5, '1']) {
    local.setItem('meka-studio:v1:workspaces', JSON.stringify({ odd: { ...kept, pinned, at: 1 } }));
    expect(store.workspace('odd')).toEqual(kept);
  }
});

it('keeps whether each session hides its workbench, its tabs left as they are', () => {
  const local = storage();
  const store = new BrowserStorage(local);
  let changes = 0;
  store.subscribe(() => changes++);
  store.saveWorkspace('s1', { tabs: ['/a.ts'], active: '/a.ts' });
  store.saveWorkbenchHidden('s1', true);
  expect(changes).toBe(1);
  expect(store.workspace('s1')).toEqual({
    tabs: ['/a.ts'],
    active: '/a.ts',
    open: [],
    workbenchHidden: true,
  });
  // Hidden while it is hidden, or shown while it shows, is no change to tell of.
  store.saveWorkbenchHidden('s1', true);
  store.saveWorkbenchHidden('s2', false);
  expect(changes).toBe(1);
  // Its tabs change under it and leave it hidden.
  store.saveWorkspace('s1', { tabs: ['/a.ts', '/b.ts'] });
  expect(store.workspace('s1')?.workbenchHidden).toBe(true);
  store.saveWorkbenchHidden('s1', false);
  expect(changes).toBe(2);
  expect(store.workspace('s1')).toEqual({ tabs: ['/a.ts', '/b.ts'], active: '/a.ts', open: [] });
  // A place with nothing open has no workbench to hide.
  store.saveWorkbenchHidden('s3', true);
  expect(store.workspace('s3')).toBeUndefined();
  local.setItem(
    'meka-studio:v1:workspaces',
    JSON.stringify({ odd: { tabs: ['/b.ts'], open: [], workbenchHidden: 'yes', at: 1 } }),
  );
  expect(store.workspace('odd')).toEqual({ tabs: ['/b.ts'], open: [] });
});

it('keeps where the editor was in the most recent files', () => {
  const store = new BrowserStorage(storage());
  for (let index = 0; index < 210; index++) store.saveEditorView(`/f${index}`, { line: index });
  expect(store.editorView('/f209')).toEqual({ line: 209 });
  expect(store.editorView('/f9')).toBeUndefined();
  expect(store.editorView('/f10')).toEqual({ line: 10 });
});
