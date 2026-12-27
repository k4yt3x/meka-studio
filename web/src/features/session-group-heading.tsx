import { useLayoutEffect, useRef } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Check,
  CheckCheck,
  ChevronRight,
  Ellipsis,
  Eye,
  EyeOff,
  ListChevronsDownUp,
  ListChevronsUpDown,
  Plus,
  Search,
} from 'lucide-react';
import { useCan } from '../connections/context';
import { Button } from '../components/ui/button';
import { shortcutHint } from '../components/shortcut-keys';
import { useOverlayPadding } from '../components/visual-viewport';
import type { SessionStatus } from '../session/unread';
import { StatusDot } from './session-list-item';
import { groupName, type SessionGroup } from './session-groups';

/**
 * A group's heading in the session list, which folds it away. Folded, it shows the most urgent
 * state of the sessions in it that were read; a project's starts a session on it, and hides the
 * project or lists it with the others again.
 */
export function SessionGroupHeading({
  group,
  folded,
  status,
  onFold,
  onCreate,
  hidden,
  onHide,
  takeFocus,
  onFocusTaken,
}: {
  group: SessionGroup;
  folded: boolean;
  status: SessionStatus;
  onFold: () => void;
  onCreate: (setup: { project: string }) => void;
  /** Whether its project is hidden, which `onHide` changes. */
  hidden: boolean;
  onHide: () => void;
  /**
   * Whether it takes the focus a control beneath it dropped as it went: a row's pin toggle as the
   * row moved into it, folded, or Show less.
   */
  takeFocus: boolean;
  onFocusTaken: () => void;
}) {
  const canWrite = useCan('sessions:w');
  const toggle = useTakeFocus(takeFocus, onFocusTaken);
  const name = groupName(group);
  const { project, count } = group;
  const create = project ? `New session in ${project}` : 'New session with no project';
  const hide = `${hidden ? 'Show' : 'Hide'} ${project}`;
  return (
    <div className="session-group-heading">
      <h3>
        <button
          ref={toggle}
          type="button"
          className="session-group-toggle"
          aria-expanded={!folded}
          title={name}
          onClick={onFold}
        >
          <ChevronRight
            className="session-group-chevron"
            size={12}
            strokeWidth={2.5}
            aria-hidden="true"
          />
          <span className="session-group-name">{name}</span>
          {folded && status !== 'read' && <StatusDot status={status} />}
          {count !== undefined && (
            <span className="session-group-count">
              {count}
              <span className="sr-only">{count === 1 ? ' session' : ' sessions'}</span>
            </span>
          )}
        </button>
      </h3>
      {project !== undefined && (project || canWrite) && (
        <span className="session-group-actions">
          {project && (
            <Button variant="ghost" size="icon" aria-label={hide} title={hide} onClick={onHide}>
              {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
            </Button>
          )}
          {canWrite && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={create}
              title={create}
              onClick={() => onCreate({ project })}
            >
              <Plus size={15} />
            </Button>
          )}
        </span>
      )}
    </div>
  );
}

/**
 * The session list's other actions, behind one button beside New session: search, folding every
 * group or unfolding them, marking every session read, and listing the hidden projects in place
 * of the sessions. While the hidden are not listed, it shows the most urgent state of their
 * sessions that were read.
 */
export function SessionListMenu({
  fold,
  onFold,
  onMarkRead,
  hidden,
  onSearch,
  takeFocus,
  onFocusTaken,
}: {
  /** What folding every group would do, where there are groups to fold. */
  fold: 'collapse' | 'expand' | undefined;
  onFold: () => void;
  /** Marks every session read, where one is marked as not. */
  onMarkRead: (() => void) | undefined;
  /** The hidden projects, where there are any. */
  hidden:
    | { count: number; shown: boolean; status: SessionStatus; onChange: (shown: boolean) => void }
    | undefined;
  /** Opens the search, which takes the focus. */
  onSearch: () => void;
  /** Whether it takes the focus a heading or row dropped as it went into the other list. */
  takeFocus: boolean;
  onFocusTaken: () => void;
}) {
  const trigger = useTakeFocus(takeFocus, onFocusTaken);
  const collisionPadding = useOverlayPadding();
  // The search opened from it keeps the focus the menu would hand back to its button.
  const searching = useRef(false);
  const urgent = hidden && !hidden.shown && hidden.status !== 'read';
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button
          ref={trigger}
          variant="ghost"
          size="icon"
          className="session-list-more"
          aria-label="More for sessions"
          title="More"
        >
          <Ellipsis size={16} />
          {urgent && <StatusDot status={hidden.status} />}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="menu-panel"
          align="end"
          sideOffset={4}
          collisionPadding={collisionPadding}
          onCloseAutoFocus={(event) => {
            if (searching.current) event.preventDefault();
            searching.current = false;
          }}
        >
          <DropdownMenu.Item
            className="menu-item"
            onSelect={() => {
              searching.current = true;
              onSearch();
            }}
          >
            <Search size={14} />
            Search sessions
            <span className="menu-item-hint">{shortcutHint('searchSessions')}</span>
          </DropdownMenu.Item>
          {fold && (
            <DropdownMenu.Item className="menu-item" onSelect={onFold}>
              {fold === 'collapse' ? (
                <ListChevronsDownUp size={14} />
              ) : (
                <ListChevronsUpDown size={14} />
              )}
              {fold === 'collapse' ? 'Collapse all' : 'Expand all'}
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item
            className="menu-item"
            disabled={!onMarkRead}
            onSelect={() => onMarkRead?.()}
          >
            <CheckCheck size={14} />
            Mark all as read
          </DropdownMenu.Item>
          {hidden && (
            <>
              <DropdownMenu.Separator className="menu-separator" />
              <DropdownMenu.CheckboxItem
                className="menu-item"
                checked={hidden.shown}
                onCheckedChange={hidden.onChange}
              >
                <EyeOff size={14} />
                Hidden projects
                {urgent && <StatusDot status={hidden.status} />}
                <span className="menu-item-hint">{hidden.count}</span>
                <DropdownMenu.ItemIndicator className="session-list-check">
                  <Check size={14} />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.CheckboxItem>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * A button that takes the focus, once `takeFocus` says so, where nothing holds it: what held it
 * left the page.
 */
function useTakeFocus(takeFocus: boolean, onFocusTaken: () => void) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!takeFocus) return;
    onFocusTaken();
    if (document.activeElement === document.body) button.current?.focus();
  }, [takeFocus, onFocusTaken]);
  return button;
}
