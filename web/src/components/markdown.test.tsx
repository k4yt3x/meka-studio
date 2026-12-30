import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Markdown, MarkdownLine } from './markdown';
import { WorkspaceProvider, type Workspace } from './workspace';

const render = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

it('renders labeled, read-only task markers through the shared checkbox primitive', () => {
  const html = render('- [x] **Finished** item\n- [ ] Pending item\n  - [x] Nested item');
  const inputs = html.match(/<input\b[^>]*>/g) ?? [];
  expect(inputs).toHaveLength(3);
  expect(inputs[0]).toContain('aria-label="Finished item"');
  expect(inputs[1]).toContain('aria-label="Pending item"');
  expect(inputs[2]).toContain('aria-label="Nested item"');
  for (const input of inputs) {
    expect(input).toContain('class="checkbox-input"');
    expect(input).toContain('disabled=""');
  }
  expect(inputs[0]).toContain('checked=""');
  expect(inputs[1]).not.toContain('checked=""');
  expect(inputs[2]).toContain('checked=""');
  expect(render('```html\n<input type="checkbox">\n```')).not.toContain('class="checkbox-input"');
});

it('renders bold Chinese list labels ending in punctuation without requiring extra spaces', () => {
  const labels = [
    '最低保障：加拿大更厚。',
    '和工资的关系：美国更强。',
    '家庭结构：美国的配偶福利对只有一人工作的家庭更有利。',
    '医疗开支：',
  ];
  const html = render(
    labels.map((label, index) => `${index + 1}. **${label}**继续说明。`).join('\n'),
  );
  expect(html).toContain('<ol>');
  for (const label of labels)
    expect(html).toContain(`<li><strong>${label}</strong>继续说明。</li>`);
  expect(html).not.toContain('**');
});

it.each([
  ['中文**（重点）**继续', '中文<strong>（重点）</strong>继续'],
  ['これは**「重要」**です。', 'これは<strong>「重要」</strong>です。'],
  ['이것은 **중요(확인)**입니다.', '이것은 <strong>중요(확인)</strong>입니다.'],
  ['𠮷**「字」**𠮷', '𠮷<strong>「字」</strong>𠮷'],
  ['中文*（斜体）*继续', '中文<em>（斜体）</em>继续'],
])('recognizes emphasis beside CJK punctuation: %s', (source, expected) => {
  expect(render(source)).toContain(`<p>${expected}</p>`);
});

it('keeps nested emphasis, inline code, and links inside the intended bold span', () => {
  const html = render('**先看*（重点）*，用 `x ** y`，再读[说明](https://example.invalid)。**继续');
  expect(html).toContain('<strong>先看<em>（重点）</em>，用 <code>x ** y</code>，再读<a');
  expect(html).toContain('href="https://example.invalid/"');
  expect(html).toContain('说明</span></a>。</strong>继续');
});

it.each([
  ['`**医疗开支：**加拿大`', '<code>**医疗开支：**加拿大</code>'],
  ['```text\n**医疗开支：**加拿大\n```', '**医疗开支：**加拿大</code>'],
  ['    **医疗开支：**加拿大', '**医疗开支：**加拿大</code>'],
  [String.raw`\*\*医疗开支：\*\*加拿大`, '<p>**医疗开支：**加拿大</p>'],
  ['**医疗开支：', '<p>**医疗开支：</p>'],
])('keeps literal and unfinished Markdown intact: %s', (source, expected) => {
  const html = render(source);
  expect(html).toContain(expected);
  expect(html).not.toContain('<strong>');
});

it('keeps completed bold text bold as adjacent Chinese text streams in', () => {
  const bold = '**医疗开支：**';
  const following = '加拿大退休人员';
  for (let length = 0; length <= following.length; length++) {
    expect(render(bold + following.slice(0, length))).toContain(
      `<p><strong>医疗开支：</strong>${following.slice(0, length)}</p>`,
    );
  }
});

it('retains ordinary CommonMark emphasis and literal delimiters outside CJK text', () => {
  const html = render(
    '**bold** and *italic* and ***both***; foo_bar_baz; **bold.**word; **US$202.90**/月',
  );
  expect(html).toContain(
    '<strong>bold</strong> and <em>italic</em> and <em><strong>both</strong></em>',
  );
  expect(html).toContain('foo_bar_baz; **bold.**word; <strong>US$202.90</strong>/月');
});

it('composes with tables, math, admonitions, and the existing HTML and URL restrictions', () => {
  const html = render(
    [
      '| 项目 | 说明 |',
      '| --- | --- |',
      '| 标签 | **医疗开支：**加拿大 |',
      '',
      '> [!NOTE]',
      '> **注意：**保留 $x^2$。',
      '',
      '**注意：**<script>alert(1)</script>[链接](javascript:alert%281%29)',
    ].join('\n'),
  );
  expect(html).toContain('<strong>医疗开支：</strong>加拿大</td>');
  expect(html).toContain('markdown-alert-note');
  expect(html).toContain('class="katex"');
  expect(html).toContain('<strong>注意：</strong>');
  expect(html).not.toMatch(/<script|javascript:/);
});

