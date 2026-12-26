import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { PanelViews } from './common';

it('marks the view shown as pressed, and no other', () => {
  const html = renderToStaticMarkup(
    <PanelViews
      label="Tasks shown"
      shown="all"
      onShow={() => {}}
      views={[
        { id: 'running', name: 'Running' },
        { id: 'all', name: 'All' },
      ]}
    />,
  );
  expect(html).toContain('aria-label="Tasks shown"');
  expect(html).toMatch(/aria-pressed="false"[^>]*>Running</);
  expect(html).toMatch(/aria-pressed="true"[^>]*>All</);
});
