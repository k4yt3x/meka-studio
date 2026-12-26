import { describe, expect, it } from 'vitest';
import { titleBarNow } from './title-bar';

describe('the title bar of a window', () => {
  it('follows the setting only where the app left it to the settings', () => {
    expect(titleBarNow('app', true)).toBe('system');
    expect(titleBarNow('system', false)).toBe('app');
    expect(titleBarNow('system', true)).toBe('system');
    expect(titleBarNow('system', undefined), 'before the settings are read').toBe('system');
    expect(titleBarNow('overlay', true)).toBe('overlay');
    expect(titleBarNow(undefined, true), 'a browser, or a second window').toBeUndefined();
  });
});
