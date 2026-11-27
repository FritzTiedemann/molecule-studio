import React, { useEffect, useRef } from 'react';
export function CompactDialog({
  children,
  label,
  onClose,
}: {
  children: React.ReactNode;
  label: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    restore = useRef<HTMLElement | null>(document.activeElement as HTMLElement);
  useEffect(() => {
    ref.current?.showModal();
    return () => {
      ref.current?.close();
      restore.current?.isConnected && restore.current.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="compact-dialog"
      aria-label={label}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      {children}
    </dialog>
  );
}
