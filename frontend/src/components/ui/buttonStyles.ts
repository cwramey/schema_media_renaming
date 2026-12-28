import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle' | 'outline';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-btn text-btn-ink border border-btn font-semibold hover:brightness-110',
  secondary: 'bg-ink-850 text-ice-100 border border-ink-800 hover:border-muted',
  outline: 'bg-transparent text-ice-100 border border-ink-700 hover:bg-ink-850',
  ghost: 'bg-transparent text-ice-100 border border-transparent hover:bg-ink-850',
  subtle: 'bg-transparent text-mid border border-transparent hover:text-ice-100 hover:bg-ink-850',
  danger: 'bg-danger/10 text-danger border border-danger/30 hover:bg-danger/20',
};

export const SIZES: Record<ButtonSize, string> = {
  xs: 'h-6 px-2 text-xs gap-1 rounded-md',
  sm: 'h-7 px-2.5 text-xs gap-1.5 rounded-md',
  md: 'h-8 px-3 text-[13px] gap-2 rounded-lg',
  lg: 'h-10 px-4 text-sm gap-2 rounded-lg',
  // The size of the main pages: easy to hit with a thumb; long labels wrap instead of overflowing.
  xl: 'min-h-11 px-4 py-2 text-base leading-6 gap-2 rounded-[10px] !whitespace-normal text-center',
};

export const ICON_SIZES: Record<ButtonSize, string> = {
  xs: 'h-6 w-6 rounded-md',
  sm: 'h-7 w-7 rounded-md',
  md: 'h-8 w-8 rounded-lg',
  lg: 'h-10 w-10 rounded-lg',
  xl: 'h-11 w-11 rounded-[10px]',
};

export function buttonClasses(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', block?: boolean) {
  return cn(
    'inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-colors',
    VARIANTS[variant],
    SIZES[size],
    block && 'w-full',
  );
}

