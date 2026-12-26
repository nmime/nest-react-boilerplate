import { Check } from 'lucide-react';
import { Checkbox as RadixCheckbox, Switch as RadixSwitch } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from './cn';
import { useFieldControl } from './field';

export interface CheckboxProps extends Omit<
  ComponentProps<typeof RadixCheckbox.Root>,
  'checked' | 'defaultChecked' | 'onCheckedChange' | 'children' | 'asChild'
> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

// The `after` box widens the touch target of the small controls to about 40 px.
const target = "relative after:absolute after:-inset-2.5 after:content-['']";

export function Checkbox({ className, onCheckedChange, ...props }: CheckboxProps) {
  return (
    <RadixCheckbox.Root
      {...useFieldControl(props)}
      onCheckedChange={(checked) => onCheckedChange?.(checked === true)}
      className={cn(
        target,
        'grid size-5 shrink-0 place-items-center rounded-sm border border-input bg-card text-primary-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive data-[state=checked]:border-primary data-[state=checked]:bg-primary sm:mt-0.5 sm:size-4',
        className,
      )}
    >
      <RadixCheckbox.Indicator>
        <Check aria-hidden strokeWidth={3} className="size-3.5 sm:size-3" />
      </RadixCheckbox.Indicator>
    </RadixCheckbox.Root>
  );
}

/** For a setting that applies at once. Inside a form that is submitted later, use a Checkbox. */
export function Switch({ className, ...props }: Omit<ComponentProps<typeof RadixSwitch.Root>, 'children' | 'asChild'>) {
  return (
    <RadixSwitch.Root
      {...useFieldControl(props)}
      className={cn(
        target,
        'inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-input bg-muted p-0.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary data-[state=checked]:bg-primary',
        className,
      )}
    >
      <RadixSwitch.Thumb className="block size-3.5 rounded-full bg-input transition-transform data-[state=checked]:transform-[translateX(1rem)] data-[state=checked]:bg-primary-foreground" />
    </RadixSwitch.Root>
  );
}
