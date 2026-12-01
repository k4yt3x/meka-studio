import * as Popover from '@radix-ui/react-popover';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import { ArrowUp, Check, ChevronDown, ChevronRight, Folder, FolderPlus } from 'lucide-react';
import { ApiError, type Schema } from '../api/client';
import { gatewayKey, useCan, useConnection, useResource, useRuntime } from '../connections/context';
import { useAction } from '../components/actions';
import { ErrorNotice, Field } from '../components/common';
import type { Gateway } from '../api/gateway';
import { Button } from '../components/ui/button';
import { MiddleEllipsis } from '../components/middle-ellipsis';
import { Drives, PathTrail } from '../components/path-trail';
import { useMediaQuery } from '../components/media-query';
import { useOverlayPadding } from '../components/visual-viewport';
import { basename, isAbsolute, isRoot, isWindows, join, parent } from '../files/paths';
import {
  directoryLabel,
  folderChoices,
  fromHome,
  hasFolder,
  recentDirectories,
  sameDirectory,
  typedPath,
  typedWithin,
} from './working-directory';

type Listing = Gateway['Listing'];

const LIST = '/api/files/list';
/** The most folders listed at once; typing more of a name narrows them. */
const SHOWN = 200;
/** The recent folders offered, few enough to leave room for the folders in the one shown. */
const RECENT = 4;

/** A choice in the list: a recent folder, a folder in the one shown, or one to make. */
type Row =
  | { kind: 'recent'; path: string }
  | { kind: 'folder'; path: string; name: string }
  | { kind: 'new'; path: string; name: string };

/** The new-session screen's working directory button; left empty, the folder is Meka's default. */
export function WorkingDirectoryPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  // Where Meka puts a session that names no folder, where Meka says.
  const fallback = useConnection().info?.default_working_directory ?? '';
  const current = value.trim();
  const shown = current || fallback;
  return (
    <DirectoryChooser value={value} start={fallback} onChange={onChange}>
      <Button
        variant="ghost"
        size="sm"
        className="directory-trigger"
        disabled={disabled}
        aria-label={`Working directory: ${current || (fallback ? `server default, ${fallback}` : 'server default')}`}
        title={shown || 'Server default working directory'}
      >
        <Folder size={15} aria-hidden="true" />
        <span className="directory-trigger-label">
          {shown ? directoryLabel(shown).name : 'Default directory'}
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </Button>
    </DirectoryChooser>
  );
}

/** A form's working directory field; left empty, the folder is `start`. */
export function WorkingDirectoryField({
  value,
  start = '',
  onChange,
  disabled,
  hint,
}: {
  value: string;
  start?: string;
  onChange: (value: string) => void;
  disabled: boolean;
  hint?: string | undefined;
}) {
  const shown = value.trim() || start;
  return (
    <Field label="Working directory" hint={hint}>
      <DirectoryChooser value={value} start={start} onChange={onChange} fieldWidth>
        <button
          type="button"
          className="directory-field"
          disabled={disabled}
          aria-label={`Working directory: ${shown}`}
          title={shown}
        >
          <MiddleEllipsis text={shown} />
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </DirectoryChooser>
    </Field>
  );
}

/**
 * The working directory, chosen in a popover opened by `children`: a recent folder, a folder in the
 * one shown, which starts as the folder chosen, or that folder itself. Typing narrows the folders
 * shown, or names a path to show.
 */
