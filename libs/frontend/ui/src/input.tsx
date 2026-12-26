import type { ComponentProps } from 'react';
import { cn } from './cn';
import { useFieldControl } from './field';

/** Shared look of text controls. Below 16 px iOS zooms the page on focus, hence the larger text on narrow screens. */
export const controlClass =
  'w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-foreground transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60 aria-invalid:border-destructive sm:text-sm';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input {...useFieldControl(props)} className={cn(controlClass, 'h-11 read-only:bg-muted sm:h-9', className)} />
  );
}

export function Textarea({ className, rows = 4, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      {...useFieldControl(props)}
      rows={rows}
      className={cn(controlClass, 'block py-2 read-only:bg-muted', className)}
    />
  );
}
