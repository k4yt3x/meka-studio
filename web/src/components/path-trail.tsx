import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useEffect, useRef } from 'react';
import { Check, HardDrive } from 'lucide-react';
import { useGateway } from '../connections/context';
import { crumbs, isWindows, separator } from '../files/paths';
import { Button } from './ui/button';
import { useOverlayPadding } from './visual-viewport';

const ROOTS = '/api/files/roots';

/**
 * The folders of the absolute `path`, from its root down, each a button that goes to it. A path too
 * long for the line keeps its deepest folder in sight, and fades where it is cut.
 */
export function PathTrail({
  path,
  onGo,
  onBlankClick,
}: {
  path: string;
  onGo: (path: string) => void;
  /** What a click on the trail beside its folders does. */
  onBlankClick?: () => void;
}) {
  const trail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = trail.current;
    if (!element) return;
    const settle = () => {
      element.scrollLeft = element.scrollWidth;
      clip(element);
    };
    settle();
    const observer = new ResizeObserver(settle);
    observer.observe(element);
    return () => observer.disconnect();
  }, [path]);
  return (
    <div
      ref={trail}
      className="path-trail"
      aria-label="Folder"
      role="navigation"
      onScroll={(event) => clip(event.currentTarget)}
      onClick={(event) => {
        if (event.target === event.currentTarget) onBlankClick?.();
      }}
    >
      {crumbs(path).map((crumb, index, all) => (
        <span key={crumb.path} className="crumb-part">
          {index > 1 && <span className="crumb-separator">{separator(path)}</span>}
          <button
            type="button"
            className="crumb"
            aria-current={index === all.length - 1 ? 'page' : undefined}
            onClick={() => onGo(crumb.path)}
          >
            {crumb.name}
          </button>
        </span>
      ))}
    </div>
  );
}

/** On Windows with more than one drive, a menu of them, to show another's root. */
export function Drives({ path, onGo }: { path: string; onGo: (path: string) => void }) {
  const collisionPadding = useOverlayPadding();
  const drives = useGateway<string[]>(ROOTS, undefined, isWindows(path));
  if (!drives.data || drives.data.length < 2) return null;
  const top = crumbs(path)[0]?.path.toLowerCase();
  const current = drives.data.find((drive) => drive.toLowerCase() === top) ?? '';
  return (
    <DropdownMenu.Root
      modal={false}
      onOpenChange={(open) => {
        if (open) void drives.refetch();
      }}
    >
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label="Drives" title="Drives">
          <HardDrive size={14} />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="menu-panel drives-menu"
          align="start"
          sideOffset={4}
          collisionPadding={collisionPadding}
        >
          <DropdownMenu.RadioGroup value={current} onValueChange={onGo}>
            {drives.data.map((drive) => (
              <DropdownMenu.RadioItem key={drive} className="menu-item" value={drive}>
                {drive}
                <DropdownMenu.ItemIndicator className="menu-item-hint">
                  <Check size={14} />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Marks the path `trail` as cut off at its start, which then fades, when it is. */
function clip(trail: HTMLElement) {
  trail.toggleAttribute('data-clipped', trail.scrollLeft > 0);
}
