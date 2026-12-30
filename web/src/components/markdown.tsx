import {
  useMemo,
  useState,
  isValidElement,
  memo,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkCjkFriendly from 'remark-cjk-friendly/parseOnly';
import remarkGfm from 'remark-gfm';
import rehypeKatex from 'rehype-katex';
import { CircleAlert, Info, Lightbulb, OctagonAlert } from 'lucide-react';
import { basename, fileLink, type FileLink } from '../files/paths';
import { CopyButton, WrapButton } from './common';
import { Diagram } from './diagram';
import { externalLink, pageOrigin } from './external-links';
import { FileEmbed } from './file-embed';
import { MarkdownTable } from './markdown-table';
import { Checkbox } from './ui/checkbox';
import { scrollRegion } from './scrolling';
import { useHighlight } from './use-highlight';
import {
  katexOptions,
  protectTableMath,
  remarkDisplayMath,
  remarkMath,
  rehypeMathAccessibility,
  rehypeMathSource,
} from './markdown-math';
import { remarkAdmonitions, rehypeTaskLabels } from './markdown-plugins';
import { useWorkspace } from './workspace';
import 'katex/dist/katex.min.css';

export function MarkdownPreview({ text }: { text: string }) {
  // A collapsed row needs only a bounded opening excerpt, without links, images, or heavy renderers.
  const source = text.trim();
  const preview = source.slice(0, 1024).replace(/\s+/g, ' ');
  return (
    <ReactMarkdown
      remarkPlugins={[remarkCjkFriendly]}
      allowedElements={['strong', 'em', 'del', 'code']}
      unwrapDisallowed
      skipHtml
    >
      {preview + (source.length > 1024 ? '…' : '')}
    </ReactMarkdown>
  );
}

export function CodeBlock({ text, language }: { text: string; language: string | undefined }) {
  const tokens = useHighlight(text, language);
  const [wrap, setWrap] = useState(false);
  return (
    <div className="code-block" data-wrap={wrap || undefined}>
      <div className="code-toolbar">
        <span>{language ?? 'text'}</span>
        <div className="code-actions">
          <WrapButton wrap={wrap} onWrapChange={setWrap} />
          <CopyButton text={text} />
        </div>
      </div>
      <pre>
        <code
          tabIndex={0}
          role="group"
          aria-label={language ? `${language} code` : 'Code'}
          onKeyDown={scrollRegion}
        >
          {tokens
            ? tokens.map((line, index) => (
                <span className="code-line" key={index}>
                  {line.map((token, i) => (
                    <span key={i} style={token.htmlStyle}>
                      {token.content}
                    </span>
                  ))}
                  {index < tokens.length - 1 ? '\n' : ''}
                </span>
              ))
            : text}
        </code>
      </pre>
    </div>
  );
}
function FencedBlock({ children }: ComponentProps<'pre'>) {
  if (!isValidElement(children)) return <pre>{children}</pre>;
  const code = children as ReactElement<ComponentProps<'code'>>;
  const text = String(code.props.children ?? '').replace(/\n$/, '');
  const language = /language-([^\s]+)/.exec(code.props.className ?? '')?.[1];
  return language?.toLowerCase() === 'mermaid' ? (
    <Diagram source={text} />
  ) : (
    <CodeBlock text={text} language={language} />
  );
}
/** A link to a file, which opens it in the workbench, or to a folder, which opens it in Files. */
function FileAnchor({
  link,
  id,
  children,
}: {
  link: FileLink;
  id: string | undefined;
  children: ReactNode;
}) {
  const workspace = useWorkspace();
  const open = () =>
    link.folder
      ? workspace?.openFiles(link.path)
      : workspace?.openFile(link.path, { lines: link.lines });
  const { lines } = link;
  return (
    <a
      role="link"
      tabIndex={0}
      className="file-link"
      id={id}
      title={lines ? `${link.path}:${lines.line}${lines.end ? `-${lines.end}` : ''}` : link.path}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter') open();
      }}
    >
      {children}
    </a>
  );
}
/**
 * A link to another site, marked as one, which {@link externalLink} tells of. Its tooltip is its
 * address, whatever title was written for it: a title may name another place than the link leads
 * to, and the desktop app shows the address nowhere else.
 */
function ExternalAnchor({
  address,
  id,
  children,
}: {
  address: string;
  id?: string | undefined;
  children: ReactNode;
}) {
  return (
    <a
      className="external-link"
      href={address}
      title={address}
      id={id}
      target="_blank"
      rel="noreferrer noopener"
    >
      {/* The line under a link is under its words, and not under the mark after them. */}
      <span>{children}</span>
    </a>
  );
}
/**
 * The address a link or a picture keeps. A file's stays as written, to open in the session, and
 * one within the text as written; any other must lead to another site, and is kept as the
 * browser reads it. The rest is dropped: a script's, another program's, and an address of Meka
 * Studio's own, as a relative one that is no file's is, which nothing written here means.
 */
function address(url: string, key: string, folder: string | undefined) {
  if ((key === 'href' || key === 'src') && folder !== undefined && fileLink(url, folder))
    return url;
  return url.startsWith('#') ? url : (externalLink(url, pageOrigin())?.address ?? '');
}
/**
 * What draws a link of the Markdown shown in `folder`: a file's opens in the session, one within
 * the text leads there, and any other, of those {@link address} keeps, to another site.
 */
