// LORD IDE UI — Badge component

import React from 'react';
import { clsx } from 'clsx';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'default' | 'accent' | 'success' | 'warning' | 'error' | 'info';
  size?: 'sm' | 'md';
}

const variants = {
  default: 'bg-[#2a2d2e] text-[#858585] border border-[#3d3d3d]',
  accent: 'bg-[rgba(200,169,126,0.12)] text-[#c8a97e] border border-[rgba(200,169,126,0.25)]',
  success: 'bg-[rgba(78,201,148,0.12)] text-[#4ec994] border border-[rgba(78,201,148,0.25)]',
  warning: 'bg-[rgba(249,115,22,0.12)] text-[#f97316] border border-[rgba(249,115,22,0.25)]',
  error: 'bg-[rgba(244,71,71,0.12)] text-[#f44747] border border-[rgba(244,71,71,0.25)]',
  info: 'bg-[rgba(127,176,212,0.12)] text-[#7fb0d4] border border-[rgba(127,176,212,0.25)]',
};

const sizes = {
  sm: 'px-1.5 py-0.5 text-[10px]',
  md: 'px-2 py-0.5 text-[11px]',
};

export function Badge({
  variant = 'default',
  size = 'sm',
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded font-medium leading-none',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
