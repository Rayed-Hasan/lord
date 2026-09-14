// LORD IDE UI — Spinner component

import React from 'react';
import { Loader2 } from 'lucide-react';
import { clsx } from 'clsx';

export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  className?: string;
}

const sizes = { sm: 13, md: 18, lg: 24 };

export function Spinner({ size = 'md', label, className }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label ?? 'Loading'}
      className={clsx('inline-flex items-center gap-2', className)}
    >
      <Loader2
        size={sizes[size]}
        className="animate-spin text-[#c8a97e]"
        aria-hidden="true"
      />
      {label && <span className="text-[12px] text-[#858585]">{label}</span>}
    </span>
  );
}
