import { CircleAlert } from 'lucide-react';
import { createContext, useContext, useId, type ReactNode } from 'react';
import { cn } from './cn';

interface FieldContextValue {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

interface ControlProps {
  id?: string | undefined;
  'aria-describedby'?: string | undefined;
  'aria-invalid'?: boolean | 'true' | 'false' | 'grammar' | 'spelling' | undefined;
  'aria-required'?: boolean | 'true' | 'false' | undefined;
}

/** Every control of the kit passes its props through this, which connects it to the Field around it. */
export function useFieldControl<P extends ControlProps>(props: P): P {
  const field = useContext(FieldContext);
  if (!field) return props;
  return {
    ...props,
    id: props.id ?? field.id,
    'aria-describedby': [props['aria-describedby'], field.describedBy].filter(Boolean).join(' ') || undefined,
    'aria-invalid': props['aria-invalid'] ?? (field.invalid || undefined),
    'aria-required': props['aria-required'] ?? (field.required || undefined),
  };
}

interface FieldTexts {
  label: ReactNode;
  hint?: ReactNode;
  /** The message of a failed validation; its presence marks the control as invalid. */
  error?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

function useMessages({ hint, error }: Pick<FieldTexts, 'hint' | 'error'>) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const messages = (hint || error) && (
    <div className="grid gap-1 text-xs">
      {hint && (
        <p id={hintId} className="text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex gap-1 text-destructive">
          <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
          <span className="min-w-0">{error}</span>
        </p>
      )}
    </div>
  );
  return { id, messages, describedBy: [hintId, errorId].filter(Boolean).join(' ') || undefined };
}

function LabelText({ label, required }: Pick<FieldTexts, 'label' | 'required'>) {
  return (
    <>
      {label}
      {required && (
        <span aria-hidden className="text-destructive">
          {' *'}
        </span>
      )}
    </>
  );
}

export interface FieldProps extends FieldTexts {
  /** `inline` puts a Checkbox or Switch in front of its label. */
  layout?: 'stack' | 'inline';
}

/** Label, hint and error of exactly one control. */
export function Field({ label, hint, error, required = false, layout = 'stack', className, children }: FieldProps) {
  const { id, messages, describedBy } = useMessages({ hint, error });
  const control = (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error), required }}>
      {children}
    </FieldContext.Provider>
  );
  const text = <LabelText label={label} required={required} />;
  if (layout === 'inline') {
    return (
      <div className={cn('flex min-w-0 items-start gap-2.5', className)}>
        {control}
        <div className="grid min-w-0 gap-0.5">
          <label htmlFor={id}>{text}</label>
          {messages}
        </div>
      </div>
    );
  }
  return (
    <div className={cn('grid min-w-0 content-start gap-1.5', className)}>
      <label htmlFor={id} className="font-medium">
        {text}
      </label>
      {control}
      {messages}
    </div>
  );
}

/** One question answered by several controls, for example a list of checkboxes, each in its own Field. */
export function FieldGroup({ label, hint, error, required = false, className, children }: FieldTexts) {
  const { messages, describedBy } = useMessages({ hint, error });
  return (
    <fieldset aria-describedby={describedBy} className={cn('grid min-w-0 gap-2', className)}>
      <legend className="mb-2 font-medium">
        <LabelText label={label} required={required} />
      </legend>
      {children}
      {messages}
    </fieldset>
  );
}
