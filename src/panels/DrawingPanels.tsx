// Small dialogs about the drawing: oxidation states, abbreviations, text and conditions, geometry.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { label as ui } from '../app-language';
import { StudioSwitch } from '../StudioSwitch';
import { label } from '../app-language';
import { useEffect, useState } from 'react';
import { store } from '../store';
import { clone, ChemDraw, StudioGeometry, StudioPresentation, StudioJoints, StudioFlow, uid } from '../core';
import { Action, Field } from '../App';
import type { Graph } from '../types';
import { useJob, Busy } from './shared';
import type { PanelProps } from './shared';

export function OxidationPanel(p: PanelProps) {
  const job = useJob(p.onError),
    [showCarbon, setShowCarbon] = useState(store.graph?.presentation?.oxidation?.showCarbons ?? true);
  const apply = async () => {
    const input = store.graph;
    if (!input?.atoms.length) return;
    const result = await job.run('oxidationNumbers', { graph: clone(input) });
    if (!result) return;
    const g = clone(store.graph!);
    g.presentation ??= {};
    g.presentation.oxidation = {
      visible: true,
      showCarbons: showCarbon,
      labels: g.presentation.oxidation?.labels,
      stamp: (window as any).StudioAnnotations.stamp(g),
      values: Object.fromEntries(result.atoms.map((a: any) => [a.id, a.value])),
      hydrogens: Object.fromEntries(result.atoms.map((a: any) => [a.id, a.hydrogenValues || []])),
    };
    store.replaceGraph(g, label('Oxidationszahlen anzeigen', 'Show oxidation states'), false);
    p.onClose();
  };
  const hide = () => {
    const g = clone(store.graph!);
    if (!g.presentation?.oxidation) return;
    g.presentation.oxidation.visible = false;
    store.replaceGraph(g, label('Oxidationszahlen ausblenden', 'Hide oxidation states'), false);
    p.onClose();
  };
  return (
    <>
      <p>
        {label(
          'Römische Oxidationszahlen stehen über den sichtbaren Atomsymbolen und werden mit der Zeichnung exportiert. Implizite H fließen in die Berechnung ein.',
          'Roman oxidation states appear above visible atom labels and are exported with the drawing. The calculation includes implicit hydrogen.',
        )}
      </p>
      <p className="hint">
        {label(
          'Mit dem Auswahlwerkzeug kannst du Zahlen ziehen. Ein Rechtsklick auf das Atom öffnet die Anzeigeoptionen, ein Rechtsklick auf die Zahl die Skalierung.',
          'Drag numbers with the selection tool. Right-click an atom for visibility options or its number to change the size.',
        )}
      </p>
      <StudioSwitch
        label={label('C-Symbole für die Zuordnung anzeigen', 'Show carbon labels for oxidation states')}
        on={showCarbon}
        onChange={setShowCarbon}
        showLabel
      />
      <div className="button-row">
        <Action primary disabled={job.busy || !store.graph?.atoms.length} onClick={apply}>
          {label('Berechnen und anzeigen', 'Calculate and show')}
        </Action>
        <button disabled={!store.graph?.presentation?.oxidation?.visible} onClick={hide}>
          {label('Zahlen ausblenden', 'Hide numbers')}
        </button>
      </div>
      <Busy job={job} />
    </>
  );
}

export function AbbreviationsPanel(p: PanelProps) {
  const job = useJob(p.onError);
  useEffect(() => {
    job.run('abbreviations', { graph: clone(store.graph), atoms: store.state.selection.atoms });
  }, []);
  return (
    <>
      <p>
        {ui(
          'Kurzgruppen ändern die Darstellung. Die zugrunde liegenden Atome bleiben erhalten.',
          'Abbreviations change the display. The underlying atoms are kept.',
        )}
      </p>
      <Busy job={job} />
      <div className="button-row">
        {job.result?.groups?.map((group: any, i: number) => (
          <button
            key={i}
            onClick={() => {
              const g = clone(store.graph!);
              g.presentation ??= {};
              g.presentation.groups ??= [];
              const item = { ...group, id: uid() };
              item.stamp = StudioPresentation.groupStamp(g, item);
              g.presentation.groups.push(item);
              store.replaceGraph(g, 'Kurzgruppe einklappen', false);
              p.onClose();
            }}
          >
            {group.label} · {group.atoms.length} {ui('Atome einklappen', 'atoms, collapse')}
          </button>
        ))}
      </div>
      <button
        onClick={() => {
          const g = clone(store.graph!);
          if (g.presentation) g.presentation.groups = [];
          store.replaceGraph(g, 'Kurzgruppen aufklappen', false);
          p.onClose();
        }}
      >
        {ui('Alle Kurzgruppen aufklappen', 'Expand all abbreviations')}
      </button>
    </>
  );
}

export function TextPanel(p: PanelProps) {
  const [text, setText] = useState(p.data?.text || ''),
    [below, setBelow] = useState(p.data?.below || '');
  return (
    <div className="narrow-panel">
      <Field label={ui('Text / Bedingung oben', 'Text / condition above')}>
        <input autoFocus value={text} onChange={e => setText(e.target.value)} />
      </Field>
      {p.data?.x2 !== undefined && (
        <Field label={ui('Bedingung unten', 'Condition below')}>
          <input value={below} onChange={e => setBelow(e.target.value)} />
        </Field>
      )}
      <Action
        primary
        onClick={() => {
          const r = clone(store.reaction!);
          if (p.data?.id) {
            const o = r.objects.find(o => o.id === p.data.id)!;
            o.text = text;
            o.below = below;
            StudioJoints.reflow(r, o);
          } else
            r.objects.push({
              id: uid(),
              kind: 'symbol',
              type: 'text',
              x: p.data?.x || 0,
              y: p.data?.y || 0,
              text,
              size: 18,
            });
          StudioFlow.sync(r);
          store.replaceReaction(r, 'Text bearbeiten');
          p.onClose();
        }}
      >
        {ui('Übernehmen', 'Apply')}
      </Action>
    </div>
  );
}

