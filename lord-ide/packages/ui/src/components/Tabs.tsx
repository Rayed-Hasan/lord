// LORD IDE UI — Tabs component (Phase 8.3)
// Default inactive tabs stay neutral; active tabs use stronger surface
// contrast (`bg-selected`), never brand-fill blocks. Roving tabindex with
// arrow-key navigation for keyboard-first operation.

'use client';

import React, { useRef } from 'react';
import { clsx } from 'clsx';

export interface TabItem {
  id: string;
  label: string;
  badge?: string | number;
}

export interface TabsProps {
  items: TabItem[];
  active: string;
  onChange: (id: string) => void;
  /** Tabs live in a rounded container when the parent calls for it. */
  className?: string;
  'aria-label'?: string;
}

export function Tabs({ items, active, onChange, className, ...aria }: TabsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const idx = items.findIndex((t) => t.id === active);
    let next = idx;
    if (e.key === 'ArrowRight') next = (idx + 1) % items.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else return;
    e.preventDefault();
    const target = items[next];
    if (target) {
      onChange(target.id);
      listRef.current
        ?.querySelector<HTMLElement>(`[data-tab-id="${target.id}"]`)
        ?.focus();
    }
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      onKeyDown={onKeyDown}
      className={clsx('flex items-center gap-1 border-b border-[var(--color-border)]', className)}
      {...aria}
    >
      {items.map((item) => {
        const selected = item.id === active;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            data-tab-id={item.id}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.id)}
            className={clsx(
              'relative rounded-t-md px-3 py-1.5 text-ui-base transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]',
              selected
                ? 'bg-[var(--color-selected)] font-medium text-[var(--color-foreground)]'
                : 'text-[var(--color-foreground-subtle)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-foreground)]',
            )}
          >
            {item.label}
            {item.badge !== undefined && (
              <span className="ml-2 rounded bg-[var(--color-tag)] px-1 text-ui-xs text-[var(--color-foreground-subtle)]">
                {item.badge}
              </span>
            )}
            {selected && (
              <span
                aria-hidden="true"
                className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-[var(--color-primary)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface TabPanelProps {
  id: string;
  active: string;
  children: React.ReactNode;
  className?: string;
}

/** Associated scrollable panel — each tab panel owns its own scroll region. */
export function TabPanel({ id, active, children, className }: TabPanelProps) {
  if (id !== active) return null;
  return (
    <div
      role="tabpanel"
      tabIndex={0}
      className={clsx('min-h-0 flex-1 overflow-auto', className)}
    >
      {children}
    </div>
  );
}
