import { useMemo, useState, type ReactNode } from 'react';
import { Command } from 'lucide-react';
import { toolSummary } from '../session/tool-summary';
import { Json } from './common';
import { toolIconKey, toolIcons } from './tool-icons';
import { FilesLink } from './files-link';
import { useWorkspace } from './workspace';
import { toolPath } from '../files/paths';

/** Calls whose cards were opened, by session, turn and call, kept as a turn moves to history. */
const opened = new Set<string>();
/** The most calls remembered so; those opened longest ago go first. */
const REMEMBERED = 500;

export function ToolCard({
  call,
  position,
  name,
  input,
  displaySummary,
  status,
  isError,
  preview,
  link,
  children,
}: {
  /** The call, the same live and saved, so a card opened live is open in history too. */
  call?: string | undefined;
  /** The history position of the message that made the call, when saved. */
  position?: number | undefined;
  name: string;
  input: unknown;
  displaySummary?: string | undefined;
  status: string;
  isError: boolean;
  /** What shows under the call, opened or not: the change an edit makes. */
  preview?: ReactNode;
  /** Where the call leads, beside its arguments, as a file's does to Files. */
  link?: ReactNode;
  children: ReactNode;
}) {
  const summary = useMemo(
    () => toolSummary(name, input, displaySummary),
    [name, input, displaySummary],
  );
  const Icon = toolIcons[toolIconKey(name)] ?? Command;
  const workspace = useWorkspace();
  const path = toolPath(name, input, workspace?.folder ?? '');
  const [open, setOpen] = useState(() => call !== undefined && opened.has(call));
  const card = (
    <details
      className={`tool-card ${isError ? 'tool-error' : ''}`}
      data-position={position}
      open={open}
      onToggle={(event) => {
        const now = event.currentTarget.open;
        if (call !== undefined) {
          opened.delete(call);
          if (now) opened.add(call);
          if (opened.size > REMEMBERED) opened.delete(opened.values().next().value!);
        }
        setOpen(now);
      }}
    >
      <summary>
        <Icon className="tool-symbol" size={14} aria-hidden="true" />
        <span className="tool-call-label">
          <span className="tool-name" title={name}>
            {name}
          </span>
          {summary &&
            (path && workspace ? (
              <button
                type="button"
                className="tool-argument"
                title={path}
                onClick={(event) => {
                  // The row folds the card; its path opens the file, and leaves the card as it is.
                  event.preventDefault();
                  workspace.openFile(path);
                }}
              >
                <code>{summary}</code>
              </button>
            ) : (
              <span className="tool-argument" title={summary}>
                <code>{summary}</code>
              </span>
            ))}
        </span>
        <span className="badge tool-state">{status}</span>
      </summary>
      <div className="tool-details">
        <div className="tool-section">
          <div className="tool-section-heading">
            <h4>Arguments</h4>
            {path && <FilesLink path={path} />}
            {link}
          </div>
          <Json value={input} />
        </div>
        {children}
      </div>
    </details>
  );
  if (!preview) return card;
  return (
    <div className="tool-card-frame">
      {card}
      {preview}
    </div>
  );
}