export function GeometryPanel(p: PanelProps) {
  const g = store.graph!,
    sel = store.state.selection,
    edge = sel.bonds.length === 1 ? g.bonds.find(b => b.id === sel.bonds[0]) : null,
    at = (id: string) => g.atoms.find(a => a.id === id)!;
  const triple = !edge && sel.atoms.length === 3 ? sel.atoms : [],
    affected = edge
      ? [edge]
      : triple.length
        ? g.bonds.filter(b =>
            [triple[0], triple[2]].some(id => [b.a, b.b].includes(id) && [b.a, b.b].includes(triple[1])),
          )
        : [];
  const direction = (id: string, z: string) => (Math.atan2(at(z).y - at(id).y, at(z).x - at(id).x) * 180) / Math.PI;
  const [length, setLength] = useState(
      edge ? +Math.hypot(at(edge.a).x - at(edge.b).x, at(edge.a).y - at(edge.b).y).toFixed(2) : store.state.length,
    ),
    [angle, setAngle] = useState(
      edge
        ? +direction(edge.a, edge.b).toFixed(2)
        : triple.length
          ? +Math.abs(((direction(triple[1], triple[0]) - direction(triple[1], triple[2]) + 540) % 360) - 180).toFixed(
              2,
            )
          : 120,
    ),
    [degrees, setDegrees] = useState(30),
    [lock, setLock] = useState(!!affected.length && affected.every(b => b.layoutLocked));
  const apply = (fn: (v: Graph) => void, label: string, protect = true) => {
    try {
      const v = clone(g);
      fn(v);
      if (protect) for (const b of v.bonds) if (affected.some(e => e.id === b.id)) b.layoutLocked = lock;
      store.replaceGraph(v, label, false);
      p.onClose();
    } catch (e) {
      p.onError(e);
    }
  };
  return (
    <div className="narrow-panel">
      <p>
        {edge
          ? ui('Ausgewählte Bindung', 'Selected bond')
          : affected.length === 2
            ? ui('Valenzwinkel · zweites Atom als Scheitel', 'Bond angle · second atom as vertex')
            : ui(
                'Eine Bindung oder drei verbundene Atome mit Strg auswählen.',
                'Select a bond or three connected atoms with Ctrl.',
              )}
      </p>
      {(edge || affected.length === 2) && (
        <>
          <label className="check">
            <input type="checkbox" checked={lock} onChange={e => setLock(e.target.checked)} />
            {ui('Beim automatischen Anordnen schützen', 'Protect during automatic layout')}
          </label>
          <small>
            {ui(
              'Erhält Länge, Richtung und Keildarstellung der gewählten Bindungen.',
              'Keeps length, direction and wedge display of the selected bonds.',
            )}
          </small>
          <button onClick={() => apply(() => {}, 'Geometrieschutz ändern')}>
            {ui('Schutz übernehmen', 'Apply geometry lock')}
          </button>
          {edge && (
            <>
              <Field label={ui('Länge in Zeicheneinheiten', 'Length in drawing units')}>
                <input
                  type="number"
                  min={10}
                  max={300}
                  step="any"
                  value={length}
                  onChange={e => setLength(e.target.valueAsNumber)}
                />
              </Field>
              <button
                onClick={() =>
                  apply(
                    v => StudioGeometry.setLength(v, edge.id, length),
                    ui('Bindungslänge setzen', 'Set bond length'),
                  )
                }
              >
                {ui('Bindungslänge setzen', 'Set bond length')}
              </button>
            </>
          )}
          <Field
            label={
              edge
                ? ui('Richtungswinkel in Grad', 'Direction angle in degrees')
                : ui('Valenzwinkel in Grad', 'Bond angle in degrees')
            }
          >
            <input type="number" value={angle} step="any" onChange={e => setAngle(e.target.valueAsNumber)} />
          </Field>
          <button
            onClick={() =>
              apply(v => {
                if (!Number.isFinite(angle) || Math.abs(angle) > 360)
                  throw Error(ui('Gültigen Winkel eingeben.', 'Enter a valid angle.'));
                if (edge) ChemDraw.setBondAngle(v, edge.id, angle);
                else ChemDraw.setValenceAngle(v, triple, angle);
              }, 'Winkel ändern')
            }
          >
            {ui('Gewählten Winkel setzen', 'Set selected angle')}
          </button>
        </>
      )}
      <details>
        <summary>{ui('Gesamte Zeichnung', 'Whole drawing')}</summary>
        <Field label={ui('Drehwinkel in Grad', 'Rotation in degrees')}>
          <input type="number" value={degrees} onChange={e => setDegrees(e.target.valueAsNumber)} />
        </Field>
        <button
          onClick={() =>
            apply(v => StudioGeometry.rotateGraph(v, sel.atoms.length ? sel.atoms : null, degrees), 'Drehen', false)
          }
        >
          {ui('Auswahl / Molekül drehen', 'Rotate selection / molecule')}
        </button>
        <Field label={ui('Einheitliche Bindungslänge', 'Uniform bond length')}>
          <input type="number" value={length} onChange={e => setLength(e.target.valueAsNumber)} />
        </Field>
        <button
          onClick={() =>
            apply(
              v => Object.assign(v, StudioGeometry.normalizeLengths(v, length)),
              ui('Nur Längen angleichen', 'Equalise lengths only'),
              false,
            )
          }
        >
          {ui('Nur Längen angleichen', 'Equalise lengths only')}
        </button>
      </details>
    </div>
  );
}
