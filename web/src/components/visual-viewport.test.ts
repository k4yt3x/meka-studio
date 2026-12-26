import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { TOP_INSETS } from './visual-viewport';

it('keeps menus clear of all that the page starts under', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const inset = /--app-inset-top:\s*calc\(([^;]*)\);/.exec(css)?.[1] ?? '';
  const added = [...inset.matchAll(/var\((--[\w-]+)/g)].map(([, name]) => name);
  expect(added.length).toBeGreaterThan(0);
  expect([...TOP_INSETS].sort()).toEqual(added.sort());
});
