import { Check } from 'lucide-react';
import { DropdownMenu as Radix } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from './cn';

/** Popup list and its rows, shared with Select. */
export const menuSurfaceClass =
  'z-50 max-w-[calc(100vw-1rem)] min-w-44 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-foreground shadow-overlay outline-none data-[state=closed]:animate-fade-out data-[state=open]:animate-pop-in';
export const menuItemClass =
  'relative flex min-h-11 cursor-default items-center gap-2 rounded-sm px-2.5 py-1.5 text-sm outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent sm:min-h-8 [&_svg]:size-4 [&_svg]:shrink-0';

export const DropdownMenu = Radix.Root;
export const DropdownMenuTrigger = Radix.Trigger;
export const DropdownMenuRadioGroup = Radix.RadioGroup;

export function DropdownMenuContent({ className, ...props }: ComponentProps<typeof Radix.Content>) {
  return (
    <Radix.Portal>
      <Radix.Content
        align="end"
        sideOffset={4}
        collisionPadding={8}
        {...props}
        className={cn(menuSurfaceClass, 'max-h-(--radix-dropdown-menu-content-available-height)', className)}
      />
    </Radix.Portal>
  );
}

export interface DropdownMenuItemProps extends ComponentProps<typeof Radix.Item> {
  destructive?: boolean;
}

export function DropdownMenuItem({ destructive = false, className, ...props }: DropdownMenuItemProps) {
  return (
    <Radix.Item
      {...props}
      className={cn(menuItemClass, destructive && 'text-destructive data-highlighted:bg-destructive-soft', className)}
    />
  );
}

export function DropdownMenuRadioItem({ className, children, ...props }: ComponentProps<typeof Radix.RadioItem>) {
  return (
    <Radix.RadioItem {...props} className={cn(menuItemClass, 'pr-8', className)}>
      {children}
      <Radix.ItemIndicator className="absolute right-2">
        <Check aria-hidden className="text-primary" />
      </Radix.ItemIndicator>
    </Radix.RadioItem>
  );
}

export function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof Radix.Label>) {
  return <Radix.Label {...props} className={cn('px-2.5 py-1.5 text-xs text-muted-foreground', className)} />;
}

export function DropdownMenuSeparator({ className, ...props }: ComponentProps<typeof Radix.Separator>) {
  return <Radix.Separator {...props} className={cn('-mx-1 my-1 h-px bg-border', className)} />;
}
