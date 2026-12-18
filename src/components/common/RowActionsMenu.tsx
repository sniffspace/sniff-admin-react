import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { MoreHorizontal } from 'lucide-react';
import type { Id } from '@/types';
import styles from './ServerTable.module.css';

export interface RowMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  to?: string;
  /** Router state for the page `to` opens. */
  state?: unknown;
  onSelect?: () => void;
}

const MENU_GAP = 4;
const EDGE = 8;

/**
 * The "…" menu of a table row. The list is drawn in a portal at the button's
 * position, so it is never clipped by the table's horizontal scroll box and
 * stays usable from the sticky actions column. It opens upwards when there is
 * no room below, and closes on Escape, an outside click, scroll or resize.
 */
export function RowActionsMenu({ rowId, items, label = `Actions for row ${rowId}` }: { rowId: Id; items: RowMenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top?: number; bottom?: number; right: number; maxHeight: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  const close = (focusButton = false) => {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  };

  /* Measure after the list is in the page, so its real height decides up or down. */
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const height = menuRef.current?.offsetHeight ?? 0;
    const width = menuRef.current?.offsetWidth ?? 0;
    const right = Math.max(EDGE, Math.min(window.innerWidth - rect.right, window.innerWidth - width - EDGE));
    const roomAbove = rect.top - MENU_GAP - EDGE;
    const roomBelow = window.innerHeight - rect.bottom - MENU_GAP - EDGE;
    if (height > roomBelow && roomAbove > roomBelow) {
      setPlace({ bottom: window.innerHeight - rect.top + MENU_GAP, right, maxHeight: roomAbove });
    } else {
      setPlace({ top: rect.bottom + MENU_GAP, right, maxHeight: roomBelow });
    }
  }, [open]);

  useEffect(() => {
    /* Chrome will not focus a menu while its initial measurement is hidden. */
    if (!open || !place) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Tab') close(true);
      if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        const list = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
        const at = list.indexOf(document.activeElement as HTMLElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1
          : event.key === 'ArrowDown' ? (at + 1) % list.length : (at - 1 + list.length) % list.length;
        list[next]?.focus();
        event.preventDefault();
      }
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close();
    };
    const onMove = (event: Event) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open, place]);

  if (!items.length) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={styles.menuButton}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setPlace(null);
          setOpen((v) => !v);
        }}
      >
        <MoreHorizontal size={18} aria-hidden="true" />
      </button>
      {open
        ? createPortal(
            <ul
              ref={menuRef}
              className={styles.menu}
              role="menu"
              aria-label={label}
              style={{
                position: 'fixed', top: place?.top, bottom: place?.bottom, right: place?.right ?? 0,
                maxHeight: place?.maxHeight, overflowY: 'auto', overscrollBehavior: 'contain',
                maxWidth: 'calc(100vw - 16px)', visibility: place ? 'visible' : 'hidden',
              }}
            >
              {items.map((item) => (
                <li key={item.key} role="none">
                  {item.to ? (
                    <Link role="menuitem" to={item.to} state={item.state} className={`${styles.menuItem} ${item.tone === 'danger' ? styles.menuDanger : ''}`} onClick={() => close()}>
                      {item.icon}
                      {item.label}
                    </Link>
                  ) : (
                    <button
                      role="menuitem"
                      type="button"
                      className={`${styles.menuItem} ${item.tone === 'danger' ? styles.menuDanger : ''}`}
                      onClick={() => {
                        // A dialog needs a trigger that stays mounted after the menu closes.
                        close(true);
                        item.onSelect?.();
                      }}
                    >
                      {item.icon}
                      {item.label}
                    </button>
                  )}
                </li>
              ))}
            </ul>,
            document.body,
          )
        : null}
    </>
  );
}
