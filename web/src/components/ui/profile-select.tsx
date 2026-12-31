import * as Select from '@radix-ui/react-select';
import { Asterisk, Check, ChevronDown } from 'lucide-react';
import { segment, type Schema } from '../../api/client';
import { useCan, useConnection, useRuntime, useSettings } from '../../connections/context';
import { profileHint, providerGroups } from '../../features/providers-model';
import { useAction } from '../actions';
import { useOverlayPadding } from '../visual-viewport';

/**
 * Makes a profile Meka's default, the one a session gets when it names none, as its switch in
 * Providers does; nothing where the connection may not change Meka's configuration.
 */
function useMakeDefault(onError: (error: unknown) => void) {
  const { api } = useConnection();
  const { queries } = useRuntime();
  const allowed = useCan('config:w');
  const action = useAction(onError);
  if (!api || !allowed) return;
  return (name: string) =>
    void action.run(async () => {
      await api.mutate('PATCH', `/v1/profiles/${segment(name)}`, {
        default: true,
      } satisfies Schema['PatchProfileRequest']);
      await queries.invalidateQueries();
    });
}

export function ProfileSelect({
  value,
  profiles,
  disabled,
  busy,
  locked,
  onChange,
  onError,
}: {
  value: string | undefined;
  profiles: Schema['ProfileView'][];
  disabled: boolean;
  busy: boolean;
  locked: boolean;
  onChange: (value: string) => void;
  onError: (error: unknown) => void;
}) {
  const makeDefault = useMakeDefault(onError);
  /** Whether a click or a key on a row asks for the default: Shift, where it can be set. */
  const asksDefault = (event: { shiftKey: boolean }) => Boolean(makeDefault) && event.shiftKey;
  const missing = value && !profiles.some((profile) => profile.name === value);
  const collisionPadding = useOverlayPadding();
  // Under their accounts, in the order Providers puts them in.
  const groups = providerGroups(undefined, profiles, useSettings().providerOrder);
  return (
    <Select.Root value={value ?? ''} onValueChange={onChange} disabled={disabled}>
      <Select.Trigger
        className="profile-trigger"
        aria-label="Profile"
        aria-busy={busy || undefined}
        data-saving={busy || undefined}
        title={`Profile: ${value ?? 'not reported'}${locked ? ' (available when idle)' : ''}`}
      >
        <span className="composer-select-label">
          <Select.Value placeholder="Profile" />
        </span>
        <Select.Icon className="composer-select-chevron">
          <ChevronDown size={14} />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          className="profile-popup"
          aria-label="Profile options"
          position="popper"
          side="top"
          align="end"
          sideOffset={6}
          collisionPadding={collisionPadding}
        >
          <Select.Viewport>
            {missing && (
              <Select.Item className="composer-select-option" value={value} disabled>
                <Select.ItemText>{value}</Select.ItemText>
              </Select.Item>
            )}
            {groups.map((group) => (
              <Select.Group key={group.name}>
                {groups.length > 1 && (
                  <Select.Label className="menu-label">{group.name}</Select.Label>
                )}
                {group.profiles.map((profile) => (
                  <Select.Item
                    className="composer-select-option"
                    key={profile.name}
                    value={profile.name}
                    title={profileHint(profile, Boolean(makeDefault))}
                    // Radix picks a row as a mouse lets go of it, and on a touch's or a pen's
                    // click. With Shift held it does neither, so the session's profile stays and
                    // the list stays open, where the mark is seen to move.
                    // A press with Shift held would otherwise stretch the page's selection to
                    // the row.
                    onPointerDown={(event) => {
                      if (asksDefault(event)) event.preventDefault();
                    }}
                    onPointerUp={(event) => {
                      if (asksDefault(event)) event.preventDefault();
                    }}
                    onClick={(event) => {
                      if (!asksDefault(event)) return;
                      event.preventDefault();
                      if (!profile.default) makeDefault?.(profile.name);
                    }}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' || !asksDefault(event)) return;
                      event.preventDefault();
                      if (!profile.default) makeDefault?.(profile.name);
                    }}
                  >
                    {/* The mark stands outside the words the picker's own box repeats. */}
                    <span>
                      <Select.ItemText>{profile.name}</Select.ItemText>
                      {profile.default && (
                        <span className="profile-default" aria-hidden="true">
                          <Asterisk strokeWidth={2.5} />
                        </span>
                      )}
                    </span>
                    <Select.ItemIndicator className="composer-select-check">
                      <Check size={14} />
                    </Select.ItemIndicator>
                  </Select.Item>
                ))}
              </Select.Group>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
