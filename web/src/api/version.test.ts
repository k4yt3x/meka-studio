import { expect, it } from 'vitest';
import { minimumVersion, supportsVersion } from './version';

it('reads the shared minimum', () => expect(minimumVersion).toBe('0.100.0'));
it.each(['0.100.0', '0.100.1', '0.101.0', '1.0.0', '0.100.0+build.1'])(
  'connects to Meka %s',
  (version) => expect(supportsVersion(version)).toBe(true),
);
// A part is compared as a number: 99 is less than 100, though it sorts after it as text.
it.each(['', '0.59.0', '0.98.0', '0.99.9', '0.100.0-rc.1', 'unknown', '0.100', '0.100.0extra'])(
  'refuses older or unrecognized servers: %s',
  (version) => expect(supportsVersion(version)).toBe(false),
);
