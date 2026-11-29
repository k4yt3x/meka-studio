import { describe, expect, it } from 'vitest';
import { splitName } from './split-name';

describe('splitName', () => {
  it('keeps the shortest last part that tells names with one prefix apart', () => {
    expect(splitName('claude-narexium-opus-5-5')).toEqual(['claude-narexium-', 'opus-5-5']);
    expect(splitName('claude-narexium-fable-5-2')).toEqual(['claude-narexium-', 'fable-5-2']);
    expect(splitName('gpt-6-sol-daybreak-blue')).toEqual(['gpt-6-sol-', 'daybreak-blue']);
    expect(splitName('team_model.v2/large build')).toEqual(['team_model.v2/', 'large build']);
  });

  it('leaves whole a name with no last part to keep', () => {
    expect(splitName('llamacpp')).toEqual(['llamacpp', '']);
    expect(splitName('-abcdefgh')).toEqual(['-abcdefgh', '']);
    expect(splitName('a-bcdef')).toEqual(['a-bcdef', '']);
    expect(splitName('ab-cdefgh')).toEqual(['ab-', 'cdefgh']);
    expect(splitName('')).toEqual(['', '']);
  });
});
