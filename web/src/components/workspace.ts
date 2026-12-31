import { createContext, useContext, useEffect, useRef } from 'react';
import type { CommitFile, Opening } from '../editor/store';
import type { LineTarget } from '../files/paths';

/**
 * What a session's workspace offers what is shown in it: Files, opened at a path, the workbench,
 * its terminals, the session's context, and the message being written, which a path can be added
 * to.
 */
export interface Workspace {
  /** Opens Files at the folder `path`, showing the file `open` in it, and opening it, if given. */
  openFiles(path: string, open?: string): void;
  /** Opens the file `path` in the workbench, as `how` says: at its lines, or as the preview tab. */
  openFile(path: string, how?: Opening): void;
  /** Opens the file `path` in the workbench, beside what the last commit of `repo` holds. */
  openChanges(path: string, repo: string, how?: Opening): void;
  /** Opens `file`, as a commit holds it, in the workbench, beside what the commit before held. */
  openCommitFile(file: CommitFile, how?: Pick<Opening, 'preview'>): void;
  /** Shows, in the workbench, all that changed in the repository `repo` since its last commit. */
  openAllChanges(repo: string): void;
  /** Shows the file `path` among all the changes of `repo`, in the tab the workbench has of them. */
  revealChange(path: string, repo: string): void;
  /** The session's working directory, or the folder chosen for a new one. */
  folder: string;
  /** Shows the file `path` in Files, chosen in its folder, without opening it. */
  showFile(path: string): void;
  /**
   * Starts a terminal in the folder `cwd`, the session's working directory unless given, in a tab
   * of the workbench; none where the session cannot have terminals.
   */
  openTerminal: ((cwd?: string) => void) | undefined;
  /** Shows the session's context. */
  showContext(): void;
  /** Adds `text` to the message being written; whether a composer took it. */
  mention(text: string): boolean;
  /** Takes mentions into `insert`, until the returned function is called. */
  takeMentions(insert: (text: string) => void): () => void;
}

const WorkspaceContext = createContext<Workspace | undefined>(undefined);

export const WorkspaceProvider = WorkspaceContext.Provider;

/** The workspace this is shown in, if any. */
export function useWorkspace(): Workspace | undefined {
  return useContext(WorkspaceContext);
}

/** Has the composer shown with it take mentions, through `setText`. */
export function useMentions(setText: (update: (value: string) => string) => void) {
  const workspace = useWorkspace();
  const latest = useRef(setText);
  useEffect(() => {
    latest.current = setText;
  });
  useEffect(
    () =>
      workspace?.takeMentions((text) =>
        latest.current((value) => {
          if (!value) return text;
          return /\s$/.test(value) ? value + text : `${value} ${text}`;
        }),
      ),
    [workspace],
  );
}

/** Hands the keyboard to the message being written in the session shown. */
export function focusMessage() {
  document
    .querySelector<HTMLTextAreaElement>('.session-main textarea[aria-label="Message"]')
    ?.focus();
}

const finders = new Set<() => void>();
/** Has `start` begin finding text in the conversation shown, until the returned function is called. */
export function takeFind(start: () => void) {
  finders.add(start);
  return () => {
    finders.delete(start);
  };
}
/** Begins finding text in the conversation shown, as its shortcut does. */
export function findInConversation() {
  for (const start of finders) start();
}

/** A path as it is added to a message: quoted when it holds white space. */
export function mentionPath(path: string): string {
  return /\s/.test(path) ? `\`${path}\`` : path;
}

/**
 * Lines of the file `path` as they are added to a message: the path, then the line, or the first
 * and the last of several, as `src/a.rs:10-20`.
 */
export function mentionLines(path: string, { line, end }: Pick<LineTarget, 'line' | 'end'>) {
  return mentionPath(`${path}:${line}${end !== undefined && end > line ? `-${end}` : ''}`);
}
