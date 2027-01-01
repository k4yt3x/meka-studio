import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ToolCard } from './tool-card';
import { WorkspaceProvider, type Workspace } from './workspace';

it('shows the primary argument in the heading while retaining full arguments and results', () => {
  const html = renderToStaticMarkup(
    <ToolCard
      name="shell_execute"
      input={{ command: 'pwd', timeout_ms: 30000 }}
      status="Completed"
      isError={false}
    >
      <p>Tool result</p>
    </ToolCard>,
  );
  expect(html).toContain('<code>pwd</code>');
  expect(html).toMatch(/<svg[^>]*lucide-square-terminal[^>]*tool-symbol/);
  expect(html).toContain('timeout_ms');
  expect(html).toContain('30000');
  expect(html).toContain('<p>Tool result</p>');
  expect(html).toContain('Completed');
});

it('renders server summaries as text rather than markup or Markdown', () => {
  const html = renderToStaticMarkup(
    <ToolCard
      name="mcp__server__query"
      input={{ hidden: 'another argument' }}
      displaySummary={'<img src=x onerror=alert(1)> **plain**'}
      status="Running"
      isError={false}
    >
      {null}
    </ToolCard>,
  );
  expect(html).toContain('&lt;img');
  expect(html).toContain('**plain**');
  expect(html).not.toContain('<img');
  expect(html).not.toContain('<strong>');
});

it('keeps unknown and argument-free tools bare and preserves their error state', () => {
  const html = renderToStaticMarkup(
    <ToolCard name="unknown_tool" input={{ path: '/not guessed' }} status="Error" isError>
      {null}
    </ToolCard>,
  );
  expect(html).not.toContain('tool-argument');
  expect(html).toContain('tool-error');
  expect(html).toContain('unknown_tool');
  expect(html).toContain('Error');
});

it('makes a file call’s path the way to its file, found from the session’s folder', () => {
  const card = (name: string, input: unknown) => (
    <ToolCard name={name} input={input} status="Completed" isError={false}>
      {null}
    </ToolCard>
  );
  const within = (name: string, input: unknown) =>
    renderToStaticMarkup(
      <WorkspaceProvider value={{ folder: '/work' } as Workspace}>
        {card(name, input)}
      </WorkspaceProvider>,
    );
  const written = within('file_write', { path: '.local/a.py', content: 'a' });
  expect(written).toContain(
    '<button type="button" class="tool-argument" title="/work/.local/a.py"><code>.local/a.py</code></button>',
  );
  expect(written).toContain('Open in Files');
  expect(within('file_read', { path: '/etc/hosts' })).toContain('title="/etc/hosts"');
  // What names no file, and a card shown where there is no workbench, keep the argument as words.
  expect(within('shell_execute', { command: 'pwd' })).toContain(
    '<span class="tool-argument" title="pwd">',
  );
  const alone = renderToStaticMarkup(card('file_write', { path: '/a.py', content: 'a' }));
  expect(alone).toContain('<span class="tool-argument" title="/a.py">');
  expect(alone).not.toContain('<button');
});