it('draws no HTML: a tag goes and its words stay, and a block goes with all it holds', () => {
  const html = render(
    [
      'Water is H<sub>2</sub>O, <b>bold</b> <img src="https://example.invalid/x.png" onerror="alert(1)"> end.',
      '',
      '<details>',
      '<summary>More</summary>',
      'Hidden words.',
      '</details>',
      '',
      '<iframe src="https://example.invalid/"></iframe>',
      '',
      'After.',
    ].join('\n'),
  );
  expect(html).toContain('Water is H2O, bold  end.');
  expect(html).toContain('<p>After.</p>');
  expect(html).not.toMatch(/<sub|<b>|<img|onerror|<details|<summary|<iframe|Hidden words|More/);
});

it('opens links to files in the session, found from its folder, and leaves addresses alone', () => {
  const workspace = { folder: '/w' } as Workspace;
  const text = [
    '[`TouchMarkerFile()`](Application/Loader.c#L549) [b](b.c:3) [docs](docs/)',
    '[site](https://example.invalid/a.c) [top](#notes) [bad](javascript:alert%281%29)',
  ].join(' ');
  const html = renderToStaticMarkup(
    <WorkspaceProvider value={workspace}>
      <Markdown text={text} base="/w" />
    </WorkspaceProvider>,
  );
  const loader = /<a [^>]*title="\/w\/Application\/Loader.c:549"[^>]*>/.exec(html)?.[0];
  expect(loader).toContain('role="link"');
  expect(loader).not.toContain('href');
  expect(html).toContain('title="/w/b.c:3"');
  expect(html).toContain('title="/w/docs"');
  expect(html).toContain('class="external-link" href="https://example.invalid/a.c"');
  expect(html).toContain('href="#notes"');
  expect(html).not.toContain('javascript:');
});

it('marks a link to another site, and tells where it leads whatever was written of it', () => {
  const html = render(
    [
      '[github.com/login](https://example.invalid/login "https://github.com/login")',
      '[lookalike](https://аpple.com/) [mail](mailto:someone@example.invalid)',
      '<https://example.invalid/bare> ![far](https://example.invalid/a.png "a title")',
    ].join(' '),
  );
  // The title written for a link is not its tooltip: it may name another place.
  expect(html).not.toMatch(/title="https:\/\/github\.com|title="a title"/);
  for (const address of [
    'https://example.invalid/login',
    'https://xn--pple-43d.com/',
    'mailto:someone@example.invalid',
    'https://example.invalid/bare',
    'https://example.invalid/a.png',
  ])
    expect(html).toContain(
      `<a class="external-link" href="${address}" title="${address}" target="_blank" rel="noreferrer noopener"><span>`,
    );
  expect(html.match(/class="external-link"/g)).toHaveLength(5);
});

it('makes words of a link that leads to no file and to no other site', () => {
  const html = render(
    [
      '[chat](irc://irc.example.invalid/room) [talk](xmpp:someone@example.invalid)',
      '[old](ftp://example.invalid/a) [call](tel:5550100) [data](data:text/html,hi)',
      '[script](javascript:alert%281%29) [other](vbscript:x) [near](//example.invalid/a)',
    ].join(' '),
  );
  expect(html).toBe('<div class="markdown"><p>chat talk old call data script other near</p></div>');
});

it('makes no link of a relative address where there is no session to find a file in', () => {
  // It would lead to an address of Meka Studio's own, which nothing written here means.
  const html = render(
    [
      '[a file](Application/Loader.c#L549) [its own](/api/files/zip?path=/home)',
      '![a picture](/api/files/raw?path=/home/a.png) ![shot](shot.png)',
      '[site](https://example.invalid/a.c) [top](#notes) ![far](https://example.invalid/a.png)',
    ].join(' '),
  );
  expect(html).toContain('a file its own a picture shot ');
  expect(html).not.toMatch(/Loader\.c#|href="\/api|href="shot|<img/);
  expect(html).toContain('class="external-link" href="https://example.invalid/a.c"');
  expect(html).toContain('href="#notes"');
  expect(html).toContain('class="external-link" href="https://example.invalid/a.png"');
});

it('draws a line of someone else’s with its emphasis, code and links, and nothing else of it', () => {
  const line = (text: string) => renderToStaticMarkup(<MarkdownLine text={text} />);
  // An address written bare is a link, without the full stop after it.
  expect(line('Apply here: https://example.com/program. Thanks.')).toBe(
    'Apply here: <a class="external-link" href="https://example.com/program" title="https://example.com/program" target="_blank" rel="noreferrer noopener"><span>https://example.com/program</span></a>. Thanks.',
  );
  expect(line('A **bold** `word` and [a link](https://example.com/a).')).toBe(
    'A <strong>bold</strong> <code>word</code> and <a class="external-link" href="https://example.com/a" title="https://example.com/a" target="_blank" rel="noreferrer noopener"><span>a link</span></a>.',
  );
  // Blocks are their words, so the line stays one; HTML and pictures are left out.
  const blocks = line(
    '# Heading\n\n- item\n\n> quoted\n\n<img src="x" onerror="alert(1)"> ![shot](https://example.com/a.png)',
  );
  expect(blocks.replace(/\s+/g, ' ').trim()).toBe('Heading item quoted');
  // No address of it is a file's or Meka Studio's own, and none runs anything.
  const addresses = line(
    '[a](notes.md) [b](/api/files/zip?path=/) [c](javascript:alert(1)) [d](#x)',
  );
  expect(addresses).not.toMatch(/notes\.md|\/api\/|javascript:/);
  expect(addresses).toContain('a b c ');
});
