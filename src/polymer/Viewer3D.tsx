// The 3D canvas of the polymer editor (3Dmol.js, the library the program already uses for molecules): made once,
// filled again when the scene changes (sceneKey), restyled when only the look changes (styleKey). The parent gets
// the viewer through viewerRef for pictures and the view reset.
import React, { useEffect, useRef, useState } from 'react';
import { label as t } from '../app-language';

type Props = {
  sceneKey: string;
  scene: (v: any, lib: any) => void;
  styleKey?: string;
  restyle?: (v: any, lib: any) => void;
  viewerRef: React.MutableRefObject<any>;
  /** What the view is fitted to (3Dmol selection); everything when not given. */
  focus?: any;
  /** Called after each new scene (for example to start spinning again). */
  onScene?: (v: any) => void;
};

export function Viewer3D(p: Props) {
  const box = useRef<HTMLDivElement>(null),
    lib = useRef<any>(null),
    [ready, setReady] = useState(false),
    [problem, setProblem] = useState('');
  const latest = useRef(p);
  latest.current = p;
  // Until the user turns or zooms, the view is fitted again when its frame changes size (the frame often grows
  // right after the first picture: the model then looked small).
  const touched = useRef(false);
  useEffect(() => {
    let disposed = false;
    import('3dmol')
      .then((module: any) => {
        if (disposed || !box.current) return;
        const l = module.createViewer ? module : module.default;
        try {
          p.viewerRef.current = l.createViewer(box.current, { backgroundColor: 'white', antialias: true });
        } catch {
          setProblem(
            t('Für die 3D-Ansicht fehlt WebGL auf diesem Rechner.', 'This computer has no WebGL for the 3D view.'),
          );
          return;
        }
        lib.current = l;
        setReady(true);
      })
      .catch(() => setProblem(t('Die 3D-Ansicht konnte nicht geladen werden.', 'The 3D view could not be loaded.')));
    const el = box.current;
    const observer = new ResizeObserver(() => {
      const v = p.viewerRef.current;
      if (!v) return;
      v.resize();
      if (!touched.current) {
        v.zoomTo(latest.current.focus || {});
        v.render();
      }
    });
    if (el) observer.observe(el);
    return () => {
      disposed = true;
      observer.disconnect();
      try {
        p.viewerRef.current?.clear();
      } catch {
        // the view is going anyway
      }
      p.viewerRef.current = null;
      if (el) el.innerHTML = '';
    };
  }, []);
  useEffect(() => {
    const v = p.viewerRef.current;
    if (!ready || !v) return;
    try {
      v.clear();
      latest.current.scene(v, lib.current);
      latest.current.restyle?.(v, lib.current);
      v.zoomTo(latest.current.focus || {});
      v.render();
      touched.current = false;
      latest.current.onScene?.(v);
    } catch (e) {
      setProblem(
        t('Die 3D-Ansicht konnte nicht aufgebaut werden: ', 'The 3D view could not be built: ') +
          String((e as any)?.message || e),
      );
    }
  }, [ready, p.sceneKey]);
  useEffect(() => {
    const v = p.viewerRef.current;
    if (!ready || !v || !latest.current.restyle) return;
    latest.current.restyle(v, lib.current);
    v.render();
  }, [p.styleKey]);
  return problem ? (
    <p className="warning poly-note">{problem}</p>
  ) : (
    <div
      ref={box}
      className="poly-helix-view"
      onPointerDown={() => (touched.current = true)}
      onWheel={() => (touched.current = true)}
    />
  );
}
