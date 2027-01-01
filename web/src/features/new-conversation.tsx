import { useEffect, useState, useSyncExternalStore } from 'react';
import { useCan, useConnection, useResource, useRuntime } from '../connections/context';
import type { Schema } from '../api/client';
import type { ComposerOptions } from '../session/controller';
import {
  DRAFT_TOO_LONG,
  useDraftConflict,
  useDraftText,
  useDraftTooLong,
  useTextDraft,
} from '../session/drafts';
import { DEFAULT_INPUT_HEIGHT, emptyComposerOptions } from '../session/composer-options';
import { MessageComposer } from '../components/message-composer';
import { Field, ErrorNotice } from '../components/common';
import { NoticeMessage } from '../components/notice-message';
import { useOpenSettings } from '../components/settings-control';
import { Button } from '../components/ui/button';
import { Dialog } from '../components/ui/dialog';
import { useSessionNavigation } from './session-navigation';
import {
  PermissionField,
  ProfileField,
  TurnSettingsFields,
  type TurnSettings,
} from './session-settings';
import type { NewSessionSettings } from './use-new-conversation';
import { WorkingDirectoryPicker } from './working-directory-picker';
import { ProjectField, ProjectSelect } from './project-select';
import { useProjects } from './projects-query';
import { focusMessage, useMentions } from '../components/workspace';
import { ImageViewerProvider } from '../components/image-attachment';

const subscribeToNothing = () => () => {};
/** A new conversation, with what opens the images attached to its message in full. */
export function NewConversation() {
  return (
    <ImageViewerProvider onReturnFocus={focusMessage}>
      <NewConversationPage />
    </ImageViewerProvider>
  );
}
function NewConversationPage() {
  const { controller, connection, info } = useConnection();
  const { storage } = useRuntime();
  const { newConversation: creation, setMobileSessionsOpen } = useSessionNavigation();
  const openSettings = useOpenSettings();
  const canWrite = useCan('sessions:w');
  const draft = useTextDraft(storage, connection?.id ?? '', 'new');
  const text = useDraftText(draft);
  const draftConflict = useDraftConflict(draft);
  const draftTooLong = useDraftTooLong(draft);
  // A path picked in Files is added to the message being written.
  useMentions(draft.setText);
  const options =
    useSyncExternalStore(controller?.subscribe ?? subscribeToNothing, () =>
      controller?.draft('new'),
    ) ?? emptyComposerOptions;
  const profiles = useResource<Schema['ProfilesResponse']>('/v1/profiles');
  const [height, setHeight] = useState(DEFAULT_INPUT_HEIGHT);
  const [settingsOpen, setSettingsOpen] = useState<{ pickers: boolean } | null>(null);
  const [error, setError] = useState<unknown>();
  const disabled = !canWrite || creation.busy;
  // Meka starts with no profile, and refuses a session until one is added.
  const noProfile = profiles.data?.profiles.length === 0;
  const projects = useProjects();
  const { project } = creation.settings;
  const permissions = info?.enabled_permissions ?? [];
  const permission = creation.settings.permission || info?.default_permission;
  const profileList = profiles.data?.profiles ?? [];
  const profile = creation.settings.profile || profileList.find((option) => option.default)?.name;
  // The pick outlives the session it opened, so one renamed or removed since then is dropped.
  const projectGone = Boolean(
    project && projects.data && !projects.data.projects.some(({ name }) => name === project),
  );
  useEffect(() => {
    if (projectGone) creation.setSettings({ ...creation.settings, project: '' });
  }, [projectGone, creation]);
  function updateOptions(patch: Partial<ComposerOptions>) {
    controller?.saveDraft('new', {
      ...(controller.draft('new') ?? emptyComposerOptions),
      ...patch,
    });
  }
  async function send() {
    const message = text;
    const id = await creation.start(message, options);
    if (id) draft.accepted(message);
  }
  return (
    <div className="conversation-wrap new-conversation">
      <div className="conversation-scroll">
        <div className="new-conversation-content">
          <header className="conversation-width new-session-intro">
            {noProfile ? (
              <>
                <h1>Add a model to start</h1>
                <p className="muted">Sign in to a provider and pick a model in Providers.</p>
                <div className="new-session-setup">
                  <Button onClick={() => openSettings('providers')}>Open Providers</Button>
                </div>
              </>
            ) : (
              <h1>New conversation</h1>
            )}
            {!canWrite && <p className="muted small">This connection is read only.</p>}
            <div className="new-session-notices">
              {/* The recovery notice explains an unconfirmed creation in place of its generic error. */}
              <ErrorNotice
                error={creation.uncertain ? undefined : creation.error}
                onDismiss={creation.acknowledge}
              />
              <ErrorNotice error={error} onDismiss={() => setError(undefined)} />
              <ErrorNotice error={error ? undefined : profiles.error} />
              {creation.uncertain && (
                <div className="new-session-recovery">
                  <NoticeMessage
                    notice={{
                      level: 'warning',
                      text: 'Session creation wasn’t confirmed, so the server may have created it. Check the session list before trying again.',
                    }}
                  />
                  <div className="message-actions">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        storage.layout({ sessionsCollapsed: false });
                        setMobileSessionsOpen(true);
                      }}
                    >
                      Show sessions
                    </Button>
                    <Button size="sm" variant="ghost" onClick={creation.acknowledge}>
                      I reviewed the session list
                    </Button>
                  </div>
                </div>
              )}
              {draftTooLong && (
                <NoticeMessage notice={{ level: 'warning', text: DRAFT_TOO_LONG }} />
              )}
              {draftConflict && (
                <div className="notice">
                  <div>
                    <p>This draft changed in another tab. Choose which version to keep.</p>
                    <div className="message-actions">
                      <Button size="sm" variant="secondary" onClick={() => draft.resolve(false)}>
                        Keep mine
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => draft.resolve(true)}>
                        Use other tab
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </header>
          {!noProfile && (
            <MessageComposer
              text={text}
              onTextChange={draft.setText}
              readOnly={!canWrite}
              pending={creation.busy}
              placeholder={creation.busy ? 'Creating session…' : 'Ask Meka to work on something…'}
              focusId="new"
              inputHeight={height}
              onResize={setHeight}
              resizeGeneration={0}
              onError={setError}
              permission={{
                value: permission,
                options: permissions,
                disabled,
                onChange: (permission) =>
                  creation.setSettings({ ...creation.settings, permission }),
              }}
              profile={{
                value: profile,
                profiles: profileList,
                disabled: disabled || !profileList.length,
                busy: false,
                locked: false,
                onChange: (profile) => creation.setSettings({ ...creation.settings, profile }),
              }}
              project={
                <ProjectSelect
                  value={project}
                  disabled={disabled}
                  onChange={(name) => creation.setSettings({ ...creation.settings, project: name })}
                />
              }
              attachments={{
                value: options.images,
                disabled,
                onChange: (update) =>
                  updateOptions({ images: update(controller?.draft('new')?.images ?? []) }),
              }}
              action={{
                kind: 'send',
                disabled:
                  disabled ||
                  creation.uncertain ||
                  (!text.trim() && !options.images.length && !options.skill),
                busy: creation.busy,
                run: () => void send(),
              }}
              settings={{
                disabled,
                busy: false,
                open: (pickers) => setSettingsOpen({ pickers }),
              }}
            >
              <div className="new-session-context">
                <WorkingDirectoryPicker
                  value={creation.settings.workingDirectory}
                  disabled={disabled}
                  onChange={(workingDirectory) =>
                    creation.setSettings({ ...creation.settings, workingDirectory })
                  }
                />
              </div>
              <Dialog
                open={settingsOpen !== null}
                onOpenChange={(open) => {
                  if (!open) setSettingsOpen(null);
                }}
                title="Session settings"
              >
                {settingsOpen && (
                  <NewSessionOptions
                    approvals={creation.settings.approvals}
                    pickers={
                      settingsOpen.pickers
                        ? { permissions, permission, profiles: profileList, profile, project }
                        : undefined
                    }
                    options={options}
                    disabled={disabled}
                    onSave={(changes, values) => {
                      creation.setSettings({ ...creation.settings, ...changes });
                      updateOptions(values);
                      setSettingsOpen(null);
                    }}
                  />
                )}
              </Dialog>
            </MessageComposer>
          )}
        </div>
      </div>
    </div>
  );
}

