import { forwardRef, useId } from 'react';
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

interface BaseFieldProps {
  label: string;
  hint?: string;
  error?: string | null;
  children: (controlProps: {
    id: string;
    'aria-invalid'?: true;
    'aria-describedby'?: string;
  }) => ReactNode;
}

export function FormField({ label, hint, error, children }: BaseFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  const describedBy = [hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={id}
        className="text-[13px] font-medium text-[var(--text-primary)]"
      >
        {label}
      </label>
      {hint ? (
        <span id={hintId} className="text-[12px] text-[var(--text-muted)]">
          {hint}
        </span>
      ) : null}
      {children({
        id,
        ...(error ? { 'aria-invalid': true } : {}),
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
      })}
      {error ? (
        <span
          id={errorId}
          role="alert"
          className="text-[12px] text-[var(--status-danger)]"
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}

const CONTROL_BASE =
  'w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-muted)] px-3 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-[var(--transition-fast)] hover:border-[var(--border-strong)] disabled:opacity-45 disabled:cursor-not-allowed';

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(function Input({ className = '', ...props }, ref) {
  return <input ref={ref} className={`${CONTROL_BASE} h-9 ${className}`} {...props} />;
});

export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(function Select({ className = '', children, ...props }, ref) {
  return (
    <select ref={ref} className={`${CONTROL_BASE} h-9 ${className}`} {...props}>
      {children}
    </select>
  );
});

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className = '', ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={`${CONTROL_BASE} min-h-[84px] py-2 ${className}`}
      {...props}
    />
  );
});
