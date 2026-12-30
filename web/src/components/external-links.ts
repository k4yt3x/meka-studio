/**
 * A link that leads to another site. What an agent wrote, a file, a PDF or a program in a terminal
 * may hold one, under words that name another place than it leads to, so following one asks
 * first, naming the site: see `ExternalLinks`.
 */
export interface ExternalLink {
  /** The address as the browser reads it, which is what opens. */
  address: string;
  /**
   * The site it leads to, its host with a port that is not the usual one, which a person may
   * choose not to be asked about again. A mail address has none.
   */
  site?: string;
}

/** The page's own origin; none where there is no page, as in a test. */
export const pageOrigin = () => (typeof location === 'undefined' ? undefined : location.origin);

/**
 * Where `address` leads, when that is another site than the page's own `origin`: a web address,
 * or a mail address, the two the desktop app hands to the system. Any other is none: a script's,
 * a file's, another program's, and one of the page's own, which a relative one is.
 */
export function externalLink(
  address: string,
  origin: string | undefined,
): ExternalLink | undefined {
  let url: URL;
  try {
    url = new URL(address, origin);
  } catch {
    return undefined;
  }
  if (url.protocol === 'mailto:') return { address: url.href };
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  if (url.origin === origin) return undefined;
  return { address: url.href, site: url.host };
}

/**
 * Whether following `link` asks first: unless its site is among `trusted`, those the person chose
 * not to be asked about again.
 */
export function asksFirst(link: ExternalLink, trusted: readonly string[]): boolean {
  return link.site === undefined || !trusted.includes(link.site);
}

/**
 * The attribute of a link to another site that Meka Studio wrote the address of, as to its own
 * documentation: it opens at once.
 */
export const OWN_LINK = 'data-own-link';

let follow: ((link: ExternalLink) => void) | undefined;

/** Sets what follows an external link, while the page shows; returns what unsets it. */
export function followExternalLinksWith(follower: (link: ExternalLink) => void) {
  follow = follower;
  return () => {
    if (follow === follower) follow = undefined;
  };
}

/**
 * Follows `address` for a part of the page that draws no link of its own to click, the editor and
 * a terminal. Whether it is an external link's: such a one is then this to open, or to leave
 * closed, and no one else's.
 */
export function followExternalLink(address: string): boolean {
  const link = externalLink(address, pageOrigin());
  if (!link) return false;
  follow?.(link);
  return true;
}
