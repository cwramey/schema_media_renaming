import { forwardRef, useEffect, useImperativeHandle, useRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean, event: React.ChangeEvent<HTMLInputElement>) => void;
  label?: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { checked, indeterminate = false, onChange, label, className, disabled, ...rest },
  ref,
) {
  const inner = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inner.current as HTMLInputElement);
  useEffect(() => {
    if (inner.current) inner.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const box = (
    <span className={cn('relative inline-flex h-4 w-4 shrink-0 items-center justify-center', !label && className)}>
      <input
        ref={inner}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked, e)}
        className={cn(
          'peer h-4 w-4 cursor-pointer appearance-none rounded border border-ink-700 bg-ink-950 transition-colors',
          'checked:border-btn checked:bg-btn indeterminate:border-btn indeterminate:bg-btn',
          'hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-50',
        )}
        {...rest}
      />
      {indeterminate ? (
        <Minus className="pointer-events-none absolute h-3 w-3 text-btn-ink" strokeWidth={3} aria-hidden />
      ) : (
        checked && <Check className="pointer-events-none absolute h-3 w-3 text-btn-ink" strokeWidth={3} aria-hidden />
      )}
    </span>
  );
  if (!label) return box;
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-[13px]', disabled && 'opacity-60', className)}>
      {box}
      <span>{label}</span>
    </label>
  );
});

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
  id?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

export function Switch({ checked, onChange, label, disabled, id, size = 'md', className, ...aria }: SwitchProps) {
  const track = { sm: 'h-4 w-7', md: 'h-5 w-9', lg: 'h-[30px] w-[52px]' }[size];
  const knob = { sm: 'h-3 w-3', md: 'h-4 w-4', lg: 'h-[22px] w-[22px]' }[size];
  const shift = { sm: 'translate-x-3', md: 'translate-x-4', lg: 'translate-x-[25px]' }[size];
  const sw = (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors',
        'disabled:cursor-not-allowed disabled:opacity-50',
        track,
        checked ? 'bg-btn' : 'bg-ink-700',
        !label && className,
      )}
      {...aria}
    >
      <span
        className={cn(
          'inline-block rounded-full shadow transition-transform',
          checked ? 'bg-btn-ink' : 'bg-white',
          knob,
          checked ? shift : size === 'lg' ? 'translate-x-[3px]' : 'translate-x-0.5',
        )}
      />
    </button>
  );
  if (!label) return sw;
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-[13px]', className)}>
      {sw}
      <span>{label}</span>
    </label>
  );
}
