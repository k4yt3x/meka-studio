import { useEffect, useState, useSyncExternalStore, type SetStateAction } from 'react';
import type { BrowserStorage, Draft } from '../connections/storage';

/** How long typing pauses before the draft is saved. */
const SAVE_DELAY_MS = 400;

/**
 * A message being written, kept in this browser as it is typed. Only what shows its text follows
 * it, so typing does not redraw the conversation around it.
 */
export class TextDraft {
  private text: string;
  private conflict: Draft | undefined;
  private revision: string | undefined;
  private savedText: string;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();

  constructor(
    private storage: BrowserStorage,
    private connectionId: string,
    private sessionId: string,
  ) {
    const initial = storage.draft(connectionId, sessionId);
    this.text = initial?.text ?? '';
    this.revision = initial?.revision;
    this.savedText = initial?.text ?? '';
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getText = () => this.text;
  getConflict = () => this.conflict;

  private notify() {
    for (const listener of this.listeners) listener();
  }
  private setConflict(conflict: Draft | undefined) {
    if (conflict === this.conflict) return;
    this.conflict = conflict;
    this.notify();
  }
  /** Saves the text, or notes the other tab's when it changed there meanwhile. */
  private save() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const draft = this.storage.saveDraft(
      this.connectionId,
      this.sessionId,
      this.text,
      this.revision,
    );
    if (draft) {
      this.revision = draft.revision;
      this.savedText = draft.text;
    } else this.setConflict(this.storage.draft(this.connectionId, this.sessionId));
  }

  setText = (value: SetStateAction<string>) => {
    const text = typeof value === 'function' ? value(this.text) : value;
    if (text === this.text) return;
    this.text = text;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), SAVE_DELAY_MS);
    this.notify();
  };

  /** Clears `submitted`, once sent, unless something else was typed since. */
  accepted = (submitted: string) => {
    // Acknowledgment can arrive after this composer unmounts. Notify its replacement too.
    this.storage.clearSubmittedDraft(this.connectionId, this.sessionId, submitted);
    this.setText((value) => (value === submitted ? '' : value));
  };

  /** Keeps this tab's text, or takes the other tab's, after both changed it. */
  resolve = (useOther: boolean) => {
    const conflict = this.conflict;
    if (!conflict) return;
    this.revision = conflict.revision;
    this.savedText = conflict.text;
    if (useOther) this.setText(conflict.text);
    else {
      const saved = this.storage.saveDraft(
        this.connectionId,
        this.sessionId,
        this.text,
        this.revision,
      );
      if (!saved) {
        this.setConflict(this.storage.draft(this.connectionId, this.sessionId));
        return;
      }
      this.revision = saved.revision;
      this.savedText = saved.text;
    }
    this.setConflict(undefined);
  };

  /** Follows other tabs' changes and saves before the page goes, until the returned function. */
  start() {
    const flush = () => {
      clearTimeout(this.timer);
      this.timer = undefined;
      const saved = this.storage.saveDraft(
        this.connectionId,
        this.sessionId,
        this.text,
        this.revision,
      );
      if (saved) {
        this.revision = saved.revision;
        this.savedText = saved.text;
      }
    };
    const stop = this.storage.subscribe(() => {
      const draft = this.storage.draft(this.connectionId, this.sessionId);
      if (!draft || draft.revision === this.revision) return;
      if (draft.text === this.text || this.text === this.savedText) {
        this.revision = draft.revision;
        this.savedText = draft.text;
        clearTimeout(this.timer);
        this.timer = undefined;
        this.text = draft.text;
        this.conflict = undefined;
        this.notify();
      } else if (draft.text === '' && draft.clearedRevision === this.revision) {
        // An acknowledgment clears the submitted revision, not text typed since submission.
        this.revision = draft.revision;
        this.savedText = '';
        this.storage.saveDraft(this.connectionId, this.sessionId, this.text, this.revision);
      } else this.setConflict(draft);
    });
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      stop();
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }
}

/**
 * The message being written in the session `sessionId`, as this browser keeps it, for the life of
 * the component: one for another session or connection is its own component, keyed by them.
 */
export function useTextDraft(storage: BrowserStorage, connectionId: string, sessionId: string) {
  const [draft] = useState(() => new TextDraft(storage, connectionId, sessionId));
  useEffect(() => draft.start(), [draft]);
  return draft;
}

/** The text of `draft`, following it as it is typed. */
export function useDraftText(draft: TextDraft) {
  return useSyncExternalStore(draft.subscribe, draft.getText);
}

/** The version another tab saved of `draft` while this one changed it too, if one did. */
export function useDraftConflict(draft: TextDraft) {
  return useSyncExternalStore(draft.subscribe, draft.getConflict);
}
