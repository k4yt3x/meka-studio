import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CircleArrowUp, RefreshCw, Unplug } from 'lucide-react';
import { useConnection, useRuntime } from '../connections/context';
import { Button } from './ui/button';

/**
 * The bar over the whole page while its connection is lost, or once Meka Studio has another build of
 * the interface than this page, which reloading brings.
 */
export function ConnectionBanner() {
  const state = useConnection();
  const element = useRef<HTMLDivElement>(null);
  // Nothing to reload from until the connection is back.
  const lost = Boolean(state.api && state.connectionIssue);
  const visible = lost || Boolean(state.outdated);
  useLayoutEffect(() => {
    const banner = element.current;
    const style = document.documentElement.style;
    if (!visible || !banner) {
      style.removeProperty('--connection-banner-height');
      return;
    }
    const measure = () =>
      style.setProperty('--connection-banner-height', `${banner.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(banner);
    return () => {
      observer.disconnect();
      style.removeProperty('--connection-banner-height');
    };
  }, [visible]);
  if (!visible) return null;
  // A live region outside the page remains visible and announced while a modal is open.
  return createPortal(
    <div
      ref={element}
      className="connection-banner"
      data-kind={lost ? 'lost' : 'updated'}
      role="alert"
      aria-live="polite"
    >
      {lost ? <Lost /> : <Updated />}
    </div>,
    document.body,
  );
}

function Lost() {
  const state = useConnection();
  const runtime = useRuntime();
  return (
    <>
      <Unplug size={17} aria-hidden="true" />
      <span className="connection-banner-message">
        <span>Connection lost:</span>
        <strong title={state.connection?.name}>{state.connection?.name ?? 'Meka'}</strong>
        <span className="sr-only">Retrying automatically.</span>
      </span>
      <Button
        size="sm"
        variant="ghost"
        aria-label="Retry connection"
        aria-busy={state.connectionIssue === 'checking'}
        disabled={state.connectionIssue === 'checking'}
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => void runtime.retryConnection()}
      >
        <RefreshCw
          size={14}
          aria-hidden="true"
          className={state.connectionIssue === 'checking' ? 'spin' : undefined}
        />
        Retry
      </Button>
    </>
  );
}

function Updated() {
  return (
    <>
      <CircleArrowUp size={17} aria-hidden="true" />
      <span className="connection-banner-message">Meka Studio was updated</span>
      <Button
        size="sm"
        variant="ghost"
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => location.reload()}
      >
        <RefreshCw size={14} aria-hidden="true" />
        Reload
      </Button>
    </>
  );
}
