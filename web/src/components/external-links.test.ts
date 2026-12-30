import { afterEach, expect, it, vi } from 'vitest';
import {
  asksFirst,
  externalLink,
  followExternalLink,
  followExternalLinksWith,
} from './external-links';

const PAGE = 'https://studio.example';

it('tells a web or a mail address to another site, with the site it leads to', () => {
  expect(externalLink('https://example.org/a?b=1#c', PAGE)).toEqual({
    address: 'https://example.org/a?b=1#c',
    site: 'example.org',
  });
  expect(externalLink('http://192.0.2.7:8080/admin', PAGE)?.site).toBe('192.0.2.7:8080');
  // The usual port is no part of the site, so both ways of writing it are one site.
  expect(externalLink('https://example.org:443/', PAGE)?.site).toBe('example.org');
  expect(externalLink('HTTPS://EXAMPLE.org', PAGE)).toEqual({
    address: 'https://example.org/',
    site: 'example.org',
  });
  expect(externalLink('mailto:someone@example.org?subject=hi', PAGE)).toEqual({
    address: 'mailto:someone@example.org?subject=hi',
  });
});

it('names the host a link leads to, whatever is written before or like it', () => {
  // A user name before the host reads as the site to a person, and is none.
  expect(externalLink('https://github.com@example.net/x', PAGE)?.site).toBe('example.net');
  expect(externalLink('https://github.com:pass@example.net/x', PAGE)?.site).toBe('example.net');
  // A lookalike letter shows as what the browser asks for.
  expect(externalLink('https://аpple.com/', PAGE)?.site).toBe('xn--pple-43d.com');
  // With no scheme, the page's own.
  expect(externalLink('//example.org/slashes', PAGE)).toEqual({
    address: 'https://example.org/slashes',
    site: 'example.org',
  });
});

it('makes no external link of a script, a file, another program, or the page’s own', () => {
  for (const address of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,hi',
    'vbscript:x',
    'file:///etc/passwd',
    'blob:https://example.org/1',
    'irc://irc.example.org/room',
    'xmpp:someone@example.org',
    'ftp://example.org/a',
    'tel:5550100',
    'docs/readme.md',
    '/api/files/raw?path=/home',
    '#/sessions/abc',
    '',
    `${PAGE}/#/sessions/abc`,
    'https://studio.example:443/api/status',
  ])
    expect(externalLink(address, PAGE), address).toBeUndefined();
  // Another port, or another scheme, is another site than the page's.
  expect(externalLink('https://studio.example:8443/', PAGE)?.site).toBe('studio.example:8443');
  expect(externalLink('http://studio.example/', PAGE)?.site).toBe('studio.example');
});

it('tells an address with no page to read it from only when it is whole', () => {
  expect(externalLink('https://example.org/a', undefined)?.site).toBe('example.org');
  expect(externalLink('docs/readme.md', undefined)).toBeUndefined();
  expect(externalLink('//example.org/a', undefined)).toBeUndefined();
});

it('asks before a link opens unless its site was chosen not to be asked about', () => {
  const link = { address: 'https://example.org/a', site: 'example.org' };
  expect(asksFirst(link, [])).toBe(true);
  expect(asksFirst(link, ['example.net', 'sub.example.org', 'example.org:8080'])).toBe(true);
  expect(asksFirst(link, ['example.net', 'example.org'])).toBe(false);
  // A mail address has no site to choose.
  expect(asksFirst({ address: 'mailto:someone@example.org' }, ['example.org', ''])).toBe(true);
});

afterEach(() => vi.unstubAllGlobals());

it('hands an external link to what follows it, and takes it whether or not anything does', () => {
  vi.stubGlobal('location', { origin: PAGE });
  // With nothing to ask, the link is taken all the same, so nothing else opens it unasked.
  expect(followExternalLink('https://example.org/a')).toBe(true);
  const followed: unknown[] = [];
  const unset = followExternalLinksWith((link) => followed.push(link));
  expect(followExternalLink('https://example.org/a')).toBe(true);
  expect(followExternalLink('file:///etc/passwd')).toBe(false);
  expect(followExternalLink(`${PAGE}/api/status`)).toBe(false);
  expect(followed).toEqual([{ address: 'https://example.org/a', site: 'example.org' }]);
  unset();
  expect(followExternalLink('https://example.org/b')).toBe(true);
  expect(followed).toHaveLength(1);
});
