import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { Toaster as Sonner } from 'sonner';

export { toast } from 'sonner';

export interface ToasterProps {
  /** Name of the region, for screen readers. */
  label: string;
  closeLabel: string;
}

const actionClass = 'min-h-8 shrink-0 rounded-sm px-2 font-medium text-primary hover:bg-accent';

/** Mount once, outside of the router, so that a message survives navigation. */
export function Toaster({ label, closeLabel }: ToasterProps) {
  return (
    <Sonner
      customAriaLabel={label}
      position="bottom-right"
      duration={6000}
      closeButton
      gap={8}
      offset={{ right: 24, bottom: 24 }}
      // Above the bottom bar of the AppShell.
      mobileOffset={{ left: 16, right: 16, bottom: 'calc(var(--safe-bottom) + 4.5rem)' }}
      icons={{
        success: <CircleCheck className="size-4 text-success" />,
        error: <CircleAlert className="size-4 text-destructive" />,
        warning: <TriangleAlert className="size-4 text-warning" />,
        info: <Info className="size-4 text-primary" />,
        close: <X className="size-4" />,
      }}
      toastOptions={{
        unstyled: true,
        // An open dialog switches pointer events off for the rest of the page; toasts stay usable.
        style: { pointerEvents: 'auto' },
        closeButtonAriaLabel: closeLabel,
        classNames: {
          toast:
            'flex w-(--width) items-start gap-2.5 rounded-lg border border-border bg-popover py-3 pr-11 pl-3.5 text-sm text-foreground shadow-overlay',
          icon: 'mt-0.5 shrink-0',
          content: 'min-w-0 flex-1',
          title: 'font-medium',
          description: 'text-muted-foreground',
          actionButton: actionClass,
          cancelButton: actionClass,
          closeButton:
            'absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground',
        },
      }}
    />
  );
}
