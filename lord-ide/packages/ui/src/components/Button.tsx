// LORD IDE UI — Button component

import React from 'react';
import { clsx } from 'clsx';
import { Loader2 } from 'lucide-react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variants = {
  primary: 'bg-[#c8a97e] text-[#0d0d0d] hover:bg-[#d4b98e] font-medium',
  secondary: 'bg-[#2a2d2e] text-[#d4d4d4] hover:bg-[#3d4040] border border-[#3d3d3d]',
  ghost: 'text-[#858585] hover:text-[#d4d4d4] hover:bg-[#2a2d2e]',
  danger: 'bg-[#f44747] text-white hover:bg-[#f55a5a] font-medium',
};

const sizes = {
  sm: 'px-2.5 py-1 text-[12px] gap-1.5',
  md: 'px-3.5 py-1.5 text-[13px] gap-2',
  lg: 'px-5 py-2.5 text-[14px] gap-2',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'secondary',
      size = 'md',
      loading = false,
      leftIcon,
      rightIcon,
      className,
      children,
      disabled,
      ...props
    },
    ref,
  ) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={clsx(
          'inline-flex items-center justify-center rounded transition-colors duration-100',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c8a97e] focus-visible:ring-offset-1 focus-visible:ring-offset-[#0d0d0d]',
          'disabled:opacity-40 disabled:cursor-not-allowed',
          variants[variant],
          sizes[size],
          className,
        )}
        {...props}
      >
        {loading ? (
          <Loader2 size={13} className="animate-spin shrink-0" />
        ) : leftIcon ? (
          <span className="shrink-0">{leftIcon}</span>
        ) : null}
        {children}
        {!loading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
      </button>
    );
  },
);

Button.displayName = 'Button';