function anchor(folder: string | undefined): NonNullable<Components['a']> {
  return ({ children, href, title, id, node }) => {
    const link = href && folder !== undefined ? fileLink(href, folder) : undefined;
    if (link)
      return (
        <FileAnchor link={link} id={id}>
          {children}
        </FileAnchor>
      );
    // A link with no address leads nowhere, and shows as its words.
    if (!href) return <>{children}</>;
    if (!href.startsWith('#'))
      return (
        <ExternalAnchor address={href} id={id}>
          {children}
        </ExternalAnchor>
      );
    return (
      <a
        href={href}
        title={title}
        id={id}
        aria-label={node?.properties.dataFootnoteBackref ? 'Back to reference' : undefined}
        onClick={(event) => {
          event.preventDefault();
          const target = event.currentTarget
            .closest('.markdown')
            ?.querySelector<HTMLElement>(`[id="${CSS.escape(href.slice(1))}"]`);
          target?.scrollIntoView({ block: 'nearest' });
          target?.focus({ preventScroll: true });
        }}
      >
        {children}
      </a>
    );
  };
}
const alertTitles: Record<string, string> = {
  note: 'Note',
  tip: 'Tip',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
};
/**
 * What draws each element of the Markdown shown in `folder`, a session's, if any. The same for as
 * long as the folder is: an element drawn by another function is another element, which would
 * lose what it holds, a picture read or a player playing, each time the text grows.
 */
function elements(folder: string | undefined): Components {
  return {
    pre: FencedBlock,
    table: MarkdownTable,
    input: ({ type, checked, 'aria-label': label }) =>
      type === 'checkbox' ? (
        <Checkbox checked={Boolean(checked)} disabled aria-label={label} />
      ) : null,
    blockquote: ({ children, node }) => {
      const kind = String(node?.properties['data-alert'] ?? node?.properties.dataAlert ?? '');
      if (!Object.hasOwn(alertTitles, kind)) return <blockquote>{children}</blockquote>;
      const Icon =
        kind === 'tip'
          ? Lightbulb
          : kind === 'caution'
            ? OctagonAlert
            : kind === 'warning'
              ? CircleAlert
              : Info;
      return (
        <aside
          className={`markdown-alert markdown-alert-${kind}`}
          role="note"
          aria-label={alertTitles[kind]}
        >
          <div className="alert-heading">
            <Icon size={16} />
            {alertTitles[kind]}
          </div>
          {children}
        </aside>
      );
    },
    a: anchor(folder),
    img: ({ src, alt }) => {
      const link = src && folder !== undefined ? fileLink(src, folder) : undefined;
      if (link) {
        // Its name stands in for a caption it lacks, and is no part of the text's words.
        const anchor = (
          <FileAnchor link={link} id={undefined}>
            {alt || <span className="image-link-note">{basename(link.path)}</span>}
          </FileAnchor>
        );
        return link.folder ? (
          anchor
        ) : (
          <FileEmbed path={link.path} caption={alt ?? ''} link={anchor} />
        );
      }
      if (!src) return <>{alt}</>;
      // A picture elsewhere is never read from there: it is a link to follow.
      return (
        <ExternalAnchor address={src}>
          {alt}
          <span className="image-link-note">{alt ? ' ' : 'External image '}(open image)</span>
        </ExternalAnchor>
      );
    },
  };
}
const lineLink = anchor(undefined);
/**
 * A sentence of someone else's among the page's own words, as what a provider says of a stop: its
 * emphasis, code and links, with an address written bare a link too, and whatever else it holds
 * as its words alone, so it stays within its line. No link in it is a file's.
 */
export function MarkdownLine({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkCjkFriendly]}
      allowedElements={['strong', 'em', 'del', 'code', 'a']}
      unwrapDisallowed
      skipHtml
      urlTransform={(url, key) => address(url, key, undefined)}
      components={{ a: lineLink }}
    >
      {text}
    </ReactMarkdown>
  );
}
export const Markdown = memo(function Markdown({
  text,
  base,
  said,
}: {
  text: string;
  /**
   * The folder a relative link to a file, or a picture, sound or video shown in place, starts
   * from; without it, none is a file's.
   */
  base?: string | undefined;
  /** The history position of the message whose words these are, which finding text goes by. */
  said?: number | undefined;
}) {
  // Links to files open in the session's workbench, which only a session's workspace has.
  const folder = useWorkspace() ? base : undefined;
  const components = useMemo(() => elements(folder), [folder]);
  return (
    <div
      className="markdown"
      data-said={said}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLElement && event.target.classList.contains('katex-display'))
          scrollRegion(event, event.target);
      }}
    >
      <ReactMarkdown
        remarkPlugins={[
          remarkGfm,
          remarkCjkFriendly,
          remarkMath,
          remarkDisplayMath,
          remarkAdmonitions,
        ]}
        rehypePlugins={[
          rehypeTaskLabels,
          rehypeMathSource,
          [rehypeKatex, katexOptions],
          rehypeMathAccessibility,
        ]}
        skipHtml
        urlTransform={(url, key) => address(url, key, folder)}
        components={components}
      >
        {protectTableMath(text)}
      </ReactMarkdown>
    </div>
  );
});
