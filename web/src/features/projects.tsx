import { useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, FolderKanban, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAction } from '../components/actions';
import { useCan, useConnection, useRuntime, useSettings } from '../connections/context';
import { segment, type Schema } from '../api/client';
import { Button } from '../components/ui/button';
import { Dialog } from '../components/ui/dialog';
import { ConfirmAction, Empty, ErrorNotice, Field, Loading } from '../components/common';
import { RowMenu } from '../components/row-menu';
import { ago } from '../components/time';
import { useProjects } from './projects-query';

type Opened = { kind: 'rename' | 'remove'; name: string };

/** How many of a thing there are, as `1 memory` or `118 memories`. */
function count(value: number, one: string, many: string) {
  return `${value.toLocaleString()} ${value === 1 ? one : many}`;
}

/** Meka's projects, a line apiece, so a long list reads at a glance. */
export function ProjectsPage() {
  const { api } = useConnection();
  const runtime = useRuntime();
  // A project is a memory tier, so Meka writes projects under the memory scope.
  const canWrite = useCan('memory:w');
  const writable = canWrite ? undefined : 'Requires memory:w';
  const projects = useProjects();
  const { hiddenProjects } = useSettings();
  const [creating, setCreating] = useState(false);
  const [opened, setOpened] = useState<Opened>();
  // What opened a dialog takes the focus back once it closes, if it is still there.
  const opener = useRef<HTMLElement>(null);
  const open = (next: Opened) => (trigger: HTMLElement) => {
    opener.current = trigger;
    setOpened(next);
  };
  const dialog = {
    onOpenChange: (value: boolean) => {
      if (!value) setOpened(undefined);
    },
    onCloseAutoFocus: (event: Event) => {
      event.preventDefault();
      if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
    },
  };
  const renaming = opened?.kind === 'rename' ? opened.name : undefined;
  const removing = opened?.kind === 'remove' ? opened.name : undefined;
  const listed = projects.data?.projects;
  return (
    <div className="page">
      <header className="page-heading">
        <h1>Projects</h1>
        <Button disabled={!canWrite} title={writable} onClick={() => setCreating(true)}>
          <Plus size={16} />
          New project
        </Button>
      </header>
      <ErrorNotice error={projects.error} />
      {projects.isFetching && !projects.data && <Loading fill />}
      {listed && listed.length > 0 && (
        <ul className="panel project-list" aria-label="Projects">
          {listed.map((project) => {
            const hidden = hiddenProjects.includes(project.name);
            return (
              <li className="project-row" key={project.name}>
                <span className="project-name">
                  <FolderKanban size={16} aria-hidden="true" />
                  <strong title={project.name}>{project.name}</strong>
                  {hidden && <span className="project-hidden">Hidden</span>}
                </span>
                <span className="project-facts">
                  <span>{count(project.memories, 'memory', 'memories')}</span>
                  <span>{count(project.sessions, 'session', 'sessions')}</span>
                  <span>
                    Added{' '}
                    <time
                      dateTime={project.created_at}
                      title={new Date(project.created_at).toLocaleString()}
                    >
                      {ago(project.created_at)}
                    </time>
                  </span>
                </span>
                <RowMenu
                  label={`More for ${project.name}`}
                  items={[
                    {
                      label: hidden ? 'Show in sidebar' : 'Hide in sidebar',
                      icon: hidden ? <Eye size={14} /> : <EyeOff size={14} />,
                      inPlace: true,
                      onSelect: () =>
                        hidden
                          ? runtime.storage.showProject(project.name)
                          : runtime.storage.hideProject(
                              project.name,
                              listed.map((each) => each.name),
                            ),
                    },
                    {
                      label: 'Rename',
                      icon: <Pencil size={14} />,
                      title: writable,
                      disabled: !canWrite,
                      onSelect: open({ kind: 'rename', name: project.name }),
                    },
                    {
                      label: 'Remove',
                      icon: <Trash2 size={14} />,
                      title: writable,
                      disabled: !canWrite,
                      danger: true,
                      onSelect: open({ kind: 'remove', name: project.name }),
                    },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
      {listed?.length === 0 && <Empty title="No projects yet" />}
      <Dialog open={creating} onOpenChange={setCreating} title="New project">
        {creating && (
          <ProjectForm
            onSaved={async () => {
              await runtime.queries.invalidateQueries();
              setCreating(false);
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={renaming !== undefined}
        {...dialog}
        title="Rename project"
        description="Its sessions and memories move with it."
      >
        {renaming !== undefined && (
          <ProjectForm
            initial={renaming}
            onSaved={async (name) => {
              // Hidden, it stays so under its new name.
              if (name !== renaming && hiddenProjects.includes(renaming)) {
                runtime.storage.showProject(renaming);
                runtime.storage.hideProject(name, [
                  ...(listed ?? []).map((each) => each.name),
                  name,
                ]);
              }
              await runtime.queries.invalidateQueries();
              setOpened(undefined);
            }}
          />
        )}
      </Dialog>
      <ConfirmAction
        open={removing !== undefined}
        {...dialog}
        title="Remove project"
        description={`Remove “${removing ?? ''}”? Meka removes a project only once no memory or session is on it.`}
        onConfirm={async () => {
          if (removing === undefined || !api) return;
          await api.mutate('DELETE', `/v1/projects/${segment(removing)}`);
          runtime.storage.showProject(removing);
          await runtime.queries.invalidateQueries();
        }}
      />
    </div>
  );
}

/** Adds a project, or renames `initial`, and hands on the name Meka saved it under. */
export function ProjectForm({
  initial,
  onSaved,
}: {
  initial?: string;
  onSaved: (name: string) => Promise<void>;
}) {
  const { api } = useConnection();
  const [name, setName] = useState(initial ?? '');
  const action = useAction();
  async function submit(event: FormEvent) {
    event.preventDefault();
    // Opened from a settings form, this one is inside that form's React tree, which would take
    // its submit as its own.
    event.stopPropagation();
    await action.run(async () => {
      if (!api) return;
      const body = { name } satisfies Schema['ProjectNameRequest'];
      let saved = name;
      if (initial === undefined)
        saved = (await api.mutate<Schema['ProjectView']>('POST', '/v1/projects', body)).name;
      else if (name !== initial)
        saved = (
          await api.mutate<Schema['ProjectView']>('PATCH', `/v1/projects/${segment(initial)}`, body)
        ).name;
      await onSaved(saved);
    });
  }
  return (
    <form onSubmit={(event) => void submit(event)}>
      <fieldset className="form-stack" disabled={action.busy}>
        <Field label="Name" hint="Letters, digits, hyphens, and underscores.">
          <input
            required
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            pattern="[A-Za-z0-9][A-Za-z0-9_\-]*"
            placeholder="webdev"
          />
        </Field>
        <ErrorNotice error={action.error} />
        <div className="actions">
          <Button type="submit" disabled={action.busy}>
            {action.busy ? 'Saving…' : initial === undefined ? 'Add project' : 'Rename'}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
