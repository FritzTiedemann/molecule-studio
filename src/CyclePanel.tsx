import { label as ui } from './app-language';
import React, { useState } from 'react';
import { store } from './store';
import { clone, fullSVG, uid } from './core';
import { Action, Field } from './App';
import type { PanelProps } from './ToolPanels';
import './vendor/cycle-layout.js';

export function CyclePanel(p: PanelProps) {
  const available = [
    ...store.project.molecules.map(m => ({ key: 'library:' + m.id, name: m.name, graph: m.graph })),
    ...(store.reaction?.objects
      .filter(o => o.kind === 'molecule')
      .map(o => ({ key: 'schema:' + o.id, name: o.name || 'Schemakomponente', graph: o.graph })) || []),
  ];
  const [rows, setRows] = useState<any[]>(
    () =>
      store.reaction?.objects
        .filter(o => o.kind === 'molecule' && store.state.selection.objects.includes(o.id))
        .map(o => ({ name: o.name, graph: clone(o.graph) })) || [],
  );
  const automatic = p.data?.mechanism || store.reaction?.mechanism?.cycleData;
  const [scene, setScene] = useState<any>(store.reaction?.mechanism?.mode === 'cycle' ? clone(store.reaction) : null),
    [zoom, setZoom] = useState(1),
    [step, setStep] = useState(-1);
  const build = () => {
    try {
      setScene((window as any).StudioCycle.build(automatic, rows));
      setStep(-1);
    } catch (e) {
      p.onError(e);
    }
  };
  const move = (i: number, d: number) => {
    const next = [...rows];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setRows(next);
    setScene(null);
  };
  const detail =
    automatic && step >= 0
      ? (window as any).MechanismUI.scene(automatic, { view: step, numbers: false, polarity: false })
      : null;
  const save = (withSteps = false) => {
    try {
      const overview = clone(scene),
        scenes = [overview];
      if (withSteps)
        for (let i = 0; i < automatic.steps.length; i++) {
          const r = (window as any).MechanismUI.instantiate(
            (window as any).MechanismUI.scene(automatic, { view: i, numbers: false }),
          );
          r.name = i + 1 + '. ' + automatic.steps[i].label;
          r.mechanism.electronValidation = automatic.steps[i].electronValidation;
          scenes.push(r);
        }
      const folder = withSteps ? uid() : store.reaction?.folderId;
      store.change(
        withSteps ? 'Zyklus und Elementarschritte speichern' : 'Katalysezyklus speichern',
        () => {
          if (withSteps)
            (window as any).StudioLibrary.createFolder(
              store.project,
              (automatic.label || 'Reaktion') + ' · Mechanismus',
              folder,
            );
          for (const r of scenes) {
            r.id = uid();
            if (folder) r.folderId = folder;
            store.project.reactions.push(r);
          }
        },
        false,
      );
      store.select('schema', overview.id);
      p.onClose();
    } catch (e) {
      p.onError(e);
    }
  };
  return (
    <div className="cycle-panel">
      <p className="hint">
        {automatic
          ? ui(
              'Die Übersicht zeigt die organischen Zwischenstufen; weitere Partner und Katalysatorzustände stehen als ' +
                'Summenformeln daneben. Elektronenpfeile und vollständige Einzelreaktionen stehen unter „Elementarschritt“.',
              'The overview shows the organic intermediates; further partners and catalyst states are shown beside them ' +
                'as molecular formulas. Electron arrows and complete individual reactions are under “Elementary step”.',
            )
          : ui(
              'Zustände aus Bibliothek oder Schema hinzufügen. Strukturen und Pfeile bleiben anschließend frei bearbeitbar.',
              'Add states from the library or the scheme. Structures and arrows remain freely editable afterwards.',
            )}
      </p>
      {!automatic && (
        <>
          <select
            aria-label={ui('Zustand hinzufügen', 'Add state')}
            value=""
            onChange={e => {
              const m = available.find(m => m.key === e.target.value);
              if (m) {
                setRows([...rows, { name: m.name, graph: clone(m.graph) }]);
                setScene(null);
              }
            }}
          >
            <option value="">{ui('Molekül als Zustand hinzufügen …', 'Add molecule as state …')}</option>
            {available.map(m => (
              <option key={m.key} value={m.key}>
                {m.name}
                {m.key.startsWith('schema:') ? ui(' · aktuelles Schema', ' · current scheme') : ''}
              </option>
            ))}
          </select>
          {rows.map((r, i) => (
            <div className="cycle-row" key={i}>
              <span>{i + 1}</span>
              <input
                aria-label={'Zustandsname ' + (i + 1)}
                value={r.label ?? r.name}
                onChange={e => {
                  setRows(rows.map((v, j) => (j === i ? { ...v, label: e.target.value } : v)));
                  setScene(null);
                }}
              />
              <button
                aria-label={ui('Zustand ', 'State ') + (i + 1) + ui(' nach vorn', ' up')}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                aria-label={ui('Zustand ', 'State ') + (i + 1) + ui(' nach hinten', ' down')}
                disabled={i === rows.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                onClick={() => {
                  setRows(rows.filter((_, j) => j !== i));
                  setScene(null);
                }}
              >
                {ui('Entfernen', 'Remove')}
              </button>
            </div>
          ))}
        </>
      )}
      {(!scene || !automatic) && (
        <Action primary disabled={!automatic && (rows.length < 2 || rows.length > 18)} onClick={build}>
          {automatic
            ? ui('Katalysezyklus erstellen', 'Create catalytic cycle')
            : ui('Eigenen Zyklus anordnen', 'Arrange custom cycle')}
        </Action>
      )}
      {!automatic && rows.length < 2 && (
        <p className="hint">{ui('Mindestens zwei Zustände hinzufügen.', 'Add at least two states.')}</p>
      )}
      {scene && (
        <>
          <div className="cycle-controls">
            {automatic && (
              <Field label={ui('Ansicht', 'View')}>
                <select
                  aria-label={ui('Zyklusansicht', 'Cycle view')}
                  value={step}
                  onChange={e => setStep(Number(e.target.value))}
                >
                  <option value={-1}>{ui('Zyklusübersicht', 'Cycle overview')}</option>
                  {automatic.steps.map((s: any, i: number) => (
                    <option key={i} value={i}>
                      {ui('Elementarschritt', 'Elementary step')} {i + 1} · {s.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <label>
              {ui('Ansichtsgröße', 'View size')}
              <input
                aria-label={ui('Ansichtsgröße', 'View size')}
                type="range"
                min={1}
                max={3}
                step={0.25}
                value={zoom}
                onChange={e => setZoom(Number(e.target.value))}
              />
            </label>
            <button onClick={() => setZoom(1)}>{ui('Einpassen', 'Fit to view')}</button>
          </div>
          <div className="cycle-scroll">
            <div
              style={{ width: zoom * 100 + '%', height: (step >= 0 ? 480 : 660) * zoom }}
              dangerouslySetInnerHTML={{
                __html: fullSVG(detail || scene, store.state.document.settings, 1100, step >= 0 ? 490 : 850),
              }}
            />
          </div>
          {automatic && step < 0 && (
            <div
              className="cycle-step-links"
              aria-label={ui('Elementarschritte im Zyklus', 'Elementary steps in the cycle')}
            >
              {automatic.steps.map((s: any, i: number) => (
                <button key={i} onClick={() => setStep(i)}>
                  {i + 1}. {s.label}
                </button>
              ))}
            </div>
          )}
          <p className="hint">
            {ui(
              'Der Umlauf beginnt nach Produktabgabe mit neuen Edukten. Die Übersicht ist keine Rückreaktion des vollständigen Gemisches.',
              'The cycle starts again with new starting materials after the product is released. The overview is not a back-reaction of the complete mixture.',
            )}
            {!automatic
              ? ui(
                  ' Ein eigener Entwurf ist nicht chemisch geprüft.',
                  ' A draft of your own is not chemically checked.',
                )
              : ''}
          </p>
          <div className="button-row">
            <Action onClick={() => save()}>
              {ui('Als bearbeitbares Schema speichern', 'Save as editable scheme')}
            </Action>
            {automatic && (
              <Action primary onClick={() => save(true)}>
                {ui('Zyklus und Einzelschritte speichern', 'Save cycle and individual steps')}
              </Action>
            )}
          </div>
        </>
      )}
    </div>
  );
}
