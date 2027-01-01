import { afterEach, expect, it, vi } from 'vitest';
import { BrowserStorage } from '../connections/storage';
import { TextDraft } from './drafts';

function memoryStorage(): Storage {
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

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('saves what is typed once typing pauses, and as it stops', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  const storage = new BrowserStorage(memoryStorage());
  const draft = new TextDraft(storage, 'c', 's');
  const stop = draft.start();
  const heard = vi.fn();
  draft.subscribe(heard);
  draft.setText('Hel');
  draft.setText((text) => text + 'lo');
  expect(draft.getText()).toBe('Hello');
  expect(heard).toHaveBeenCalledTimes(2);
  expect(storage.draft('c', 's')).toBeUndefined();
  vi.advanceTimersByTime(400);
  expect(storage.draft('c', 's')?.text).toBe('Hello');
  draft.setText('Hello there');
  stop();
  expect(storage.draft('c', 's')?.text).toBe('Hello there');
  expect(new TextDraft(storage, 'c', 's').getText()).toBe('Hello there');
});

it('takes another tab’s text over its own saved one, and asks when both changed', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  const local = memoryStorage();
  const mine = new BrowserStorage(local);
  const theirs = new BrowserStorage(local);
  const draft = new TextDraft(mine, 'c', 's');
  draft.start();
  const saved = theirs.saveDraft('c', 's', 'From the other tab');
  mine.refresh();
  expect(draft.getText()).toBe('From the other tab');
  draft.setText('Mine');
  theirs.saveDraft('c', 's', 'Theirs again', saved!.revision);
  mine.refresh();
  expect(draft.getText()).toBe('Mine');
  expect(draft.getConflict()?.text).toBe('Theirs again');
  draft.resolve(false);
  expect(draft.getConflict()).toBeUndefined();
  expect(mine.draft('c', 's')?.text).toBe('Mine');
});

it('keeps a text too long for the browser while the page is open, until it is sent', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  const local = memoryStorage();
  const storage = new BrowserStorage(local);
  const draft = new TextDraft(storage, 'c', 's');
  const stop = draft.start();
  draft.setText('a short note');
  vi.advanceTimersByTime(400);
  expect(draft.getTooLong()).toBe(false);
  const long = 'x'.repeat(2_000_001);
  draft.setText(long);
  expect(draft.getTooLong()).toBe(true);
  vi.advanceTimersByTime(400);
  expect(draft.getConflict()).toBeUndefined();
  stop();
  // The session's composer once the session is opened again, and once the page is loaded anew.
  const again = new TextDraft(storage, 'c', 's');
  again.start();
  expect(again.getText()).toBe(long);
  expect(new TextDraft(new BrowserStorage(local), 'c', 's').getText()).toBe('');
  // The acknowledgment reaches the composer that sent it, which is gone.
  draft.accepted(long);
  expect(again.getText()).toBe('');
  expect(again.getTooLong()).toBe(false);
  expect(again.getConflict()).toBeUndefined();
  expect(storage.draft('c', 's')?.text).toBe('');
});

it('asks before another tab’s draft replaces a text too long to keep', () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', new EventTarget());
  const local = memoryStorage();
  const mine = new BrowserStorage(local);
  const theirs = new BrowserStorage(local);
  const draft = new TextDraft(mine, 'c', 's');
  draft.start();
  const long = 'x'.repeat(2_000_001);
  draft.setText(long);
  vi.advanceTimersByTime(400);
  theirs.saveDraft('c', 's', 'Typed in the other tab', theirs.draft('c', 's')?.revision);
  mine.refresh();
  expect(draft.getText()).toBe(long);
  expect(draft.getConflict()?.text).toBe('Typed in the other tab');
  draft.resolve(false);
  expect(draft.getConflict()).toBeUndefined();
  expect(mine.draft('c', 's')?.text).toBe(long);
  expect(theirs.draft('c', 's')?.text).toBe('');
});
