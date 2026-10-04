// LORD IDE UI — Menu component (Phase 8.3)
// Dropdown/context menu surface per the DESIGN.md overlay rules: `bg-menu`,
// `rounded-lg` shell, `rounded-md` items, dense rows, `gap-0.5` option stack.

'use client';

import React, { useCallback, useEffect, useRef } from 'react';
import { clsx } from 'clsx';

export interface MenuItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  checked?: boolean;
  separatorBefore?: boolean;
}

export interface MenuProps {
  items: MenuItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
  /** Anchor rect for positioning; menus align to the trigger's leading edge. */
  anchor?: { x: number; y: number };
  className?: string;
}

/**
 * Keyboard-first menu: ↑/↓ move, Enter/Space select, Esc closes, Home/End
 * jump. Disabled items keep their layout and only drop to weaker text.
 */
export function Menu({ items, onSelect, onClose, anchor, className }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = React.useState(() => items.findIndex((i) => !i.disabled));

  const move = useCallback(
    (dir: 1 | -1) => {
      setActive((cur) => {
        let next = cur;
        for (let step = 0; step < items.length; step++) {
          next = (next + dir + items.length) % items.length;
          if (!items[next]?.disabled) return next;
        }
        return cur;
      });
    },
    [items],
  );

  useEffect(() => {
    ref.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          move(1);
          break;
        case 'ArrowUp':
          e.preventDefault();
          move(-1);
          break;
        case 'Home':
          e.preventDefault();
          setActive(items.findIndex((i) => !i.disabled));
          break;
        case 'End':
          e.preventDefault();
          setActive(items.map((i) => !i.disabled).lastIndexOf(true));
          break;
        case 'Enter':
        case ' ': {
          e.preventDefault();
          const item = items[active];
          if (item && !item.disabled) onSelect(item.id);
          break;
        }
        case 'Escape':
          e.preventDefault();
          onClose();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, items, move, onClose, onSelect]);

  return (
    <div
      ref={ref}
      role="menu"
      tabIndex={-1}
      className={clsx(
        // menu shell: bg-menu, rounded-lg, border-popover-border, shadow-md, p-1
        'min-w-44 max-w-80 rounded-lg border border-[var(--color-popover-border)] bg-[var(--color-menu)] p-1 shadow-md',
        'outline-none',
        className,
      )}
      style={
        anchor
          ? { position: 'fixed', left: anchor.x, top: anchor.y, zIndex: 60 }
          : undefined
      }
      onMouseDown={(e) => e.stopPropagation()}
    >
      {items.map((item, idx) => {
        const row = (
          <button
            key={item.id}
            type="button"
            role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={item.checked}
            disabled={item.disabled}
            aria-disabled={item.disabled}
            onMouseEnter={() => !item.disabled && setActive(idx)}
            onClick={() => !item.disabled && onSelect(item.id)}
            className={clsx(
              // fixed option-stack layer: 2px vertical gap (gap-0.5) between rows
              'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left',
              'text-ui-base',
              item.disabled
                ? 'cursor-default text-[var(--color-foreground-subtlest)]'
                : item.danger
                  ? 'text-[var(--color-destructive)] hover:bg-[var(--color-menu-hover)]'
                  : 'text-[var(--color-foreground)] hover:bg-[var(--color-menu-hover)]',
              idx === active && !item.disabled && 'bg-[var(--color-menu-hover)]',
            )}
          >
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            {item.checked && (
              <span aria-hidden="true" className="text-ui-xs text-[var(--color-foreground-subtle)]">
                ✓
              </span>
            )}
            {item.shortcut && (
              <span className="font-mono text-ui-xs text-[var(--color-foreground-subtlest)]">
                {item.shortcut}
              </span>
            )}
          </button>
        );
        return item.separatorBefore && idx > 0 ? (
          <React.Fragment key={item.id}>
            <div role="separator" className="my-1 h-px bg-[var(--color-border)]" />
            {row}
          </React.Fragment>
        ) : (
          row
        );
      })}
    </div>
  );
}
