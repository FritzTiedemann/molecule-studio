import { label as ui } from './app-language';
import { sourceContext, get3DSession, save3DSession, sourceMatches } from './tasks';
import React, { useEffect, useRef, useState } from 'react';
import { HeightGrip, useStoredWidth } from './Splitter';
import { nodeRegion } from './orbital-nodes';
import { OrbitalLadder, degenerateWith, ladderLevels } from './OrbitalLadder';
import { OrbitalCard, atomMarks } from './OrbitalCard';
import { ElectronPairs, pairTitle } from './ElectronPairs';
import { interpolatePotential, potentialPalette as makePotentialPalette } from './potential-view';
import { store } from './store';
import { clone, chem, ChemDraw, opts, uid } from './core';
import type { Graph } from './types';
import { Action, Field } from './App';
import { useJob, Busy, PanelProps } from './ToolPanels';
import { Box, Camera, Copy, Play, RefreshCw, ArrowLeft } from 'lucide-react';
import { eV } from './number-format';
import { ModelOptions, OrbitalAdvanced, PotentialOptions, QualityOptions } from './ThreeDOptions';
import { covalentLimit } from './structure-limits';
import { copyPicture, markedPicture } from './polymer/snapshot';
/** An energy as shown in the diagrams: "−11,98 eV". */
const jobMessage = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': Error: /, '');
export function ThreeDPanel(p: PanelProps) {
  // Height of the 3D view, dragged at its bottom edge and kept per computer (src/Splitter.tsx).
  const [stageHeight, setStageHeight] = useStoredWidth('studio.layout.threeDHeight');
  const source = useRef(sourceContext());
  const initial = useRef(clone(store.graph || { atoms: [], bonds: [] }));
  const cached = useRef(get3DSession(source.current) || {});
  const atom = initial.current.atoms[0];
  if (
    initial.current.atoms.length === 1 &&
    atom &&
    ['Li', 'Na', 'K', 'Rb', 'Cs', 'Fr'].includes(atom.element) &&
    !atom.explicitHs &&
    cached.current.model?.atoms?.length > 1
  ) {
    const { model, manifest, surface, potential, index, ...preferences } = cached.current;
    cached.current = preferences;
  }
  // The surfaces of a degenerate set shown as one density (null: the current orbital alone).
  const [pairSurfaces, setPairSurfaces] = useState<any[] | null>(null),
    [pairWanted, setPairWanted] = useState(false);
  // Teaching aids (5.6.3): the nodal surfaces (ψ = 0) of the orbital shown, and a second orbital laid over it in other
  // colours (HOMO with LUMO, say), with the index of that orbital (−1: none).
  const [showNodes, setShowNodes] = useState(!!cached.current.showNodes),
    [compareIndex, setCompareIndex] = useState(-1),
    [compareSurface, setCompareSurface] = useState<any>(null);
  const [pickAtoms, setPickAtoms] = useState(true);
  // Electron pairs at the chosen atoms (src/ElectronPairs.tsx): the localized calculation that belongs to the
  // canonical one shown, its state ('' ready, 'loading', or an error), the pair shown (−1: a molecular orbital is
  // shown) and which diagram stands beside the picture.
  const [pairs, setPairs] = useState<{ key: string; manifest: any } | null>(null),
    [pairsStatus, setPairsStatus] = useState(''),
    [pairIndex, setPairIndex] = useState(-1),
    [levelsView, setLevelsView] = useState<'mo' | 'pairs'>('mo'),
    pairsLoading = useRef('');
  const [potentialError, setPotentialError] = useState('');
  const [modelError, setModelError] = useState('');
  const potentialVolumes = useRef<{ result: any; density: any; potential: any } | undefined>(undefined);
  const pickAtom = useRef<(a: any, e: any) => void>(() => {}),
    canPick = useRef(true),
    hoverLabel = useRef<any>(null),
    selectionLabels = useRef<any[]>([]);
  const [split, setSplit] = useState(!!cached.current.split),
    [linked, setLinked] = useState(cached.current.linked !== false),
    [twoDSelection, setTwoDSelection] = useState<string[]>([]),
    [basis, setBasis] = useState(cached.current.basis || 'auto'),
    orbitalSet = 'canonical';

  const [potentialScale, setPotentialScale] = useState(cached.current.potentialScale || 'surface');
  const container = useRef<HTMLDivElement>(null),
    viewer = useRef<any>(null),
    library = useRef<any>(null),
    // The orbital surfaces (and the one compared) the view was last fitted to; a restored session keeps its camera.
    fitted = useRef<any>(cached.current.surface ? [cached.current.surface] : null),
    [model, setModel] = useState<any>(cached.current.model || null),
    [manifest, setManifest] = useState<any>(cached.current.manifest || null),
    [surface, setSurface] = useState<any>(cached.current.surface || null),
    [potential, setPotential] = useState<any>(cached.current.potential || null),
    [potentialOpacity, setPotentialOpacity] = useState(cached.current.potentialOpacity ?? 0.78),
    [potentialLevel, setPotentialLevel] = useState(cached.current.potentialLevel ?? 0.002),
    [potentialVisible, setPotentialVisible] = useState(cached.current.potentialVisible !== false),
    [potentialRange, setPotentialRange] = useState(cached.current.potentialRange ?? 0.05),
    [potentialPalette, setPotentialPalette] = useState(cached.current.potentialPalette ?? 'rwb'),
    [selection, setSelection] = useState<number[]>(() =>
      Array.isArray(cached.current.selection)
        ? cached.current.selection.filter(
            (i: any) => Number.isInteger(i) && i >= 0 && i < (cached.current.model?.atoms?.length || 0),
          )
        : [],
    ),
    [tab, setTab] = useState(cached.current.tab || 'model'),
    [representation, setRepresentation] = useState(cached.current.representation || 'ballstick'),
    [modelOpacity, setModelOpacity] = useState(cached.current.modelOpacity ?? 1),
    [index, setIndex] = useState(cached.current.index ?? -1),
    [level, setLevel] = useState(cached.current.level ?? 0.035),
    [enclosure, setEnclosure] = useState(cached.current.enclosure ?? '0.85'),
    [moOpacity, setMoOpacity] = useState(cached.current.moOpacity ?? 0.68),
    [moView, setMoView] = useState(cached.current.moView || 'phase'),
    [viewerRevision, setViewerRevision] = useState(0),
    [volumeSupported, setVolumeSupported] = useState(true),
    [showMO, setShowMO] = useState(cached.current.showMO !== false),
    [details, setDetails] = useState(false),
    job = useJob(p.onError, true, source.current),
    sourceRevision = useRef(store.state.revision);
  useEffect(() => {
    if (!p.octet || !linked || !model) return;
    const sync = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      const indices = ids.map(id => model.sourceAtomIds.indexOf(id)).filter(i => i >= 0);
      setSelection(old => (old.length === indices.length && old.every(i => indices.includes(i)) ? old : indices));
    };
    window.addEventListener('studio-drawing-selection', sync);
    return () => window.removeEventListener('studio-drawing-selection', sync);
  }, [p.octet, linked, model]);
  const syncDrawing = (indices: number[]) => {
    if (!p.octet || !linked || !model) return;
    const atoms = indices.map(i => model.sourceAtomIds?.[i]).filter(Boolean);
    store.set({ selection: { atoms, bonds: [], objects: [] } });
    window.dispatchEvent(new Event('studio-analysis-show'));
  };
  canPick.current = pickAtoms && modelOpacity > 0;
  pickAtom.current = (atom, event) => {
    if (!canPick.current || !Number.isInteger(atom.index)) return;
    // A click on a chosen atom takes it out of the choice (with or without Ctrl); on another atom it chooses that
    // atom alone, with Ctrl in addition.
    const i = atom.index,
      next = selection.includes(i)
        ? selection.filter(n => n !== i)
        : event?.ctrlKey || event?.metaKey
          ? [...selection, i]
          : [i];
    setSelection(next);
    syncDrawing(next);
  };
  const makeModel = async () => {
    setModelError('');
    const value = await job.run('conformer', { graph: initial.current }, error => setModelError(jobMessage(error)));
    if (value) {
      potentialVolumes.current = undefined;
      setPotentialError('');
      save3DSession(source.current, { model: value, manifest: null, surface: null, potential: null, index: -1 });
      setModel(value);
      setManifest(null);
      setSurface(null);
      setPotential(null);
      setSelection([]);
    }
    return value;
  };
  // Said before starting what the model cannot take (audit F08), instead of a worker error afterwards.
  const limit = covalentLimit(initial.current, '3d');
  useEffect(() => {
    if (!cached.current.model) {
      if (limit) setModelError(limit);
      else makeModel();
    }
    const hydrate = (e: Event) => {
      const updated = (e as CustomEvent).detail?.updated || [];
      if (!updated.some((k: string) => ['model', 'manifest', 'surface', 'potential'].includes(k))) return;
      const value = get3DSession(source.current);
      if (!value) return;
      if (value.model) setModel(value.model);
      if (value.manifest) setManifest(value.manifest);
      if (value.surface) {
        setSurface(value.surface);
        setIndex(value.index);
        const enclosure = value.surface.enclosures?.find((c: any) => Math.abs(c.probability - 0.85) < 0.001);
        if (enclosure) setLevel(enclosure.isovalue);
      }
      if (updated.includes('potential')) setPotential(value.potential ?? null);
    };
    window.addEventListener('studio-3d-session', hydrate);
    return () => window.removeEventListener('studio-3d-session', hydrate);
  }, []);
  useEffect(() => {
    save3DSession(source.current, {
      potentialScale,
      split,
      linked,
      basis,
      orbitalSet,
      tab,
      representation,
      modelOpacity,
      moView,
      potentialOpacity,
      potentialLevel,
      potentialRange,
      potentialPalette,
      level,
      enclosure,
      moOpacity,
      potentialVisible,
      showMO,
      showNodes,
      selection,
    });
  }, [
    potentialScale,
    split,
    linked,
    basis,
    orbitalSet,
    tab,
    representation,
    modelOpacity,
    moView,
    potentialOpacity,
    potentialLevel,
    potentialRange,
    potentialPalette,
    level,
    enclosure,
    moOpacity,
    potentialVisible,
    showMO,
    showNodes,
    selection,
  ]);
  useEffect(() => {
    if (!model || !container.current) return;
    const host = container.current;
    let ownedViewer: any = null;
    let disposed = false;
    let observer: ResizeObserver | undefined;
    import('3dmol')
      .then((module: any) => {
        if (disposed) return;
        const lib = module.createViewer ? module : module.default;
        library.current = lib;
        const center = ['x', 'y', 'z'].map(
            k => model.atoms.reduce((sum: number, a: any) => sum + a[k], 0) / model.atoms.length,
          ),
          displayRadius = Math.max(
            ...model.atoms.map(
              (a: any) => Math.hypot(a.x - center[0], a.y - center[1], a.z - center[2]) + (a.vdwRadius || 1.7),
            ),
          );
        const v = lib.createViewer(container.current!, {
          backgroundColor: 'white',
          antialias: true,
          minimumZoomToDistance: Math.max(2.5, displayRadius * 1.1),
        });
        viewer.current = v;
        ownedViewer = v;
        const m = v.addModel();
        const atoms = model.atoms.map((a: any, i: number) => ({
          ...a,
          elem: a.element,
          index: i,
          serial: i + 1,
          bonds: [],
          bondOrder: [],
        }));
        for (const b of model.bonds) {
          atoms[b.a].bonds.push(b.b);
          atoms[b.a].bondOrder.push(b.order);
          atoms[b.b].bonds.push(b.a);
          atoms[b.b].bondOrder.push(b.order);
        }
        m.addAtoms(atoms);
        v.setStyle({}, { stick: { radius: 0.13 }, sphere: { scale: 0.24 } });
        v.setClickable({}, true, (atom: any, _viewer: any, event: any) => pickAtom.current(atom, event));
        v.setHoverDuration(180);
        v.setHoverable(
          {},
          true,
          (atom: any) => {
            if (!canPick.current) return;
            if (hoverLabel.current) v.removeLabel(hoverLabel.current);
            hoverLabel.current = v.addLabel(atom.elem + ' ' + (atom.index + 1), {
              position: atom,
              fontSize: 13,
              fontColor: '#183237',
              backgroundColor: 'white',
              backgroundOpacity: 0.92,
              borderColor: '#b6d9d4',
              borderThickness: 1,
              inFront: true,
            });
            if (container.current) container.current.style.cursor = 'pointer';
            v.render();
          },
          () => {
            if (hoverLabel.current) v.removeLabel(hoverLabel.current);
            hoverLabel.current = null;
            if (container.current) container.current.style.cursor = 'grab';
            v.render();
          },
        );
        v.zoomTo();
        const restored = get3DSession(source.current)?.camera;
        if (restored) v.setView(restored);
        v.render();
        setVolumeSupported(v.hasVolumetricRender());
        setViewerRevision(n => n + 1);
        if (window.__studioTest) window.__studioTest.viewer = () => viewer.current;
        observer = new ResizeObserver(() => {
          if (!disposed) {
            v.resize();
            v.render();
          }
        });
        observer.observe(container.current!);
      })
      .catch(p.onError);
    return () => {
      disposed = true;
      observer?.disconnect();
      const v = ownedViewer;
      try {
        if (v) save3DSession(source.current, { camera: v.getView() });
      } catch {}
      try {
        v?.clear();
      } catch {}
      const canvas = host.querySelector('canvas');
      try {
        const gl = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {}
      if (viewer.current === v) viewer.current = null;
      hoverLabel.current = null;
      selectionLabels.current = [];
      host.replaceChildren();
    };
  }, [model]);
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    v.setStyle(
      {},
      modelOpacity === 0
        ? {}
        : representation === 'sticks'
          ? { stick: { radius: 0.16, opacity: modelOpacity } }
          : representation === 'spacefill'
            ? { sphere: { scale: 1, opacity: modelOpacity } }
            : { stick: { radius: 0.13, opacity: modelOpacity }, sphere: { scale: 0.24, opacity: modelOpacity } },
    );
    if (selection.length && modelOpacity > 0)
      v.setStyle(
        { index: selection },
        representation === 'spacefill'
          ? { sphere: { scale: 1, color: '#3cb5ac', opacity: modelOpacity } }
          : representation === 'sticks'
            ? { stick: { radius: 0.17, color: '#249b94', opacity: modelOpacity } }
            : {
                stick: { radius: 0.16, color: '#116c72', opacity: modelOpacity },
                sphere: { scale: 0.3, color: '#3cb5ac', opacity: modelOpacity },
              },
      );
    v.render();
  }, [selection, representation, modelOpacity, viewerRevision]);
  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    for (const label of selectionLabels.current) v.removeLabel(label);
    selectionLabels.current = [];
    if (hoverLabel.current) v.removeLabel(hoverLabel.current);
    hoverLabel.current = null;
    if (container.current) container.current.style.cursor = 'grab';
    if (modelOpacity > 0)
      for (const i of selection.slice(0, 6)) {
        const atom = model?.atoms[i];
        if (atom)
          selectionLabels.current.push(
            v.addLabel(atom.element + ' ' + (i + 1), {
              position: atom,
              fontSize: 12,
              fontColor: '#075d60',
              backgroundColor: 'white',
              backgroundOpacity: 0.95,
              borderColor: '#249b94',
              borderThickness: 1,
              inFront: true,
            }),
          );
      }
    v.render();
  }, [selection, modelOpacity, viewerRevision, pickAtoms]);
  const potentialStats =
    potential?.surfaceStatisticsByLevel?.[potentialLevel.toFixed(4)] ||
    (potentialLevel === 0.002 ? potential?.surfaceStatistics : null);
  const suggested = potentialStats?.suggestedRange;
  const potentialLimits =
    potentialScale === 'surface' &&
    Array.isArray(suggested) &&
    suggested.length === 2 &&
    suggested.every(Number.isFinite) &&
    suggested[0] < suggested[1]
      ? suggested
      : [-potentialRange, potentialRange];
  const potentialColors =
    potentialPalette === 'rwb' && potentialScale === 'surface'
      ? potentialLimits[0] >= 0
        ? ['#eff8ff', '#49a1da', '#12367e']
        : potentialLimits[1] <= 0
          ? ['#a00826', '#ed6682', '#fff1f2']
          : (window as any).StudioOrbitalUI.palette(potentialPalette).colors
      : (window as any).StudioOrbitalUI.palette(potentialPalette).colors;
  const zeroAtWhite = potentialPalette === 'rwb' && potentialLimits[0] < 0 && potentialLimits[1] > 0;
  const gradient = makePotentialPalette(potentialLimits, potentialColors, zeroAtWhite);
  useEffect(() => {
    const v = viewer.current,
      lib = library.current;
    if (!v || !lib) return;
    v.removeAllShapes();
    if (tab === 'potential' && potentialVisible && potential) {
      try {
        if (potentialVolumes.current?.result !== potential) {
          const density = new lib.VolumeData(potential.densityCube, 'cube'),
            esp = new lib.VolumeData(potential.potentialCube, 'cube');
          const count = density.size.x * density.size.y * density.size.z;
          if (
            count < 8 ||
            density.data.length < count ||
            esp.data.length < count ||
            ['x', 'y', 'z'].some(
              axis =>
                density.size[axis] !== esp.size[axis] ||
                density.origin[axis] !== esp.origin[axis] ||
                density.unit[axis] !== esp.unit[axis],
            )
          )
            throw Error('Incompatible grids');
          interpolatePotential(esp);
          potentialVolumes.current = { result: potential, density, potential: esp };
        }
        const grids = potentialVolumes.current!;
        v.addIsosurface(grids.density, {
          isoval: potentialLevel,
          opacity: potentialOpacity,
          voldata: grids.potential,
          volscheme: gradient,
          smoothness: 1,
        });
        setPotentialError('');
      } catch {
        potentialVolumes.current = undefined;
        setPotentialError(
          ui(
            'Die gespeicherte Fläche lässt sich nicht anzeigen. Berechne das Potential erneut.',
            'The saved surface could not be displayed. Recalculate the potential.',
          ),
        );
      }
    } else if (tab === 'orbitals' && showMO && surface?.cube) {
      // A new orbital is fitted into the view (model and surface), as the molecule is when the model opens.
      const volume = new lib.VolumeData(surface.cube, 'cube'),
        cloud = moView === 'cloud' && v.hasVolumetricRender();
      setVolumeSupported(v.hasVolumetricRender());
      // Degenerate orbitals together: the sum of their densities, which has the molecule's symmetry. Their grids
      // match (the grid depends only on the atoms); otherwise the orbital is shown alone.
      const others = (pairSurfaces || []).filter(x => x !== surface).map(x => new lib.VolumeData(x.cube, 'cube'));
      const joint = others.length > 0 && others.every(o => o.data.length === volume.data.length);
      if (joint) {
        volume.data = Float32Array.from(
          volume.data,
          (x: number, k: number) => x * x + others.reduce((t: number, o: any) => t + o.data[k] * o.data[k], 0),
        );
        v.addIsosurface(volume, { isoval: level * level, color: '#6b4fae', opacity: moOpacity, smoothness: 1 });
      } else if (cloud) {
        const peak = level * 2;
        v.addVolumetricRender(volume, {
          subsamples: 5,
          transferfn: [
            // Faint at the edges and dense only in the lobes' cores, so the molecule stays visible (before 5.6.3 the
            // cloud started at 15 % of the isovalue and covered everything).
            { value: -peak, color: '#d87424', opacity: moOpacity * 0.09 },
            { value: -level * 0.6, color: '#d87424', opacity: 0 },
            { value: 0, color: '#ffffff', opacity: 0 },
            { value: level * 0.6, color: '#246eb5', opacity: 0 },
            { value: peak, color: '#246eb5', opacity: moOpacity * 0.09 },
          ],
        });
      } else if (moView === 'density') {
        volume.data = Float32Array.from(volume.data, (x: number) => x * x);
        v.addIsosurface(volume, { isoval: level * level, color: '#246eb5', opacity: moOpacity, smoothness: 1 });
      } else {
        v.addIsosurface(volume, { isoval: level, color: '#246eb5', opacity: moOpacity, smoothness: 1 });
        v.addIsosurface(volume, { isoval: -level, color: '#d87424', opacity: moOpacity, smoothness: 1 });
      }
      if (!joint && !cloud && compareSurface && compareSurface.index !== surface.index) {
        // The second orbital as a green/violet mesh, so that it stays apart from the solid first one. Not with the
        // phase cloud: two clouds in one another cannot be told apart. The grids match (they depend only on the atoms).
        const other = new lib.VolumeData(compareSurface.cube, 'cube');
        if (other.data.length === volume.data.length)
          for (const [isoval, color] of [
            [level, '#2e9d5b'],
            [-level, '#a2449b'],
          ] as const)
            v.addIsosurface(other, { isoval, color, wireframe: true, linewidth: 1, opacity: 0.9, smoothness: 1 });
      }
      if (!joint && showNodes) {
        // ψ = 0 between the orbital's lobes only (src/orbital-nodes.ts); a nodal plane would otherwise run on far
        // beyond the molecule.
        const { coords, seldist } = nodeRegion(
          surface.cube,
          level,
          /^π/.test(
            (surface.orbitalSet === 'localized'
              ? pairs?.manifest?.orbitals?.[surface.index]?.pair?.type
              : manifest?.orbitals?.[surface.index]?.name) || '',
          )
            ? manifest.plane
            : null,
        );
        if (coords.length)
          v.addIsosurface(new lib.VolumeData(surface.cube, 'cube'), {
            isoval: 0,
            color: '#5d6d7a',
            opacity: 0.35,
            smoothness: 2,
            coords,
            seldist,
          });
      }
      // A new orbital, or a second one laid over it, is fitted into the view.
      const shown = compareSurface && !cloud ? [surface, compareSurface] : [surface];
      if (fitted.current?.[0] !== shown[0] || fitted.current?.[1] !== shown[1]) {
        fitted.current = shown;
        v.zoomTo();
      }
    }
    v.render();
  }, [
    potentialScale,
    surface,
    showMO,
    level,
    potential,
    potentialVisible,
    potentialPalette,
    potentialRange,
    potentialOpacity,
    potentialLevel,
    tab,
    moOpacity,
    moView,
    viewerRevision,
    pairSurfaces,
    showNodes,
    compareSurface,
  ]);
  const showSurface = (data: any) => {
    setSurface(data);
    setShowMO(true);
    const choice = data.enclosures?.find((e: any) => Math.abs(e.probability - Number(enclosure)) < 0.001);
    if (choice) setLevel(choice.isovalue);
    else if (enclosure !== 'manual') setEnclosure('manual');
  };
  const calculatePotential = async () => {
    if (!sourceMatches(source.current)) {
      setPotentialError(
        ui('Die Zeichnung wurde verändert. 3D neu öffnen.', 'The drawing changed. Reopen the 3D view.'),
      );
      return;
    }
    const current = model || (await makeModel());
    if (!current) return;
    setPotentialError('');
    setTab('potential');
    const result = await job.run('potentialSurface', { model: current, basis }, error =>
      setPotentialError(jobMessage(error)),
    );
    if (result) {
      save3DSession(source.current, { potential: result, tab: 'potential', potentialVisible: true });
      setPotential(result);
      setPotentialVisible(true);
    }
  };
  const rawOrbitals = manifest?.orbitals || [],
    localized = manifest?.orbitalSet === 'localized',
    homo = manifest?.homo ?? -1;
  const atomName = (i: number) => (model?.atoms[i]?.element || 'Atom') + ' ' + (i + 1),
    marks = atomMarks(manifest, selection);
  const localLabel = (r: any) => {
    const w = (r.atomWeights || [])
        .map((weight: number, i: number) => ({ weight, i }))
        .sort((a: any, b: any) => b.weight - a.weight),
      top = w.filter((a: any) => a.weight > 0.12).slice(0, 3);
    return (
      'LO ' +
      (r.index + 1) +
      (top.length ? ' · ' + top.map((a: any) => (model?.atoms[a.i]?.element || 'Atom') + (a.i + 1)).join(' / ') : '')
    );
  };
  const orbitals = rawOrbitals.map((r: any) => ({ ...r, displayLabel: localized ? localLabel(r) : undefined }));
  const partners = manifest && !localized && index >= 0 ? degenerateWith(orbitals, index) : [];
  /** Shows the degenerate orbitals of the current one as one density (|ψ1|² + |ψ2|² …), or the orbital alone again. */
  const showPair = async (on: boolean) => {
    setPairWanted(on);
    if (!on || partners.length < 2 || !surface) return setPairSurfaces(null);
    const others = [];
    for (const i of partners.filter(i => i !== index)) {
      const other = await job.run('orbitalSurface', {
        model,
        index: i,
        isovalue: level,
        basis: manifest.basis,
        orbitalSet: manifest.orbitalSet,
      });
      if (!other) return;
      others.push(other);
    }
    setPairSurfaces([surface, ...others]);
  };
  // Orbitals next to HOMO/LUMO and next to the one shown are prepared in the background: the quantum process keeps
  // the wavefunction (desktop/quantum-service.cjs), so the next click shows them at once. Silent, no task entry.
  const prefetch = (m: any, calculation: any, shown: number) => {
    if (!m || !calculation || calculation.orbitalSet === 'localized') return;
    const h = calculation.homo;
    for (const i of new Set([h, h + 1, h - 1, h + 2, h - 2, h + 3, shown - 1, shown + 1]))
      if (i >= 0 && i < calculation.orbitals.length && i !== shown)
        chem('orbitalSurface', {
          model: m,
          index: i,
          isovalue: level,
          basis: calculation.basis,
          orbitalSet: calculation.orbitalSet,
          prefetch: true,
        }).catch(() => {});
  };
  const calculateMO = async (kind: any = orbitalSet) => {
    if (!sourceMatches(source.current)) {
      p.onError(Error(ui('Die Zeichnung wurde verändert. 3D neu öffnen.', 'The drawing has changed. Open 3D again.')));
      return;
    }
    if (typeof kind !== 'string') kind = orbitalSet;
    const current = model || (await makeModel());
    if (!current) return;
    setTab('orbitals');
    const result = await job.run('molecularOrbitals', { model: current, basis, orbitalSet: kind });
    if (result) {
      const selected = result.homo >= 0 ? result.homo : result.orbitals.length - 1;
      const data = await job.run('orbitalSurface', {
        model: current,
        index: selected,
        isovalue: level,
        basis: result.basis,
        orbitalSet: result.orbitalSet,
      });
      if (data) {
        save3DSession(source.current, { manifest: result, surface: data, index: selected, tab: 'orbitals' });
        setManifest(result);
        setPairIndex(-1);
        setCompareIndex(-1);
        setCompareSurface(null);
        showSurface(data);
        setIndex(selected);
        prefetch(current, result, selected);
        // The electron pairs for the atom selection, prepared quietly after the orbitals around HOMO/LUMO (the
        // quantum process works through prefetches in order; src/ElectronPairs.tsx).
        chem('molecularOrbitals', {
          model: current,
          basis: result.basis,
          orbitalSet: 'localized',
          prefetch: true,
        }).catch(() => {});
      }
    }
  };
  /** Lays orbital `value` over the one shown (−1: none). */
  const compareWith = async (value: number) => {
    setCompareIndex(value);
    if (value < 0) return setCompareSurface(null);
    const result = await job.run('orbitalSurface', {
      model,
      index: value,
      isovalue: level,
      basis: manifest.basis,
      orbitalSet: manifest.orbitalSet,
    });
    if (result) setCompareSurface(result);
  };
  const selectOrbital = async (value: number) => {
    if (!sourceMatches(source.current)) {
      p.onError(Error(ui('Die Zeichnung wurde verändert. 3D neu öffnen.', 'The drawing has changed. Open 3D again.')));
      return;
    }
    if (value === index && surface && pairIndex < 0) return;
    const result = await job.run('orbitalSurface', {
      model,
      index: value,
      isovalue: level,
      basis: manifest.basis,
      orbitalSet: manifest.orbitalSet,
    });
    if (result) {
      save3DSession(source.current, { surface: result, index: value });
      setPairSurfaces(null);
      setPairWanted(false);
      setPairIndex(-1);
      showSurface(result);
      setIndex(value);
      prefetch(model, manifest, value);
    }
  };
  /** The localized calculation for the canonical one shown, computed once (quietly, as the orbitals around HOMO and
   *  LUMO are prefetched; the quantum process keeps the wavefunction, desktop/quantum-service.cjs). */
  const pairsKey = manifest && manifest.orbitalSet !== 'localized' ? manifest.geometryKey : '';
  const loadPairs = async () => {
    if (!model || !pairsKey || pairs?.key === pairsKey || pairsLoading.current === pairsKey) return;
    pairsLoading.current = pairsKey;
    setPairsStatus('loading');
    try {
      const result = await chem('molecularOrbitals', { model, basis: manifest.basis, orbitalSet: 'localized' });
      setPairs({ key: pairsKey, manifest: result });
      setPairsStatus('');
    } catch (error) {
      setPairsStatus(jobMessage(error).split(/\r?\n/)[0].slice(0, 240));
    } finally {
      pairsLoading.current = '';
    }
  };
  // Choosing atoms shows their electron pairs; without a choice the molecular orbitals stand there, and the picture
  // shows the molecular orbital again (before, a pair stayed in the picture while the MO diagram marked nothing).
  useEffect(() => {
    if (tab !== 'orbitals' || !pairsKey) return;
    if (selection.length) {
      setLevelsView('pairs');
      loadPairs();
    } else showMolecularOrbitals();
  }, [selection.join(','), pairsKey, tab]);
  const showMolecularOrbitals = () => {
    setLevelsView('mo');
    if (pairIndex >= 0 && index >= 0) selectOrbital(index);
  };
  const pairRows = pairs?.key === pairsKey ? pairs!.manifest.orbitals : null,
    shownPair = pairIndex >= 0 ? pairRows?.[pairIndex] : null;
  /** Shows the localized orbital of electron pair `value`. */
  const selectPair = async (value: number) => {
    if (!pairRows) return;
    const result = await job.run('orbitalSurface', {
      model,
      index: value,
      isovalue: level,
      basis: manifest.basis,
      orbitalSet: 'localized',
    });
    if (result) {
      setPairSurfaces(null);
      setPairWanted(false);
      showSurface(result);
      setPairIndex(value);
    }
  };
  const spatial = async () => {
    try {
      const v = viewer.current;
      if (!v || !model || !store.graph || !sourceMatches(source.current)) return;
      const [x, y, z, w] = v.getView().slice(4);
      const cameraBasis = [
        [1 - 2 * y * y - 2 * z * z, 2 * x * y - 2 * z * w, 2 * x * z + 2 * y * w],
        [2 * x * y + 2 * z * w, 1 - 2 * x * x - 2 * z * z, 2 * y * z - 2 * x * w],
        [2 * x * z - 2 * y * w, 2 * y * z + 2 * x * w, 1 - 2 * x * x - 2 * y * y],
      ];
      const graph = clone(store.graph),
        result = await job.run('spatialProjection', { graph, model, cameraBasis, editable: true });
      if (!result || !sourceMatches(source.current)) return;
      const projected = result.graph as Graph,
        original = new Map(graph.atoms.map(a => [a.id, a]));
      const center = (atoms: Graph['atoms'], key: 'x' | 'y') =>
        atoms.reduce((sum, a) => sum + a[key], 0) / atoms.length;
      const shared = projected.atoms.filter(a => original.has(a.id));
      const dx = center(graph.atoms, 'x') - center(shared, 'x'),
        dy = center(graph.atoms, 'y') - center(shared, 'y');
      const remap = new Map(projected.atoms.map(a => [a.id, original.has(a.id) ? a.id : uid()]));
      const oldBonds = new Map(graph.bonds.map(b => [b.id, b]));
      graph.atoms = projected.atoms.map(({ displayHidden, displayHs, displayOwner, ...a }) => ({
        ...original.get(a.id),
        ...a,
        id: remap.get(a.id)!,
        x: a.x + dx,
        y: a.y + dy,
      }));
      graph.bonds = projected.bonds.map(({ displayOwner, ...b }) => ({
        ...oldBonds.get(b.id),
        ...b,
        a: remap.get(b.a)!,
        b: remap.get(b.b)!,
        stereoAtoms: b.stereoAtoms?.map(id => remap.get(id)!),
      }));
      graph.inferDoubleStereo = projected.inferDoubleStereo;
      delete graph.presentation?.spatial;
      delete graph.presentation?.viewMode;
      store.replaceGraph(graph, ui('Kameraansicht in 2D übernehmen', 'Use camera view in 2D'), false);
      p.onClose();
      p.onNotice(ui('Kameraansicht in die Zeichnung übernommen.', 'Camera view applied to the drawing.'));
    } catch (e) {
      p.onError(e);
    }
  };
  const screenshot = async (copy = false) => {
    try {
      const v = viewer.current;
      if (!v) return;
      // Every 3D picture names where its structure comes from (user's request 28.11.2026), here the computed model.
      const image = await markedPicture(
        v,
        (store.molecule?.name ? store.molecule.name + ' · ' : '') +
          ui('berechnete Struktur', 'computed structure') +
          (model?.method ? ' (' + model.method + ')' : ''),
      );
      if (copy) {
        await copyPicture(image, ui('3D-Ansicht ', '3D view ') + (store.molecule?.name || ui('Molekül', 'Molecule')));
        p.onNotice(ui('Aktuelle 3D-Ansicht kopiert.', 'Current 3D view copied.'));
      } else
        await window.studio.export({
          format: 'png',
          name: (store.molecule?.name || ui('Molekül', 'Molecule')) + '-3D',
          image,
        });
    } catch (e) {
      p.onError(e);
    }
  };
  const U = (window as any).StudioOrbitalUI,
    current = orbitals.find((r: any) => r.index === index);
  // Model representation, transparency and calculation quality (src/ThreeDOptions.tsx): in the Orbitals tab after the
  // orbital controls.
  const modelOptions = (
    <ModelOptions
      tab={tab}
      representation={representation}
      onRepresentation={setRepresentation}
      opacity={modelOpacity}
      onOpacity={setModelOpacity}
    />
  );
  const qualityOptions = (
    <QualityOptions
      tab={tab}
      basis={basis}
      onBasis={setBasis}
      busy={job.busy}
      canCalculate={!!model}
      onRecalculate={() => (tab === 'potential' ? calculatePotential() : calculateMO())}
      basisNote={(tab === 'potential' ? potential : manifest)?.basisNote}
    />
  );
  const displayOptions = (
    <>
      {modelOptions}
      {qualityOptions}
    </>
  );
  const orbitalAdvanced = manifest && (
    <OrbitalAdvanced
      manifest={manifest}
      gridIntegral={surface?.gridIntegral}
      opacity={moOpacity}
      onOpacity={setMoOpacity}
      showSurface={showMO}
      onShowSurface={setShowMO}
      busy={job.busy}
      onClear={() => {
        save3DSession(source.current, { manifest: null, surface: null, index: -1 });
        setManifest(null);
        setSurface(null);
        setIndex(-1);
        setPairs(null);
        setPairIndex(-1);
      }}
    />
  );
  return (
    <>
      {!sourceMatches(source.current) && (
        <p className="warning" role="status">
          {ui(
            'Die Zeichnung wurde verändert. Diese Ansicht gehört zum vorherigen Strukturstand. Zur Zeichnung zurückkehren und 3D erneut öffnen.',
            'The drawing has changed. This view belongs to the previous structure. Go back to the drawing and open 3D again.',
          )}
        </p>
      )}
      <div className="three-d-toolbar">
        <div className="tabs" aria-label={ui('3D-Ansicht', '3D view')}>
          {[
            ['model', ui('Modell', 'Model')],
            ['orbitals', ui('Orbitale', 'Orbitals')],
            ['potential', ui('Oberflächenpotential', 'Surface potential')],
          ].map(([id, text]) => (
            <button
              key={id}
              aria-pressed={tab === id}
              className={tab === id ? 'active' : ''}
              onClick={() => setTab(id)}
            >
              {text}
            </button>
          ))}
        </div>
        <div className="button-row">
          <Action icon={Camera} disabled={!viewerRevision} onClick={() => screenshot()}>
            {ui('Screenshot speichern', 'Save screenshot')}
          </Action>
          <Action icon={Copy} disabled={!viewerRevision} onClick={() => screenshot(true)}>
            {ui('Kopieren', 'Copy')}
          </Action>
          <Action
            icon={Box}
            disabled={!viewerRevision}
            onClick={() => {
              const v = viewer.current;
              if (!v) return;
              v.setView([...v.getView().slice(0, 4), 0, 0, 0, 1]);
              v.rotate(45, 'y');
              v.rotate(20, 'x');
              v.render();
            }}
          >
            {ui('Schrägansicht', 'Oblique view')}
          </Action>
          <Action
            icon={RefreshCw}
            disabled={!viewerRevision}
            onClick={() => {
              viewer.current?.zoomTo();
              viewer.current?.render();
            }}
          >
            {ui('Einpassen', 'Fit model')}
          </Action>
        </div>
      </div>
      <Busy
        job={job}
        label={
          tab === 'potential'
            ? ui('Potential und Elektronendichte werden berechnet …', 'Calculating potential and electron density …')
            : tab === 'orbitals'
              ? ui('Molekülorbital wird berechnet …', 'Calculating molecular orbital …')
              : ui('3D-Modell wird erstellt …', 'Building 3D model …')
        }
      />
      <div className="button-row linked-controls">
        {!p.octet && (
          <label className="check">
            <input type="checkbox" checked={split} onChange={e => setSplit(e.target.checked)} />
            2D und 3D nebeneinander
          </label>
        )}
        {(p.octet || split) && (
          <label className="check">
            <input type="checkbox" checked={linked} onChange={e => setLinked(e.target.checked)} />
            {ui('Atomwahl verbinden', 'Link atom selection')}
          </label>
        )}
      </div>
      <div className="three-d-grid">
        <div className={'linked-views ' + (!p.octet && split ? 'is-split' : '')}>
          {!p.octet && split && (
            <div className="linked-2d">
              <b>2D · Atomwahl</b>
              <svg
                aria-label={ui('Verknüpfte 2D-Struktur', 'Linked 2D structure')}
                viewBox={(() => {
                  const b = ChemDraw.bounds(initial.current, opts(store.state.document.settings));
                  return [b.x - 30, b.y - 30, b.w + 60, b.h + 60].join(' ');
                })()}
                onClick={e => {
                  const svg = e.currentTarget,
                    pt = svg.createSVGPoint();
                  pt.x = e.clientX;
                  pt.y = e.clientY;
                  const hit = ChemDraw.pickGraph(
                    initial.current,
                    pt.matrixTransform(svg.getScreenCTM()!.inverse()),
                    18,
                    opts(store.state.document.settings),
                  );
                  if (!hit.atom) return;
                  const id = hit.atom;
                  if (linked) {
                    const i = model?.sourceAtomIds?.indexOf(id);
                    if (i >= 0)
                      setSelection((old: number[]) => (old.includes(i) ? old.filter(n => n !== i) : [...old, i]));
                  } else setTwoDSelection(old => (old.includes(id) ? old.filter(x => x !== id) : [...old, id]));
                }}
                dangerouslySetInnerHTML={{
                  __html: ChemDraw.graphSVG(initial.current, {
                    ...opts(store.state.document.settings),
                    selectedAtoms: linked
                      ? selection.map(i => model?.sourceAtomIds?.[i]).filter(Boolean)
                      : twoDSelection,
                  }),
                }}
              />
              <small>
                {ui(
                  'Gleiche Atomzuordnung wie im 3D-Modell. Die Zeichnung bleibt unverändert.',
                  'Same atom mapping as in the 3D model. The drawing stays unchanged.',
                )}
              </small>
            </div>
          )}
          <div
            className="model-stage"
            style={stageHeight ? { height: stageHeight + 'px', maxHeight: 'none' } : undefined}
          >
            <div className="viewer-overlay">
              {tab === 'orbitals' && shownPair && surface ? (
                <>
                  <b>{pairTitle(shownPair.pair, atomName)}</b>
                  <span>
                    2 e⁻ · {ui('Mittelwert ', 'mean ')}
                    {eV(shownPair.pair.fockEV)}
                  </span>
                </>
              ) : tab === 'orbitals' && current && surface ? (
                <>
                  <b>
                    {localized
                      ? current.displayLabel
                      : U.label(index, homo) + (current.name ? ' · ' + current.name : '') + ' · MO ' + (index + 1)}
                  </b>
                  <span>
                    {current.occupancy} e⁻
                    {current.energyEV != null ? ' · ' + eV(current.energyEV) : ' · Pipek–Mezey'}
                  </span>
                  {compareSurface && moView !== 'cloud' && compareIndex >= 0 && compareIndex !== index && (
                    <span className="compare-label">
                      + {localized ? orbitals[compareIndex]?.displayLabel : U.label(compareIndex, homo)}{' '}
                      {ui('grün/violett', 'green/violet')}
                    </span>
                  )}
                </>
              ) : tab === 'potential' && potential ? (
                <>
                  <b>{ui('Elektrostatisches Potential', 'Electrostatic potential')}</b>
                  <span>{potential.method}</span>
                </>
              ) : (
                <b>{store.molecule?.name || ui('3D-Modell', '3D model')}</b>
              )}
            </div>
            <div className="stage-main">
              <div
                className="model-viewer"
                ref={container}
                aria-label={ui('Interaktives 3D-Molekülmodell', 'Interactive 3D molecular model')}
              />
              {tab === 'orbitals' && manifest && !localized && (
                // Next to the picture, so choosing an orbital and seeing it need no scrolling.
                <aside className="stage-levels" aria-label={ui('Orbitalenergien', 'Orbital energies')}>
                  {selection.length > 0 ? (
                    <div className="levels-switch" role="group" aria-label={ui('Energieschema', 'Energy diagram')}>
                      <button aria-pressed={levelsView === 'mo'} onClick={showMolecularOrbitals}>
                        {ui('Molekülorbitale', 'Molecular orbitals')}
                      </button>
                      <button
                        aria-pressed={levelsView === 'pairs'}
                        onClick={() => {
                          setLevelsView('pairs');
                          loadPairs();
                        }}
                      >
                        {ui('Elektronenpaare', 'Electron pairs')}
                      </button>
                    </div>
                  ) : (
                    <b>{ui('Energieniveaus', 'Energy levels')}</b>
                  )}
                  {levelsView === 'pairs' && selection.length > 0 ? (
                    <ElectronPairs
                      rows={pairRows}
                      selection={selection}
                      atomName={atomName}
                      current={pairIndex}
                      onSelect={selectPair}
                      disabled={job.busy}
                      status={pairsStatus}
                    />
                  ) : (
                    <OrbitalLadder
                      rows={orbitals}
                      homo={homo}
                      current={pairIndex >= 0 ? -1 : index}
                      disabled={job.busy}
                      onSelect={selectOrbital}
                      marks={marks}
                    />
                  )}
                </aside>
              )}
            </div>
            <div className="model-picking">
              <button aria-pressed={pickAtoms} onClick={() => setPickAtoms(!pickAtoms)}>
                {ui('Atome auswählen', 'Pick atoms')}
              </button>
              <output aria-label={ui('Ausgewählte 3D-Atome', 'Selected 3D atoms')}>
                {selection.length
                  ? selection.map(i => (model?.atoms[i]?.element || 'Atom') + ' ' + (i + 1)).join(', ')
                  : modelOpacity === 0
                    ? ui('Zum Auswählen das Molekülmodell einblenden.', 'Show the model to select atoms.')
                    : pickAtoms
                      ? ui(
                          'Atom anklicken · Strg+Klick ergänzt · erneuter Klick wählt ab',
                          'Click an atom · Ctrl+click adds · click again to deselect',
                        )
                      : ui('Atomwahl ausgeschaltet', 'Atom picking off')}
              </output>
              {selection.length > 0 && (
                <button
                  onClick={() => {
                    setSelection([]);
                    syncDrawing([]);
                  }}
                >
                  {ui('Atomwahl löschen', 'Clear atom selection')}
                </button>
              )}
            </div>
            <div className="model-caption">
              {ui('Ziehen: drehen · Mausrad: zoomen', 'Drag to rotate · scroll to zoom')}
            </div>
            <HeightGrip
              height={stageHeight}
              min={180}
              onChange={setStageHeight}
              label={ui('Höhe der 3D-Ansicht', 'Height of the 3D view')}
            />
          </div>
        </div>
        <aside className="model-options">
          {tab !== 'orbitals' && displayOptions}
          {tab === 'model' ? (
            <>
              <h2>{ui('3D-Modell', '3D model')}</h2>
              {!(limit && !model) && (
                <p className="hint">{model?.method || ui('Modell wird vorbereitet …', 'Preparing model…')}</p>
              )}
              {modelError && (
                <p className="warning" role="alert">
                  {modelError}
                </p>
              )}
              {!!model?.wedgeConstraints && (
                <p className="hint">
                  {ui('Konformation nach den gezeichneten Keilen', 'Conformation follows the drawn wedges')}
                </p>
              )}
              {!!model?.unresolvedWedges && (
                <p className="warning">
                  {model.unresolvedWedges === 1
                    ? ui(
                        'Für einen Keil konnte keine eindeutige Raumrichtung berechnet werden.',
                        'No clear spatial direction could be calculated for one wedge.',
                      )
                    : ui(
                        'Für mehrere Keile konnte keine eindeutige Raumrichtung berechnet werden.',
                        'No clear spatial direction could be calculated for several wedges.',
                      )}
                </p>
              )}
              <Action
                primary
                icon={Play}
                onClick={spatial}
                disabled={job.busy || !viewerRevision || !initial.current.bonds.length}
              >
                {ui('Kameraansicht in 2D übernehmen', 'Use camera view in 2D')}
              </Action>
              <button onClick={() => p.onNavigate('projections')}>
                {ui('Fischer / Newman / Ringe …', 'Fischer / Newman / rings…')}
              </button>
              <details>
                <summary>{ui('3D-Modell neu berechnen', 'Recalculate 3D model')}</summary>
                <p className="hint">
                  {ui(
                    'Das neue Modell ersetzt die gespeicherte Geometrie und die zugehörigen Rechenergebnisse.',
                    'The new model replaces the saved geometry and its calculation results.',
                  )}
                </p>
                <button disabled={job.busy} onClick={makeModel}>
                  {ui('3D neu berechnen', 'Recalculate 3D')}
                </button>
              </details>
            </>
          ) : tab === 'potential' ? (
            <>
              <h2>{ui('Oberflächenpotential', 'Surface potential')}</h2>
              {potential && <p className="hint method-label">{potential.method}</p>}
              {(potentialError || modelError) && (
                <p className="warning" role="alert">
                  {potentialError || modelError}
                </p>
              )}
              {!potential && (
                <p className="hint">
                  {ui(
                    'Zeigt das elektrostatische Potential auf der berechneten Elektronendichtefläche.',
                    'Shows the electrostatic potential on the calculated electron-density surface.',
                  )}
                </p>
              )}
              {potential?.automaticBasisChanged && (
                <p className="hint">
                  {ui(
                    'Automatik nutzt für diese Struktur eine kompaktere Basis mit diffusen Funktionen.',
                    'Automatic uses a smaller basis with diffuse functions for this structure.',
                  )}
                </p>
              )}
              {!potential ? (
                <Action primary disabled={job.busy || !model} onClick={calculatePotential}>
                  {ui('Potential lokal berechnen', 'Calculate potential locally')}
                </Action>
              ) : (
                <>
                  <PotentialOptions
                    potential={potential}
                    stats={potentialStats}
                    palettes={U.palettes}
                    paletteId={potentialPalette}
                    onPalette={setPotentialPalette}
                    scale={potentialScale}
                    onScale={setPotentialScale}
                    gradientCss={gradient.css}
                    limits={potentialLimits as [number, number]}
                    zeroAtWhite={zeroAtWhite}
                    visible={potentialVisible}
                    onVisible={setPotentialVisible}
                    opacity={potentialOpacity}
                    onOpacity={setPotentialOpacity}
                    level={potentialLevel}
                    onLevel={setPotentialLevel}
                    range={potentialRange}
                    onRange={setPotentialRange}
                    busy={job.busy}
                    onRecalculate={calculatePotential}
                    onClear={() => {
                      save3DSession(source.current, { potential: null });
                      potentialVolumes.current = undefined;
                      setPotentialError('');
                      setPotential(null);
                    }}
                  />
                </>
              )}
            </>
          ) : (
            <>
              <h2>{ui('Molekülorbitale', 'Molecular orbitals')}</h2>
              {!manifest ? (
                <>
                  <p>
                    {ui(
                      'Ein Orbital beschreibt die räumliche Wellenfunktion eines Elektrons im gesamten Molekül.',
                      'An orbital describes the spatial wave function of an electron in the whole molecule.',
                    )}
                  </p>
                  <Action primary icon={Play} onClick={calculateMO} disabled={job.busy || !model}>
                    {ui('Lokal auf der CPU berechnen', 'Calculate locally on CPU')}
                  </Action>
                </>
              ) : (
                <>
                  <p className="hint method-label">
                    {manifest.method}
                    {localized ? ' · Pipek–Mezey' : ''}
                  </p>
                  {localized && (
                    <p className="hint">
                      {ui(
                        'Besetzte Orbitale wurden unter Erhalt der Elektronendichte lokalisiert. Die Atombeiträge helfen bei ' +
                          'der Interpretation von Bindungen und freien Paaren. Es gibt hier keine kanonischen HOMO-/LUMO-Eigenenergien.',
                        'Occupied orbitals were localised while keeping the electron density. The atom contributions help to ' +
                          'interpret bonds and lone pairs. There are no canonical HOMO/LUMO energies here.',
                      )}
                    </p>
                  )}
                  {manifest.basisRemark && <p className="hint basis-remark">{manifest.basisRemark}</p>}
                  <OrbitalCard
                    manifest={manifest}
                    orbitals={orbitals}
                    current={index}
                    selection={selection}
                    atomName={atomName}
                    busy={job.busy}
                    onRecalculate={() => calculateMO()}
                    pairWanted={pairWanted}
                    onPair={showPair}
                    pair={shownPair}
                    onShowOrbital={i => {
                      setLevelsView('mo');
                      selectOrbital(i);
                    }}
                  />
                  <h4 className="orbital-section">{ui('Darstellung', 'Display')}</h4>
                  <Field label={ui('Orbitalansicht', 'Orbital display')}>
                    <select value={moView} onChange={e => setMoView(e.target.value)}>
                      <option value="phase">
                        {ui('Phasenflächen · Blau / Orange', 'Phase surfaces · blue / orange')}
                      </option>
                      <option value="cloud">{ui('Phasenwolke · Volumen', 'Phase cloud · volume')}</option>
                      <option value="density">
                        {ui('Orbitaldichte |ψ|² · eine Farbe', 'Orbital density |ψ|² · one colour')}
                      </option>
                    </select>
                  </Field>
                  {moView === 'density' ? (
                    <p className="hint">
                      |ψ|² zeigt die Aufenthaltsdichte dieses Orbitals, ohne Vorzeichen. Es ist keine
                      Gesamt-Elektronendichte.
                    </p>
                  ) : (
                    <>
                      <div className="phase-legend">
                        <span>{ui('Blau: ψ positiv', 'Blue: ψ positive')}</span>
                        <span>{ui('Orange: ψ negativ', 'Orange: ψ negative')}</span>
                      </div>
                      <p className="hint">
                        {ui(
                          'Die Farben zeigen das Vorzeichen der Wellenfunktion, keine Ladung. Je nach Orbital ist nur eine Phase sichtbar.',
                          'The colours show the sign of the wave function, not charge. Depending on the orbital, only one phase may be visible.',
                        )}
                      </p>
                    </>
                  )}
                  <label className="check">
                    <input type="checkbox" checked={showNodes} onChange={e => setShowNodes(e.target.checked)} />
                    {ui('Knotenflächen zeigen (ψ = 0)', 'Show nodal surfaces (ψ = 0)')}
                  </label>
                  {showNodes && (
                    <p className="hint">
                      {ui(
                        'Grau: Flächen zwischen den Lappen, auf denen ψ das Vorzeichen wechselt. Ein Knoten zwischen zwei ' +
                          'Atomen macht das Orbital dort antibindend; höhere Orbitale haben meist mehr Knoten. Bei ' +
                          'π-Orbitalen ist auch die Molekülebene ein Knoten; sie wird nicht eingezeichnet.',
                        'Grey: surfaces where ψ changes sign. Higher orbitals usually have more nodes; a node between ' +
                          'two atoms makes the orbital antibonding there.',
                      )}
                    </p>
                  )}
                  <Field label={ui('Zweites Orbital zum Vergleich', 'Second orbital to compare')}>
                    <select
                      aria-label={ui('Zweites Orbital zum Vergleich', 'Second orbital to compare')}
                      value={compareIndex}
                      disabled={job.busy || moView === 'cloud'}
                      onChange={e => compareWith(Number(e.target.value))}
                    >
                      <option value={-1}>{ui('Keins', 'None')}</option>
                      {(localized ? orbitals.map((r: any) => [r.index]) : ladderLevels(orbitals, homo, index).reverse())
                        .flat()
                        .filter((i: number) => i !== index)
                        .map((i: number) => (
                          <option key={i} value={i}>
                            {localized ? orbitals[i].displayLabel : U.label(i, homo)}
                            {orbitals[i].name ? ' · ' + orbitals[i].name : ''}
                          </option>
                        ))}
                    </select>
                  </Field>
                  {moView === 'cloud' ? (
                    <p className="hint">
                      {ui(
                        'Der Vergleich geht mit Phasenflächen oder Orbitaldichte; zwei Wolken ineinander sind nicht zu ' +
                          'unterscheiden.',
                        'Comparing works with phase surfaces or density; two clouds in one another cannot be told apart.',
                      )}
                    </p>
                  ) : (
                    compareSurface &&
                    compareIndex >= 0 &&
                    compareIndex !== index && (
                      <div className="phase-legend compare">
                        <span>{ui('Gitter grün: ψ positiv', 'Green mesh: ψ positive')}</span>
                        <span>{ui('Gitter violett: ψ negativ', 'Violet mesh: ψ negative')}</span>
                      </div>
                    )
                  )}
                  {moView === 'cloud' && !volumeSupported && (
                    <p className="warning">
                      {ui(
                        'Volumenanzeige wird auf diesem Gerät nicht unterstützt. Es werden Phasenflächen gezeigt.',
                        'Volume display is not supported on this device. Phase surfaces are shown instead.',
                      )}
                    </p>
                  )}
                  <Field label={ui('Flächengröße', 'Surface size')}>
                    <select
                      value={enclosure}
                      onChange={e => {
                        const value = e.target.value;
                        setEnclosure(value);
                        const choice = surface?.enclosures?.find(
                          (c: any) => Math.abs(c.probability - Number(value)) < 0.001,
                        );
                        if (choice) setLevel(choice.isovalue);
                      }}
                    >
                      {[0.8, 0.85, 0.9, 0.95].map(f => (
                        <option
                          key={f}
                          value={String(f)}
                          disabled={!surface?.enclosures?.some((e: any) => Math.abs(e.probability - f) < 0.001)}
                        >
                          {ui('Etwa ', 'About ')}
                          {Math.round(f * 100)} {ui('% von |ψ|²', '% of |ψ|²')}
                        </option>
                      ))}
                      <option value="manual">{ui('Eigener Isowert', 'Custom isovalue')}</option>
                    </select>
                  </Field>
                  {surface && !surface.probabilityReliable && (
                    <p className="warning">
                      {ui(
                        'Das Gitter erlaubt keine zuverlässige Prozentfläche. Einen eigenen Isowert verwenden.',
                        'The grid does not allow a reliable percentage surface. Use your own isovalue.',
                      )}
                    </p>
                  )}
                  {enclosure === 'manual' && (
                    <Field label={'Isowert ψ: ' + level.toFixed(4)}>
                      <input
                        aria-label={ui('Isowert des Orbitals', 'Orbital isovalue')}
                        type="range"
                        min={0.001}
                        max={Math.max(0.2, level * 1.5)}
                        step={0.001}
                        value={level}
                        onChange={e => setLevel(Number(e.target.value))}
                      />
                    </Field>
                  )}
                </>
              )}
            </>
          )}
          {tab === 'orbitals' && (
            // Orbital display above (in the orbital section), then the model, rarely needed settings, the basis.
            <>
              <h4 className="orbital-section">{ui('Modell', 'Model')}</h4>
              {modelOptions}
              {manifest && orbitalAdvanced}
              {qualityOptions}
            </>
          )}
          {model && (
            <details className="model-method">
              <summary>{ui('Geometrie und Rechenverfahren', 'Geometry and method')}</summary>
              <p className="hint">
                {model.method}: {model.note}
              </p>
              {tab !== 'model' && (
                <p className="hint">
                  {manifest?.method || potential?.method || ui('RHF nach gewählter Basis', 'RHF with the chosen basis')}
                  {ui(
                    ' an dieser Konformergeometrie, ohne HF-Geometrieoptimierung.',
                    ' at this conformer geometry, without HF geometry optimisation.',
                  )}{' '}
                  {tab === 'potential'
                    ? ui(
                        'Geschlossene Schalen und einfache Dublett-Radikale. Bis 96 Atome und 384 Basisfunktionen.',
                        'Closed shells and simple doublet radicals. Up to 96 atoms and 384 basis functions.',
                      )
                    : ui(
                        'Geschlossene Schalen. Bis 96 Atome und 256 Basisfunktionen.',
                        'Closed shells. Up to 96 atoms and 256 basis functions.',
                      )}
                </p>
              )}
            </details>
          )}
        </aside>
      </div>
    </>
  );
}
