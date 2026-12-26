import { X } from 'lucide-react';
import { Dialog as Radix } from 'radix-ui';
import { useRef, type ReactNode, type SubmitEvent } from 'react';
import { Button } from './button';
import { cn } from './cn';

/** The element that gets the focus back. A menu item is gone by then; its menu knows the button that opened it. */
function openerOf(active: Element | null): HTMLElement | null {
  const menuTrigger = active?.closest('[role="menu"]')?.getAttribute('aria-labelledby');
  const opener = menuTrigger ? document.getElementById(menuTrigger) : active;
  return opener instanceof HTMLElement ? opener : null;
}

interface ModalProps {
  open: boolean;
  /** Called with `false` when the user asks to close; the dialog itself never changes the state. */
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** While true, nothing the user does closes the dialog. */
  pending?: boolean;
  children?: ReactNode;
}

interface FrameProps extends ModalProps {
  role?: 'dialog' | 'alertdialog';
  closeLabel?: string;
  placement: string;
  panel: string;
}

function Modal(props: FrameProps) {
  const { open, onOpenChange, title, description, pending = false, children } = props;
  const { role = 'dialog', closeLabel, placement, panel } = props;
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Radix.Root open={open} onOpenChange={(next) => (next || !pending) && onOpenChange(next)}>
      <Radix.Portal>
        <Radix.Overlay
          className={cn(
            'fixed inset-0 z-50 flex bg-overlay data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in',
            placement,
          )}
        >
          <Radix.Content
            role={role}
            {...(!description && { 'aria-describedby': undefined })}
            onOpenAutoFocus={() => {
              opener.current = openerOf(document.activeElement);
            }}
            onCloseAutoFocus={(event) => {
              // Radix only knows its own trigger; these dialogs are opened by state.
              event.preventDefault();
              // The action may have removed the row it was opened from; then the page itself is the next best place.
              if (opener.current?.isConnected) opener.current.focus();
              else document.querySelector('main')?.focus({ preventScroll: true });
            }}
            onInteractOutside={(event) => {
              const onToast = event.target instanceof Element && event.target.closest('[data-sonner-toaster]');
              if (role === 'alertdialog' || onToast) event.preventDefault();
            }}
            className={cn(
              'flex w-full flex-col bg-popover text-foreground shadow-overlay outline-none data-[state=closed]:animate-fade-out',
              panel,
            )}
          >
            <div className="flex items-start gap-3 px-5 pt-4 pb-3">
              <div className="grid min-w-0 flex-1 gap-1">
                <Radix.Title className="text-base font-semibold">{title}</Radix.Title>
                {description && <Radix.Description className="text-muted-foreground">{description}</Radix.Description>}
              </div>
              {closeLabel && (
                <Radix.Close asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={closeLabel}
                    aria-disabled={pending}
                    className="-mt-1.5 -mr-2.5"
                  >
                    <X aria-hidden />
                  </Button>
                </Radix.Close>
              )}
            </div>
            {children}
          </Radix.Content>
        </Radix.Overlay>
      </Radix.Portal>
    </Radix.Root>
  );
}

const centered = 'items-center justify-center px-4 pt-[max(1rem,var(--safe-top))] pb-[max(1rem,var(--safe-bottom))]';
const card = 'max-h-full rounded-lg border border-border data-[state=open]:animate-pop-in';
const bodyClass = 'min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-5';
const footerClass = 'flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3';

export interface DialogProps extends ModalProps {
  closeLabel: string;
  /** Actions below the scrolling content. A submit button here reaches its form through the `form` attribute. */
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-3xl' };

export function Dialog({ footer, size = 'md', children, ...props }: DialogProps) {
  return (
    <Modal {...props} placement={centered} panel={cn(card, widths[size])}>
      <div className={bodyClass}>{children}</div>
      {footer && <div className={footerClass}>{footer}</div>}
    </Modal>
  );
}

export interface SheetProps extends ModalProps {
  closeLabel: string;
  footer?: ReactNode;
  side?: 'left' | 'right' | 'bottom';
}

const sides = {
  left: {
    placement: 'justify-start',
    panel: 'max-w-80 pt-(--safe-top) pb-(--safe-bottom) pl-(--safe-left) data-[state=open]:animate-slide-left',
  },
  right: {
    placement: 'justify-end',
    panel: 'max-w-md pt-(--safe-top) pr-(--safe-right) pb-(--safe-bottom) data-[state=open]:animate-slide-right',
  },
  bottom: {
    placement: 'items-end justify-center pt-[max(3rem,var(--safe-top))]',
    panel: 'max-h-full max-w-2xl rounded-t-lg pb-(--safe-bottom) data-[state=open]:animate-slide-up',
  },
};

/** A panel attached to an edge: details next to a list, filters or navigation on a phone. */
export function Sheet({ footer, side = 'right', children, ...props }: SheetProps) {
  return (
    <Modal {...props} {...sides[side]}>
      <div className={bodyClass}>{children}</div>
      {footer && <div className={footerClass}>{footer}</div>}
    </Modal>
  );
}

export interface ConfirmDialogProps extends ModalProps {
  description: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel: ReactNode;
  /** Runs the action. The dialog stays open: call `onOpenChange(false)` once the action has succeeded. */
  onConfirm: () => void;
  /** True while a required input in `children` is missing: confirming does nothing. */
  invalid?: boolean;
  destructive?: boolean;
  /** Why the action failed, shown above the buttons. */
  error?: ReactNode;
}

/** Asks before an action that is hard to undo. `children` may hold an input, for example the reason. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { confirmLabel, cancelLabel, onConfirm, invalid = false, destructive = false, error, children } = props;
  const { open, onOpenChange, title, description, pending = false } = props;
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    // React bubbles events out of portals: a form around the dialog must not see this one.
    event.stopPropagation();
    if (!pending && !invalid) onConfirm();
  };
  return (
    <Modal
      {...{ open, onOpenChange, title, description, pending }}
      role="alertdialog"
      placement={centered}
      panel={cn(card, widths.sm)}
    >
      <form noValidate onSubmit={submit} className="flex min-h-0 flex-col">
        {(children || error) && (
          <div className={cn(bodyClass, 'grid gap-3')}>
            {children}
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
          </div>
        )}
        <div className={footerClass}>
          <Button variant="secondary" aria-disabled={pending} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            type="submit"
            variant={destructive ? 'destructive' : 'primary'}
            pending={pending}
            aria-disabled={invalid}
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
