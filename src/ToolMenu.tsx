// A button that opens a small menu below it (toolbar menus such as "Mehr" in the analysis). Closes on a choice,
// Escape, Tab past the last entry or a click outside; entries inside [data-keep-open] leave it open.
import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
export function ToolMenu({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false),
    [position, setPosition] = useState<React.CSSProperties>({}),
    ref = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const dismiss = (focus = false) => {
    setOpen(false);
    if (focus) trigger.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const box = trigger.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(285, innerWidth - 16),
        top = box.bottom + 7;
      setPosition({
        position: 'fixed',
        left: Math.max(8, Math.min(box.left, innerWidth - 8 - width)),
        right: 'auto',
        top,
        width,
        maxHeight: innerHeight - top - 12,
        overflowY: 'auto',
        zIndex: 5000,
      });
    };
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node)) setOpen(false);
    };
    place();
    menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    window.addEventListener('pointerdown', outside);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', place);
    };
  }, [open]);
  return (
    <div
      className="tool-menu"
      ref={ref}
      onKeyDown={e => {
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          e.stopPropagation();
          dismiss(true);
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        className="tool-menu-trigger"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? dismiss(true) : setOpen(true))}
      >
        {label}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open &&
        createPortal(
          <div
            id={id}
            ref={menu}
            role="group"
            aria-label={label}
            className="tool-menu-content"
            style={position}
            onKeyDown={e => {
              if (e.key !== 'Tab') return;
              const items = Array.from(
                menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || [],
              );
              const index = items.indexOf(e.target as HTMLButtonElement);
              if ((e.shiftKey && index === 0) || (!e.shiftKey && index === items.length - 1)) {
                e.preventDefault();
                dismiss(true);
              }
            }}
            onClick={e => {
              if ((e.target as Element).closest('button') && !(e.target as Element).closest('[data-keep-open]'))
                dismiss(true);
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </div>
  );
}
