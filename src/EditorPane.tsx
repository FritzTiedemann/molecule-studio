import React, { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { EditorPaneTarget } from './octet-editor';

export type RegisterEditorPane = Dispatch<SetStateAction<EditorPaneTarget | null>>;
type PaneOptions = Omit<EditorPaneTarget, 'target'>;

export function EditorPane({ register, kind, section }: { register?: RegisterEditorPane } & PaneOptions) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const target = ref.current;
    if (!target || !register) return;
    register({ target, kind, section });
    return () => register(old => (old?.target === target ? null : old));
  }, [register, kind, section]);
  return <div ref={ref} className={'octet-surface studio-embedded embedded-' + kind} data-editor-pane={kind} />;
}
