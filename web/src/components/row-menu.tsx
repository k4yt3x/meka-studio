import { Fragment, useRef, type ReactNode } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Ellipsis } from 'lucide-react';
import { Button } from './ui/button';
import { useOverlayPadding } from './visual-viewport';

export interface MenuItem {
  label: string;
  icon: ReactNode;
  onSelect: (trigger: HTMLElement) => void;
  disabled?: boolean;
  title?: string | undefined;
  danger?: boolean;
  /** Whether it acts in place, opening no dialog, so the menu's button takes the focus back. */
  inPlace?: boolean;
}

/** A row's other actions, behind one button so a row stays a line. */
export function RowMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const collisionPadding = useOverlayPadding();
  const trigger = useRef<HTMLButtonElement>(null);
  // The dialog an item opens keeps the focus the menu would hand back to its button.
  const chosen = useRef(false);
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button ref={trigger} variant="ghost" size="icon" aria-label={label} title="More">
          <Ellipsis size={16} />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="menu-panel"
          align="end"
          sideOffset={4}
          collisionPadding={collisionPadding}
          onCloseAutoFocus={(event) => {
            if (chosen.current) event.preventDefault();
            chosen.current = false;
          }}
        >
          {items.map((item, index) => (
            <Fragment key={item.label}>
              {item.danger && index > 0 && <DropdownMenu.Separator className="menu-separator" />}
              <DropdownMenu.Item
                className={`menu-item ${item.danger ? 'menu-item-danger' : ''}`}
                disabled={item.disabled ?? false}
                title={item.title}
                onSelect={() => {
                  chosen.current = !item.inPlace;
                  if (trigger.current) item.onSelect(trigger.current);
                }}
              >
                {item.icon}
                {item.label}
              </DropdownMenu.Item>
            </Fragment>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
