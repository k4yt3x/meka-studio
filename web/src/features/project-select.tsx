import * as Select from '@radix-ui/react-select';
import { useRef, useState, type ComponentProps } from 'react';
import { Check, ChevronDown, FolderKanban, Plus } from 'lucide-react';
import { Dialog } from '../components/ui/dialog';
import { Field } from '../components/common';
import { useOverlayPadding } from '../components/visual-viewport';
import { useCan, useRuntime } from '../connections/context';
import { ProjectForm } from './projects';
import { projectNames, useProjects } from './projects-query';

// Radix takes no empty value, and no project name starts with a hyphen or a plus sign.
const NONE = '-';
const NEW = '+';

/**
 * The project a session is on, or a new one opens on, beside the profile. It offers Meka's projects
 * and, under memory:w, adds one and picks it; with neither to offer, it is not shown.
 */
export function ProjectSelect({
  value,
  disabled,
  busy = false,
  locked = false,
  onChange,
}: {
  value: string;
  disabled: boolean;
  busy?: boolean;
  locked?: boolean;
  onChange: (project: string) => void;
}) {
  const canCreate = useCanCreateProject();
  const projects = useProjects();
  const collisionPadding = useOverlayPadding();
  const [creating, setCreating] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const opening = useRef(false);
  // A project gone from the store stays named: Meka refuses the session's next turn and says how
  // to move it, where dropping the name here would move the session off it unasked.
  const names = projectNames(projects.data, value);
  if (!names.length && !canCreate) return null;
  return (
    <>
      <Select.Root
        value={value || NONE}
        onValueChange={(name) => {
          if (name === NEW) {
            opening.current = true;
            setCreating(true);
          } else onChange(name === NONE ? '' : name);
        }}
        disabled={disabled}
      >
        <Select.Trigger
          ref={trigger}
          className="project-trigger"
          aria-label="Project"
          aria-busy={busy || undefined}
          data-saving={busy || undefined}
          title={`Project: ${value || 'none'}${locked ? ' (available when idle)' : ''}`}
        >
          <span className="composer-select-label">
            <FolderKanban size={14} aria-hidden="true" />
            <Select.Value />
          </span>
          <Select.Icon className="composer-select-chevron">
            <ChevronDown size={14} />
          </Select.Icon>
        </Select.Trigger>
        <Select.Portal>
          <Select.Content
            className="profile-popup"
            aria-label="Project options"
            position="popper"
            side="top"
            align="end"
            sideOffset={6}
            collisionPadding={collisionPadding}
            onCloseAutoFocus={(event) => {
              // The new project's dialog has opened by now, and focus belongs in its name field.
              if (!opening.current) return;
              opening.current = false;
              event.preventDefault();
            }}
          >
            <Select.Viewport>
              {[NONE, ...names].map((name) => (
                <Select.Item className="composer-select-option" key={name} value={name}>
                  <Select.ItemText>{name === NONE ? 'No project' : name}</Select.ItemText>
                  <Select.ItemIndicator className="composer-select-check">
                    <Check size={14} />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
              {canCreate && (
                <>
                  <Select.Separator className="menu-separator" />
                  <Select.Item className="composer-select-option" value={NEW}>
                    <Plus size={14} aria-hidden="true" />
                    <Select.ItemText>New project…</Select.ItemText>
                  </Select.Item>
                </>
              )}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>
      </Select.Root>
      <NewProjectDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={onChange}
        onCloseAutoFocus={(event) => {
          // The option that opened the dialog is gone, so focus returns to the picker.
          event.preventDefault();
          trigger.current?.focus();
        }}
      />
    </>
  );
}

/**
 * The project field of a settings form: Meka's projects and, under memory:w, a new one; with
 * neither to offer, it is not shown.
 */
export function ProjectField({
  value,
  disabled,
  hint,
  onChange,
}: {
  value: string;
  disabled: boolean;
  hint?: string | undefined;
  onChange: (project: string) => void;
}) {
  const canCreate = useCanCreateProject();
  const projects = useProjects();
  const [creating, setCreating] = useState(false);
  const names = projectNames(projects.data, value);
  if (!names.length && !canCreate) return null;
  return (
    <>
      <Field label="Project" hint={hint}>
        <select
          value={value}
          disabled={disabled}
          onChange={(event) => {
            if (event.target.value === NEW) setCreating(true);
            else onChange(event.target.value);
          }}
        >
          <option value="">No project</option>
          {names.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          {canCreate && <option value={NEW}>New project…</option>}
        </select>
      </Field>
      <NewProjectDialog open={creating} onOpenChange={setCreating} onCreated={onChange} />
    </>
  );
}

/** A project is a memory tier, so Meka adds projects under the memory scope. */
function useCanCreateProject() {
  return useCan('memory:w');
}

/** Adds a project, and hands its name on once the project list holds it. */
function NewProjectDialog({
  open,
  onOpenChange,
  onCreated,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (name: string) => void;
  onCloseAutoFocus?: ComponentProps<typeof Dialog>['onCloseAutoFocus'];
}) {
  const runtime = useRuntime();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New project"
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {open && (
        <ProjectForm
          onSaved={async (name) => {
            // The list is read again before the pick, as a new session drops a pick it lacks.
            await runtime.queries.invalidateQueries();
            onOpenChange(false);
            onCreated(name);
          }}
        />
      )}
    </Dialog>
  );
}
