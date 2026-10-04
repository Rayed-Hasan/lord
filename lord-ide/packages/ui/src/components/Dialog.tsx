// LORD IDE UI — Dialog component (Phase 8.3)
// Dialog shells use `rounded-2xl`; the shell does not count toward content
// hierarchy — the first rounded content container starts again at `rounded-xl`.
// Focus is trapped, Esc closes, focus returns to the opener.

'use client';

import React, { useEffect, useRef } from 'react';
import { clsx } from 'clsx';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  footer?: React.ReactNode;
  /** 'alert' dialogs are confirmations; both keep the rounded-2xl shell. */
  kind?: 'default' | 'alert';
  className?: string;
  children?: React.ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open,
  onClose,
  title,
  description,
  footer,
  kind = 'default',
  className,
  children,
}: DialogProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    const shell = shellRef.current;
    const first = shell?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? shell)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !shell) return;
      // focus trap
      const nodes = Array.from(shell.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (nodes.length === 0) return;
      const firstNode = nodes[0]!;
      const lastNode = nodes[nodes.length - 1]!;
      if (e.shiftKey && document.activeElement === firstNode) {
        e.preventDefault();
        lastNode.focus();
      } else if (!e.shiftKey && document.activeElement === lastNode) {
        e.preventDefault();
        firstNode.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      (openerRef.current as HTMLElement | null)?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[var(--color-background)]/60 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={shellRef}
        role={kind === 'alert' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-labelledby="lord-dialog-title"
        aria-describedby={description ? 'lord-dialog-desc' : undefined}
        tabIndex={-1}
        className={clsx(
          // dialog shell — approved rounded-2xl exception
          'max-h-[85vh] w-full max-w-lg overflow-auto rounded-2xl border border-[var(--color-popover-border)] bg-[var(--color-popover)] shadow-lg',
          'outline-none',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div className="min-w-0">
            <h2 id="lord-dialog-title" className="text-ui-lg font-semibold text-[var(--color-foreground)]">
              {title}
            </h2>
            {description && (
              <p id="lord-dialog-desc" className="mt-1 text-ui-sm text-[var(--color-foreground-subtle)]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-md p-1 text-[var(--color-foreground-subtle)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
          >
            ✕
          </button>
        </div>
        {children && <div className="px-5 py-4 text-ui-base text-[var(--color-foreground)]">{children}</div>}
        {footer && (
          <div className="flex justify-end gap-2 border-t border-[var(--color-border)] px-5 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
