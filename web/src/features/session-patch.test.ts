import { describe, expect, it } from 'vitest';
import { sessionPatch } from './session-patch';

const initial = {
  working_directory: '/work',
  project: 'studio',
  approvals: true,
  permission: 'workspace',
  profile: 'claude-opus',
};
const unchanged = {
  workingDirectory: '/work',
  project: 'studio',
  approvals: true,
  permission: 'workspace',
  profile: 'claude-opus',
};

describe('sessionPatch', () => {
  it('sends nothing for a form saved as it opened', () => {
    expect(sessionPatch(initial, unchanged)).toEqual({});
    expect(
      sessionPatch(
        { ...initial, working_directory: null, permission: null },
        { ...unchanged, workingDirectory: '', permission: null },
      ),
    ).toEqual({});
  });

  it('sends each field changed, and only those', () => {
    expect(sessionPatch(initial, { ...unchanged, permission: 'unrestricted' })).toEqual({
      permission: 'unrestricted',
    });
    expect(sessionPatch(initial, { ...unchanged, profile: 'gpt' })).toEqual({ profile: 'gpt' });
    expect(
      sessionPatch(initial, {
        workingDirectory: '',
        project: '',
        approvals: false,
        permission: 'read',
        profile: 'gpt',
      }),
    ).toEqual({
      working_directory: '',
      project: '',
      approvals: false,
      permission: 'read',
      profile: 'gpt',
    });
  });
});
