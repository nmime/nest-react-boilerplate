import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps, MouseEvent } from 'react';
import { cn } from './cn';
import { Spinner } from './feedback';

export const buttonVariants = cva(
  'relative inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-transparent text-center text-sm font-medium transition-colors select-none disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-default aria-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground shadow-key hover:bg-primary-hover',
        secondary: 'border-input bg-card text-foreground hover:bg-muted',
        ghost: 'text-foreground hover:bg-accent',
        destructive: 'bg-destructive text-destructive-foreground shadow-key hover:bg-destructive-hover',
        link: 'text-primary underline underline-offset-4 hover:text-primary-hover',
      },
      // A finger needs a taller target than a mouse, so narrow screens get the larger control.
      size: {
        md: 'min-h-11 px-4 py-1.5 sm:min-h-9 sm:px-3.5',
        sm: 'min-h-9 px-3 py-1 sm:min-h-7 sm:px-2.5 sm:text-xs',
        icon: 'size-11 sm:size-9',
      },
    },
    compoundVariants: [{ variant: 'link', className: 'min-h-0 px-0 py-0 sm:min-h-0 sm:px-0' }],
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  /** Render the single child (a router link, for example) with the look of a button. */
  asChild?: boolean;
  /** Shows a spinner and ignores clicks, but keeps the focus and the accessible name. */
  pending?: boolean;
}

export function Button({
  variant,
  size,
  asChild = false,
  pending = false,
  type = 'button',
  className,
  onClick,
  children,
  'aria-disabled': ariaDisabled,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return (
      <Slot.Root {...props} className={classes} onClick={onClick}>
        {children}
      </Slot.Root>
    );
  }

  // `disabled` would drop the focus to the page, so a pending button is only marked and its click swallowed.
  // Cancelling the click also stops a submit button, including a submit by Enter.
  const inert = pending || ariaDisabled === true || ariaDisabled === 'true';
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (inert) event.preventDefault();
    else onClick?.(event);
  };
  return (
    <button
      {...props}
      type={type}
      className={cn(classes, pending && 'aria-disabled:opacity-100')}
      aria-disabled={inert || undefined}
      aria-busy={pending || undefined}
      onClick={handleClick}
    >
      <span className={cn('inline-flex min-w-0 items-center justify-center gap-2', pending && 'opacity-0')}>
        {children}
      </span>
      {pending && (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
        </span>
      )}
    </button>
  );
}
