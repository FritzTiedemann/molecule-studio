// Draggable divider between the drawing and a side area (project sidebar on the left, analysis panel on the right).
// The width is the user's own choice for this computer: kept in localStorage, double-click returns to the default.
import React, { useRef, useState } from 'react';
import { label as t } from './app-language';

const read = (key: string) => {
  try {
    const v = Number(localStorage.getItem(key));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: number | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(Math.round(value)));
  } catch {
    /* storage unavailable */
  }
};

/** [width in px or null for the default, setter that also stores it]. */
export function useStoredWidth(key: string): [number | null, (value: number | null) => void] {
  const [width, setWidth] = useState(() => read(key));
  return [
    width,
    (value: number | null) => {
      setWidth(value);
      write(key, value);
    },
  ];
}

type Props = {
  /** The area it sizes lies before (left) or after (right) the divider. */
  area: 'before' | 'after';
  /** Current width of that area (measured when null). */
  width: number | null;
  min: number;
  /** Largest width, given the width of the divider's parent. */
  max: (parent: number) => number;
  onChange: (width: number | null) => void;
  label: string;
};

export function Splitter({ area, width, min, max, onChange, label }: Props) {
  const handle = useRef<HTMLDivElement>(null),
    [dragging, setDragging] = useState(false);
  const sized = () => {
    const el = handle.current;
    const target = (area === 'before' ? el?.previousElementSibling : el?.nextElementSibling) as HTMLElement | null;
    return width ?? target?.getBoundingClientRect().width ?? min;
  };
  const limit = (value: number) => {
    const parent = handle.current?.parentElement?.getBoundingClientRect().width ?? window.innerWidth;
    return Math.round(Math.min(Math.max(value, min), Math.max(min, max(parent))));
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const start = e.clientX,
      from = sized(),
      el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    setDragging(true);
    const move = (m: PointerEvent) => onChange(limit(from + (m.clientX - start) * (area === 'before' ? 1 : -1)));
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setDragging(false);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 60 : 20,
      grow = area === 'before' ? 'ArrowRight' : 'ArrowLeft',
      shrink = area === 'before' ? 'ArrowLeft' : 'ArrowRight';
    if (e.key === grow || e.key === shrink) {
      e.preventDefault();
      onChange(limit(sized() + (e.key === grow ? step : -step)));
    } else if (e.key === 'Home' || e.key === 'Enter') {
      e.preventDefault();
      onChange(null);
    }
  };
  return (
    <div
      ref={handle}
      className={'splitter' + (dragging ? ' dragging' : '')}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width ?? undefined}
      tabIndex={0}
      title={label + t(' – ziehen; Doppelklick: Standardbreite', ' – drag; double-click: default width')}
      onPointerDown={down}
      onDoubleClick={() => onChange(null)}
      onKeyDown={key}
    />
  );
}

/** A grip at the bottom edge of a box (the 3D view): drag it down to make the box taller. It sits inside the box. */
export function HeightGrip({
  height,
  min,
  onChange,
  label,
}: {
  height: number | null;
  min: number;
  onChange: (height: number | null) => void;
  label: string;
}) {
  const grip = useRef<HTMLDivElement>(null),
    [dragging, setDragging] = useState(false);
  const box = () => grip.current?.parentElement?.getBoundingClientRect();
  const limit = (value: number) => Math.round(Math.min(Math.max(value, min), Math.max(min, window.innerHeight - 160)));
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const start = e.clientY,
      from = height ?? box()?.height ?? min,
      el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    setDragging(true);
    const move = (m: PointerEvent) => onChange(limit(from + m.clientY - start));
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setDragging(false);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 60 : 20,
      now = height ?? box()?.height ?? min;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChange(limit(now + (e.key === 'ArrowDown' ? step : -step)));
    } else if (e.key === 'Home' || e.key === 'Enter') {
      e.preventDefault();
      onChange(null);
    }
  };
  return (
    <div
      ref={grip}
      className={'height-grip' + (dragging ? ' dragging' : '')}
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      tabIndex={0}
      title={label + t(' – nach unten ziehen; Doppelklick: Standardhöhe', ' – drag down; double-click: default height')}
      onPointerDown={down}
      onDoubleClick={() => onChange(null)}
      onKeyDown={key}
    />
  );
}
