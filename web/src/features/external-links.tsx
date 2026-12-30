import { useEffect, useRef, useState } from 'react';
import { ExternalLink as ExternalLinkIcon } from 'lucide-react';
import {
  OWN_LINK,
  asksFirst,
  externalLink,
  followExternalLinksWith,
  pageOrigin,
  type ExternalLink,
} from '../components/external-links';
import { Button } from '../components/ui/button';
import { Checkbox } from '../components/ui/checkbox';
import { Dialog } from '../components/ui/dialog';
import { useRuntime, useSettings } from '../connections/context';

/**
 * Asks before an external link opens, naming the site it leads to, unless the person chose not to
 * be asked about that site again. Every link on the page passes here, whoever drew it, and the
 * editor and the terminals hand theirs over: only a link Meka Studio wrote the address of opens
 * by itself. What the browser itself does with a link, as from the menu a right click shows, does
 * not pass the page, in the desktop app's webview either.
 */
export function ExternalLinks() {
  const { storage } = useRuntime();
  const { trustedSites } = useSettings();
  const trusted = useRef(trustedSites);
  const [link, setLink] = useState<ExternalLink>();
  const [asking, setAsking] = useState(false);
  const [trust, setTrust] = useState(false);
  const confirm = useRef<HTMLButtonElement>(null);
  // What the link was followed from takes the focus back, if it is still there.
  const opener = useRef<HTMLElement>(null);
  useEffect(() => {
    trusted.current = trustedSites;
  }, [trustedSites]);
  useEffect(() => {
    const ask = (asked: ExternalLink, from: HTMLElement | null) => {
      opener.current = from;
      setLink(asked);
      setTrust(false);
      setAsking(true);
    };
    function followed(event: MouseEvent) {
      // The middle button opens a link as the first does; the others do not.
      if (event.button > 1) return;
      const anchor = event.target instanceof Element ? event.target.closest('a') : null;
      const address = anchor?.getAttribute('href') ?? anchor?.getAttribute('xlink:href');
      if (!anchor || !address || anchor.hasAttribute(OWN_LINK)) return;
      const asked = externalLink(address, pageOrigin());
      if (!asked || !asksFirst(asked, trusted.current)) return;
      event.preventDefault();
      ask(asked, anchor);
    }
    // Ahead of whatever else listens, which may open the link itself.
    document.addEventListener('click', followed, true);
    document.addEventListener('auxclick', followed, true);
    const unset = followExternalLinksWith((asked) => {
      const from = document.activeElement;
      if (asksFirst(asked, trusted.current)) ask(asked, from instanceof HTMLElement ? from : null);
      else open(asked);
    });
    return () => {
      document.removeEventListener('click', followed, true);
      document.removeEventListener('auxclick', followed, true);
      unset();
    };
  }, []);
  const site = link?.site;
  return (
    <Dialog
      open={asking}
      onOpenChange={setAsking}
      title="Open external link?"
      onOpenAutoFocus={(event) => {
        // Enter confirms, as in the other confirmations.
        event.preventDefault();
        confirm.current?.focus();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
      }}
    >
      {link && (
        <div className="form-stack">
          <div className="external-link-asked">
            {site !== undefined && <strong>{site}</strong>}
            <code>{link.address}</code>
          </div>
          {site !== undefined && (
            <label className="external-link-trust">
              <Checkbox checked={trust} onChange={(event) => setTrust(event.target.checked)} />
              Don’t ask again for {site}
            </label>
          )}
          <div className="actions">
            <Button variant="secondary" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button
              ref={confirm}
              onClick={() => {
                if (trust && site !== undefined) storage.trustSite(site);
                setAsking(false);
                open(link);
              }}
            >
              <ExternalLinkIcon size={16} />
              Open
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** Opens `link` in a new tab, which is told neither this page nor its address. */
function open({ address }: ExternalLink) {
  window.open(address, '_blank', 'noopener,noreferrer');
}

/** The sites a link to which opens without asking, each to take off the list. */
export function TrustedSites() {
  const { storage } = useRuntime();
  const { trustedSites } = useSettings();
  return (
    <section className="panel">
      <h2 title="Sites that open without asking.">External links</h2>
      <div className="bounded">
        {trustedSites.map((site) => (
          <div className="setting-row" key={site}>
            <strong className="break">{site}</strong>
            <div className="actions">
              <Button
                variant="ghost"
                aria-label={`Remove ${site}`}
                onClick={() => storage.distrustSite(site)}
              >
                Remove
              </Button>
            </div>
          </div>
        ))}
      </div>
      {trustedSites.length === 0 && <p className="muted small">No sites yet.</p>}
    </section>
  );
}
