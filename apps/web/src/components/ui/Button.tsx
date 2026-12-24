import React from 'react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'bg-gradient-to-r from-[#5B2DE0] to-[#7445F2] text-white shadow-sm hover:from-[#4E23C8] hover:to-[#6636E4] focus-visible:ring-[#6B3BF0] disabled:opacity-50',
  secondary:
    'border border-[#DEDAF2] bg-white text-[#3F3666] shadow-sm hover:bg-[#F7F5FF] focus-visible:ring-[#A89CE2] disabled:opacity-50',
  ghost:
    'text-[#5A527A] hover:bg-[#F1EFFA] hover:text-[#1A133A] focus-visible:ring-[#A89CE2] disabled:opacity-50',
  danger:
    'bg-[#DC2646] text-white shadow-sm hover:bg-[#BE1E3A] focus-visible:ring-[#E11D48] disabled:opacity-50',
};

const sizeClasses: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  );
}
