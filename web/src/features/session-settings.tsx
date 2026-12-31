import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useAction } from '../components/actions';
import {
  useCan,
  useConnection,
  useResource,
  useRuntime,
  useSettings,
} from '../connections/context';
import type { Schema } from '../api/client';
import { Field, ErrorNotice } from '../components/common';
import { Button } from '../components/ui/button';
import type { ComposerOptions } from '../session/controller';
import { ProjectField } from './project-select';
import { profileLabel, providerGroups } from './providers-model';
import { sessionPatch } from './session-patch';
import { WorkingDirectoryField } from './working-directory-picker';

export type TurnSettings = Pick<ComposerOptions, 'mode' | 'skill' | 'retention' | 'source'>;

/** The composer's pickers, carried by the dialog where the composer has no room for them. */
export type Pickers = { profiles: Schema['ProfileView'][]; profileLocked: boolean };

export function ComposerSettingsForm({
  session,
  options,
  hasImages,
  running,
  pickers,
  onSaved,
}: {
  session: Schema['SessionResponse'];
  options: TurnSettings;
  hasImages: boolean;
  running: boolean;
  pickers?: Pickers | undefined;
  onSaved: (options: TurnSettings) => void;
}) {
  const [draft, setDraft] = useState(options);
  const canWrite = useCan('sessions:w') && !session.parent_id;
  return (
    <SessionForm
      session={session}
      running={running}
      pickers={pickers}
      onSaved={() => onSaved(draft)}
    >
      <TurnSettingsFields
        draft={draft}
        setDraft={setDraft}
        canWrite={canWrite}
        hasImages={hasImages}
      />
    </SessionForm>
  );
}

