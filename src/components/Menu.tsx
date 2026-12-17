import { Fragment, useRef, type ReactElement } from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { BETWEEN_SM_PX } from './Panel';
import { cn } from '../utils/cn';

// The menu brick (#351): a button that opens a short list of actions — the selection bar's
// Actions menu. Its behaviour comes from Radix DropdownMenu (ADR 0001, decision 6: arrows,
// Enter, Escape, focus back on the button, an outside press closes), the only place it is
// imported (guard dropdownMenuDrift). A menu of actions, an ARIA menu: not a Panel (a
// disclosure with a form inside) nor a Select (a value to choose).
//   trigger  the button (the caller's: its look, its name)
//   groups   the items, by group; a separator between two groups, an empty group is skipped
//   tone     danger: a destructive item, in red
// An item that opens something (a panel, a dialog) takes the focus there: the menu doesn't put
// it back on its button as it closes.
export interface MenuItem {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  tone?: 'danger';
}

// A panel's surface (Panel.tsx); its items pills like PANEL_ITEM.
const CONTENT = 'z-50 min-w-48 shadow-overlay rounded-lg border border-border bg-surface-overlay p-inside-xs outline-hidden';
const ITEM = 'block w-full text-left rounded-full px-inside-lg py-inside-sm text-sm outline-hidden cursor-pointer data-highlighted:bg-surface-hover data-disabled:opacity-50 data-disabled:cursor-not-allowed';

export function Menu({ trigger, groups, side = 'bottom', align = 'end' }: {
  trigger: ReactElement;
  groups: MenuItem[][];
  side?: 'bottom' | 'top';
  align?: 'start' | 'end';
}) {
  const chosen = useRef(false);
  const shown = groups.filter(group => group.length > 0);
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          side={side}
          align={align}
          sideOffset={BETWEEN_SM_PX}
          collisionPadding={BETWEEN_SM_PX}
          className={CONTENT}
          onCloseAutoFocus={event => { if (chosen.current) event.preventDefault(); chosen.current = false; }}
        >
          {shown.map((group, index) => (
            <Fragment key={group.map(item => item.label).join('\n')}>
              {index > 0 && <DropdownMenu.Separator className="my-between-xs border-t border-border" />}
              {group.map(item => (
                <DropdownMenu.Item
                  key={item.label}
                  className={cn(ITEM, item.tone === 'danger' ? 'text-danger' : 'text-text')}
                  disabled={item.disabled}
                  onSelect={() => { chosen.current = true; item.onSelect(); }}
                >
                  {item.label}
                </DropdownMenu.Item>
              ))}
            </Fragment>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