function DirectoryChooser({
  value,
  start,
  onChange,
  fieldWidth = false,
  children,
  ...trigger
}: {
  value: string;
  /** The folder shown first where `value` is empty. */
  start: string;
  onChange: (value: string) => void;
  /** Whether it is as wide as the field that opens it. */
  fieldWidth?: boolean;
  children: ReactElement;
  /** What a form's field gives its control, for the button. */
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const canRead = useCan('sessions:r');
  const runtime = useRuntime();
  const queries = useQueryClient();
  const device = useConnection().account?.device_id;
  const [open, setOpen] = useState(false);
  // The folder shown, and what is typed in it.
  const [base, setBase] = useState('');
  const [text, setText] = useState('');
  // The row the arrow keys moved to; without one, the first row while typing, else none.
  const [cursor, setCursor] = useState<number>();
  const field = useRef<HTMLInputElement>(null);
  const listId = useId();
  const recentLabel = useId();
  const collisionPadding = useOverlayPadding();
  const coarse = useMediaQuery('(pointer: coarse)');
  // Fetched once for suggestions; session creation invalidates it, so it needs no polling.
  const sessions = useResource<Schema['ListSessionsResponse']>(
    '/v1/sessions',
    { limit: 50 },
    canRead,
    0,
  );
  // The folder chosen already is where the picker opens, so it is not among them.
  const recent = recentDirectories(sessions.data?.sessions ?? [], RECENT + 1)
    .filter((path) => !sameDirectory(path, value))
    .slice(0, RECENT);
  const making = useAction();
  const typing = text.trim() !== '';
  const named = typedWithin(base, text);
  const typed = typedPath(named);
  const folder = typed?.folder ?? '';
  // The folder last listed stays while the next one is on its way, so the list does not jump.
  const listing = useQuery({
    queryKey: gatewayKey(device, LIST, { path: folder }),
    queryFn: ({ signal }) => runtime.gateway.get<Listing>(LIST, { path: folder }, signal),
    enabled: Boolean(device) && open && typed !== undefined,
    staleTime: 5000,
    retry: false,
    placeholderData: keepPreviousData,
  });
  // Whether what is listed is the folder typed, not the one before it.
  const upToDate = !listing.isPlaceholderData;
  const missing = listing.error instanceof ApiError && listing.error.status === 404;
  const failed = listing.error && !missing ? listing.error : undefined;
  const listed = typed ? listing.data : undefined;
  // The folder shown, as the server writes it, or as typed where it is not there.
  const shown = listed?.path ?? (isAbsolute(folder) ? folder : undefined);
  const name = typed?.name ?? '';
  const home = listing.data?.home ?? undefined;
  const choices = listed ? folderChoices(listed.entries, name) : [];
  const makeable =
    upToDate &&
    name !== '' &&
    (missing || (listed !== undefined && !hasFolder(listed.entries, name, isWindows(listed.path))));
  const rows: Row[] = [
    ...(typing ? [] : recent.map((path): Row => ({ kind: 'recent', path }))),
    ...(listed
      ? choices.slice(0, SHOWN).map((entry): Row => ({
          kind: 'folder',
          name: entry.name,
          path: join(listed.path, entry.name),
        }))
      : []),
    ...(makeable ? [{ kind: 'new', name: text.trim(), path: named.trim() } satisfies Row] : []),
  ];
  const active = Math.min(rows.length - 1, cursor ?? (typing && upToDate ? 0 : -1));
  const activeId = active >= 0 ? `${listId}-${active}` : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function choose(path: string) {
    if (path !== value.trim()) onChange(path);
    setOpen(false);
  }
  /** Shows the folders in `path`. */
  function show(path: string) {
    making.reset();
    setBase(path);
    setText('');
    setCursor(undefined);
    if (!coarse) field.current?.focus();
  }
  function up() {
    if (shown && !isRoot(shown)) show(parent(shown));
  }
  function make(path: string) {
    void making.run(async () => {
      const result = await runtime.gateway.send<Gateway['Made']>('POST', '/api/files/folders', {
        path,
        parents: true,
      });
      void queries.invalidateQueries({ queryKey: ['gateway', device, LIST] });
      choose(result.path);
    });
  }
  function act(row: Row) {
    if (making.busy) return;
    if (row.kind === 'new') make(row.path);
    else choose(row.path);
  }
  function toggle(next: boolean) {
    if (next) {
      setBase(value.trim() || start || '~');
      setText('');
      setCursor(undefined);
      making.reset();
    }
    setOpen(next);
  }
  function keys(event: KeyboardEvent<HTMLInputElement>) {
    const row = rows[active];
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setCursor(Math.max(-1, Math.min(rows.length - 1, active + step)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!upToDate) return;
      if (row) act(row);
      else if (listed) choose(listed.path);
    } else if (event.key === 'Tab' && !event.shiftKey && row && row.kind !== 'new' && upToDate) {
      event.preventDefault();
      show(row.path);
    } else if (event.key === 'Backspace' && !text) {
      event.preventDefault();
      up();
    }
  }
  function option(row: Row, index: number) {
    const { name, parent: above } =
      row.kind === 'recent' ? directoryLabel(row.path) : { name: row.name, parent: '' };
    return (
      <div
        key={`${row.kind}:${row.path}`}
        id={`${listId}-${index}`}
        role="option"
        aria-selected={index === active}
        className="directory-option"
        data-active={index === active || undefined}
        title={row.kind === 'new' ? undefined : row.path}
        onClick={() => act(row)}
      >
        {row.kind === 'new' ? (
          <FolderPlus size={15} aria-hidden="true" />
        ) : (
          <Folder size={15} aria-hidden="true" />
        )}
        <span className="directory-option-text">
          <span>{row.kind === 'new' ? `New folder “${name}”` : name}</span>
          {above && (
            <small>
              <MiddleEllipsis text={fromHome(above, home)} />
            </small>
          )}
        </span>
        {row.kind === 'folder' && sameDirectory(row.path, value) && (
          <Check className="directory-option-check" size={14} aria-hidden="true" />
        )}
        {row.kind !== 'new' && (
          <button
            type="button"
            tabIndex={-1}
            className="directory-into"
            aria-label={`Show folders in ${name}`}
            title="Show its folders"
            onClick={(event) => {
              event.stopPropagation();
              show(row.path);
            }}
          >
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }
  const recentRows = rows.filter((row) => row.kind === 'recent');
  const shownName = listed ? basename(listed.path) || listed.path : '';
  return (
    <Popover.Root open={open} onOpenChange={toggle}>
      <Popover.Trigger asChild {...trigger}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="directory-picker"
          data-field={fieldWidth || undefined}
          aria-label="Working directory"
          side="bottom"
          align="start"
          sideOffset={6}
          collisionPadding={collisionPadding}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            // Keep the on-screen keyboard closed until the field is chosen.
            if (!coarse) field.current?.focus();
          }}
        >
          <div className="directory-search">
            <input
              ref={field}
              role="combobox"
              aria-label="Filter, or type a path"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeId}
              value={text}
              placeholder="Filter, or type a path"
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => {
                making.reset();
                setText(event.target.value);
                setCursor(undefined);
              }}
              onKeyDown={keys}
            />
          </div>
          <div
            className="directory-scroll"
            id={listId}
            role="listbox"
            aria-label="Folders"
            // A click on a row keeps the keyboard in the field.
            onMouseDown={(event) => {
              if ((event.target as HTMLElement).closest('.directory-option'))
                event.preventDefault();
            }}
          >
            {recentRows.length > 0 && (
              <div role="group" aria-labelledby={recentLabel}>
                <div className="directory-section" id={recentLabel}>
                  Recent
                </div>
                {recentRows.map((row, index) => option(row, index))}
              </div>
            )}
            <div role="group" aria-label={shown ?? 'Folder'} data-stale={upToDate ? undefined : ''}>
              <div className="directory-place">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Up a folder"
                  title="Up a folder"
                  disabled={!shown || isRoot(shown)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={up}
                >
                  <ArrowUp size={14} />
                </Button>
                {shown && <Drives path={shown} onGo={show} />}
                {shown && <PathTrail path={shown} onGo={show} />}
              </div>
              {failed && (
                <div className="directory-failed">
                  <ErrorNotice error={failed} />
                </div>
              )}
              {rows.map((row, index) => (row.kind === 'recent' ? null : option(row, index)))}
              {choices.length > SHOWN && (
                <div className="directory-more">{choices.length - SHOWN} more</div>
              )}
            </div>
          </div>
          <div className="directory-footer">
            <ErrorNotice error={making.error} />
            <Button
              size="sm"
              disabled={!listed || !upToDate || making.busy}
              title={listed?.path}
              onClick={() => listed && choose(listed.path)}
            >
              <span className="directory-use">Use {shownName || 'folder'}</span>
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
