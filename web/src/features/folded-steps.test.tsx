import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Steps } from './folded-steps';
import { thinkingId } from './use-settled';

const run = (props: { finished?: boolean; count?: number; hold?: boolean }) =>
  renderToStaticMarkup(
    <Steps
      id="session:call"
      finished={props.finished ?? true}
      count={props.count ?? 3}
      hold={props.hold ?? false}
      label="Ran 3 commands"
      failed={0}
    >
      <p>a step</p>
    </Steps>,
  );

it('folds a finished run to its line, and shows one that goes on, or of one step, as it is', () => {
  const folded = run({});
  expect(folded).toContain('aria-expanded="false"');
  expect(folded).toContain('Ran 3 commands');
  expect(folded).not.toContain('a step');
  for (const open of [run({ finished: false }), run({ count: 1 })]) {
    expect(open).toContain('a step');
    expect(open).not.toContain('steps-toggle');
  }
});

it('folds a finished run that comes into the page while the reader is scrolled up', () => {
  // As the earlier history read in above them does: only what they were shown open stays open.
  const folded = run({ hold: true });
  expect(folded).toContain('aria-expanded="false"');
  expect(folded).not.toContain('a step');
});

it('names a thinking by how it begins, the same live and saved', () => {
  const first =
    'The request is short, so first I look at what is there, and weigh two ways of doing it before choosing.';
  // What streams as one may be saved in parts, with a blank line between them.
  expect(thinkingId('s', first + 'Then the second part.')).toBe(
    thinkingId('s', first + '\n\nThen the second part.'),
  );
  expect(thinkingId('s', '\n  ' + first)).toBe(thinkingId('s', first));
  expect(thinkingId('s', first)).not.toBe(thinkingId('other', first));
  expect(thinkingId('s', first)).not.toBe(thinkingId('s', 'Another ' + first));
  // A short one is named by all of it.
  expect(thinkingId('s', 'Short.')).not.toBe(thinkingId('s', 'Short, but longer.'));
});