function NewSessionOptions({
  approvals,
  pickers,
  options,
  disabled,
  onSave,
}: {
  approvals: string;
  /** The composer's pickers, where it has no room for them: what they offer and show. */
  pickers?:
    | {
        permissions: string[];
        permission: string | undefined;
        profiles: Schema['ProfileView'][];
        profile: string | undefined;
        project: string;
      }
    | undefined;
  options: ComposerOptions;
  disabled: boolean;
  onSave: (changes: Partial<NewSessionSettings>, turn: TurnSettings) => void;
}) {
  const [approval, setApproval] = useState(approvals);
  const [permission, setPermission] = useState(pickers?.permission);
  const [profile, setProfile] = useState(pickers?.profile);
  const [project, setProject] = useState(pickers?.project ?? '');
  // Only delivery fields: attachments can change while the dialog is open.
  const [turn, setTurn] = useState<TurnSettings>({
    mode: options.mode,
    skill: options.skill,
    retention: options.retention,
    source: options.source,
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled) return;
        onSave(
          {
            approvals: approval,
            // A default left as it was stays the default rather than becoming a pick.
            ...(pickers && permission && permission !== pickers.permission ? { permission } : {}),
            ...(pickers && profile && profile !== pickers.profile ? { profile } : {}),
            ...(pickers ? { project } : {}),
          },
          turn,
        );
      }}
    >
      <fieldset className="form-stack" disabled={disabled}>
        {pickers && (
          <>
            <PermissionField
              value={permission}
              options={pickers.permissions}
              disabled={disabled}
              onChange={setPermission}
            />
            <ProfileField
              value={profile}
              profiles={pickers.profiles}
              disabled={disabled}
              onChange={setProfile}
            />
            <ProjectField value={project} disabled={disabled} onChange={setProject} />
          </>
        )}
        <Field label="Approval mode">
          <select value={approval} onChange={(event) => setApproval(event.target.value)}>
            <option value="">Server default</option>
            <option value="true">Ask for approval</option>
            <option value="false">Deny above permission level</option>
          </select>
        </Field>
        <TurnSettingsFields
          draft={turn}
          setDraft={(values) => setTurn({ ...turn, ...values })}
          canWrite={!disabled}
          hasImages={options.images.length > 0}
        />
        <Button type="submit">Save settings</Button>
      </fieldset>
    </form>
  );
}
