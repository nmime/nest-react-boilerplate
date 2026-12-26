import { Check, ChevronDown } from 'lucide-react';
import { Select as RadixSelect } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from './cn';
import { useFieldControl } from './field';
import { controlClass } from './input';
import { menuItemClass, menuSurfaceClass } from './menu';

export interface SelectOption<T extends string> {
  /** Must not be empty: give "all" or "none" a value of its own. */
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

export interface SelectProps<T extends string> extends Omit<
  ComponentProps<typeof RadixSelect.Trigger>,
  'value' | 'defaultValue' | 'children' | 'asChild' | 'type'
> {
  options: readonly SelectOption<T>[];
  value: T | undefined;
  onValueChange: (value: T) => void;
  placeholder?: ReactNode;
}

/** A closed list of choices. With react-hook-form it needs a Controller, because there is no native input. */
export function Select<T extends string>({
  options,
  value,
  onValueChange,
  placeholder,
  disabled = false,
  name,
  className,
  ...props
}: SelectProps<T>) {
  const select = (next: string) => {
    const option = options.find((candidate) => candidate.value === next);
    if (option) onValueChange(option.value);
  };
  return (
    <RadixSelect.Root value={value ?? ''} onValueChange={select} disabled={disabled} {...(name && { name })}>
      <RadixSelect.Trigger
        {...useFieldControl(props)}
        className={cn(
          controlClass,
          'flex h-11 items-center justify-between gap-2 text-left data-placeholder:text-muted-foreground sm:h-9',
          className,
        )}
      >
        <span className="truncate">
          <RadixSelect.Value placeholder={placeholder} />
        </span>
        <RadixSelect.Icon asChild>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </RadixSelect.Icon>
      </RadixSelect.Trigger>
      <RadixSelect.Portal>
        <RadixSelect.Content
          position="popper"
          sideOffset={4}
          collisionPadding={8}
          className={cn(
            menuSurfaceClass,
            'max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width)',
          )}
        >
          <RadixSelect.Viewport>
            {options.map((option) => (
              <RadixSelect.Item
                key={option.value}
                value={option.value}
                disabled={option.disabled}
                className={cn(menuItemClass, 'pr-8')}
              >
                <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                <RadixSelect.ItemIndicator className="absolute right-2">
                  <Check aria-hidden className="size-4 text-primary" />
                </RadixSelect.ItemIndicator>
              </RadixSelect.Item>
            ))}
          </RadixSelect.Viewport>
        </RadixSelect.Content>
      </RadixSelect.Portal>
    </RadixSelect.Root>
  );
}
