// LORD IDE UI — Popover component (Phase 8.3)
// Standalone popover containers start at `rounded-xl`, use `bg-popover` +
// `border-popover-border`, and stay compact. Interactive overlays render
// above tooltips (z-50+).

'use client';

import React, { useEffect, useRef } from 'react';
import { clsx } from 'clsx';

export interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchor?: { x: number; y: number };
  /** Accessible label for the dialog-like surface. */
  label?: string;
  className?: string;
  children: React.ReactNode;
}

export function Popover({
  open,
  onClose,
  anchor,
  label = 'Popover',
  className,
  children,
}: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className={clsx(
        'rounded-xl border border-[var(--color-popover-border)] bg-[var(--color-popover)] p-4 shadow-md',
        'max-w-xs text-ui-base text-[var(--color-foreground)]',
        className,
      )}
      style={
        anchor
          ? { position: 'fixed', left: anchor.x, top: anchor.y, zIndex: 55 }
          : undefined
      }
    >
      {children}
    </div>
  );
}
