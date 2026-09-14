// LORD IDE UI — Input component

import React from 'react';
import { clsx } from 'clsx';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, leftIcon, className, id, ...props }, ref) => {
    const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-');

    return (
      <div className="flex flex-col gap-1">
        {label && (
          <label
            htmlFor={inputId}
            className="text-[12px] text-[#858585] font-medium"
          >
            {label}
          </label>
        )}
        <div className="relative">
          {leftIcon && (
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#555]">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={clsx(
              'w-full bg-[#1e1e1e] border rounded px-3 py-1.5 text-[13px] text-[#d4d4d4]',
              'placeholder-[#555] outline-none transition-colors',
              'focus:border-[#c8a97e] focus:ring-1 focus:ring-[#c8a97e]',
              error ? 'border-[#f44747]' : 'border-[#3d3d3d]',
              leftIcon ? 'pl-8' : '',
              'disabled:opacity-40 disabled:cursor-not-allowed',
              className,
            )}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
            {...props}
          />
        </div>
        {error && (
          <p id={`${inputId}-error`} className="text-[11px] text-[#f44747]" role="alert">
            {error}
          </p>
        )}
        {!error && hint && (
          <p id={`${inputId}-hint`} className="text-[11px] text-[#555]">
            {hint}
          </p>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';