export function TurnSettingsFields({
  draft,
  setDraft,
  canWrite,
  hasImages,
}: {
  draft: TurnSettings;
  setDraft: (value: TurnSettings) => void;
  canWrite: boolean;
  hasImages: boolean;
}) {
  const skills = useResource<Schema['SkillView'][]>('/v1/skills');
  const direct = hasImages || Boolean(draft.skill) || draft.retention !== 'keep';
  return (
    <>
      <Field
        label="While the agent is working"
        hint={direct ? 'Unavailable with the selected delivery options.' : undefined}
      >
        <select
          value={draft.mode}
          disabled={direct || !canWrite}
          onChange={(event) => setDraft({ ...draft, mode: event.target.value })}
        >
          <option value="steer">Steer</option>
          <option value="followup">Queue</option>
          <option value="interrupt">Interrupt and send</option>
        </select>
      </Field>
      <Field label="Activate skill">
        <select
          value={draft.skill}
          disabled={!canWrite}
          onChange={(event) => setDraft({ ...draft, skill: event.target.value })}
        >
          <option value="">No skill</option>
          {draft.skill && !skills.data?.some((skill) => skill.name === draft.skill) && (
            <option value={draft.skill}>{draft.skill}</option>
          )}
          {skills.data?.map((skill) => (
            <option key={skill.name} value={skill.name}>
              {skill.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Unanswered direct-turn message">
        <select
          value={draft.retention}
          disabled={!canWrite}
          onChange={(event) => setDraft({ ...draft, retention: event.target.value })}
        >
          <option value="keep">Keep (server default)</option>
          <option value="withdraw">Withdraw</option>
        </select>
      </Field>
      <Field label="Inbox source">
        <input
          value={draft.source}
          placeholder="Server default"
          disabled={direct || !canWrite}
          onChange={(event) => setDraft({ ...draft, source: event.target.value })}
        />
      </Field>
      <ErrorNotice error={skills.error} />
    </>
  );
}

function SessionForm({
  session,
  onSaved,
  children,
  running = false,
  pickers,
}: {
  session: Schema['SessionResponse'];
  onSaved: (id: string) => void;
  children?: ReactNode;
  running?: boolean;
  pickers?: Pickers | undefined;
}) {
  const { controller, info } = useConnection();
  const runtime = useRuntime();
  const [initial] = useState(session);
  const canWrite = useCan('sessions:w') && !session?.parent_id;
  const activeTurn = running || session?.turn_in_flight;
  const [permission, setPermission] = useState(session.permission);
  const [profile, setProfile] = useState(session.profile);
  const [workingDirectory, setWorkingDirectory] = useState(session?.working_directory ?? '');
  const [project, setProject] = useState(session.project);
  const [approvals, setApprovals] = useState(String(session.approvals));
  const action = useAction();
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      const body = sessionPatch(initial, {
        workingDirectory,
        project,
        approvals: approvals === 'true',
        permission,
        profile,
      });
      if (!controller) throw new Error('Reconnect before changing session settings.');
      const response = Object.keys(body).length
        ? await controller.patchSettings(session.id, body)
        : session;
      // A session moved onto a hidden project lists it with the others again.
      if (body.project !== undefined) runtime.storage.showProject(response.project);
      onSaved(response.id);
    });
  }
  return (
    <form onSubmit={(event) => void submit(event)}>
      <fieldset className="form-stack" disabled={action.busy}>
        {pickers && (
          <>
            <PermissionField
              value={permission ?? undefined}
              options={info?.enabled_permissions ?? []}
              disabled={!canWrite}
              onChange={setPermission}
            />
            <ProfileField
              value={profile}
              profiles={pickers.profiles}
              disabled={!canWrite || pickers.profileLocked}
              hint={pickers.profileLocked ? 'Profile is locked during a turn.' : undefined}
              onChange={setProfile}
            />
          </>
        )}
        <WorkingDirectoryField
          value={workingDirectory}
          disabled={!canWrite || Boolean(activeTurn)}
          hint={activeTurn ? 'Directory is locked during a turn.' : undefined}
          onChange={setWorkingDirectory}
        />
        <ProjectField
          value={project}
          disabled={!canWrite || Boolean(activeTurn)}
          hint={activeTurn ? 'Project is locked during a turn.' : undefined}
          onChange={setProject}
        />
        <Field label="Approval mode">
          <select
            value={approvals}
            disabled={!canWrite}
            onChange={(event) => setApprovals(event.target.value)}
          >
            <option value="true">Ask for approval</option>
            <option value="false">Deny above permission level</option>
          </select>
        </Field>
        {children}
        <ErrorNotice error={action.error} />
        <Button type="submit" disabled={action.busy || !canWrite}>
          {action.busy ? 'Saving…' : 'Save settings'}
        </Button>
      </fieldset>
    </form>
  );
}

/** The permission mode, one tap from any other: Meka's enabled modes, and the current one. */
export function PermissionField({
  value,
  options,
  disabled,
  onChange,
}: {
  value: string | undefined;
  options: string[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const values = value && !options.includes(value) ? [value, ...options] : options;
  if (!values.length) return null;
  return (
    <div className="field">
      <span id={id}>Permission mode</span>
      <div className="segmented permission-modes" role="radiogroup" aria-labelledby={id}>
        {values.map((option) => (
          <label key={option}>
            <input
              type="radio"
              name={id}
              value={option}
              checked={value === option}
              disabled={disabled || !options.includes(option)}
              onChange={() => onChange(option)}
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** The profile, under its account in the order Providers puts them in. */
export function ProfileField({
  value,
  profiles,
  disabled,
  hint,
  onChange,
}: {
  value: string | undefined;
  profiles: Schema['ProfileView'][];
  disabled: boolean;
  hint?: string | undefined;
  onChange: (value: string) => void;
}) {
  const groups = providerGroups(undefined, profiles, useSettings().providerOrder);
  const missing = value && !profiles.some((profile) => profile.name === value);
  return (
    <Field label="Profile" hint={hint}>
      <select
        value={value ?? ''}
        disabled={disabled || !profiles.length}
        onChange={(event) => onChange(event.target.value)}
      >
        {missing && (
          <option value={value} disabled>
            {value}
          </option>
        )}
        {groups.map((group) =>
          groups.length > 1 ? (
            <optgroup key={group.name} label={group.name}>
              {group.profiles.map((profile) => (
                <option key={profile.name} value={profile.name}>
                  {profileLabel(profile)}
                </option>
              ))}
            </optgroup>
          ) : (
            group.profiles.map((profile) => (
              <option key={profile.name} value={profile.name}>
                {profileLabel(profile)}
              </option>
            ))
          ),
        )}
      </select>
    </Field>
  );
}
