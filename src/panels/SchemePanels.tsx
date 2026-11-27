// Reaction schemes: stoichiometric coefficient, role of a structure, balance, atom mapping and layouts.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { ReactionRole } from '../ReactionRole';
import { label as ui } from '../app-language';
import { appLanguage } from '../app-language';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { store } from '../store';
import { clone, uid, sceneBounds } from '../core';
import { Action, Field } from '../App';
import { useJob, Busy, sceneItems } from './shared';
import type { PanelProps } from './shared';

export function CoefficientPanel(p: PanelProps) {
  const reaction = store.reaction,
    selected = store.state.selection.objects;
  const row = reaction?.objects.find(o => o.graph && selected.length === 1 && selected.includes(o.id));
  const [input, setInput] = useState(String(row?.coefficient ?? 1));
  const coefficient = Number(input.replace(',', '.'));
  const valid =
    /^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(input.trim()) &&
    Number.isFinite(coefficient) &&
    coefficient > 0 &&
    coefficient <= 1000000;
  return (
    <form
      className="narrow-panel"
      onSubmit={e => {
        e.preventDefault();
        if (!row || !valid || store.state.readonly) return;
        try {
          if (coefficient !== (row.coefficient ?? 1))
            store.change(
              'Stöchiometrie ändern',
              () => {
                const target = store.reaction?.objects.find(o => o.id === row.id);
                if (target) target.coefficient = coefficient;
              },
              false,
            );
          p.onClose();
        } catch (error) {
          p.onError(error);
        }
      }}
    >
      <p>{row?.name || ui('Wähle eine Struktur im Schema.', 'Select a structure in the scheme.')}</p>
      {row && (
        <>
          <Field label={ui('Koeffizient', 'Coefficient')}>
            <input autoFocus inputMode="decimal" value={input} onChange={e => setInput(e.target.value)} />
          </Field>
          <p className="hint">
            {ui('Bei 1 erscheint keine Zahl in der Zeichnung.', 'A coefficient of 1 is omitted from the drawing.')}
          </p>
          <button type="submit" className="primary" disabled={!valid || store.state.readonly}>
            {ui('Anwenden', 'Apply')}
          </button>
        </>
      )}
    </form>
  );
}

export function SchemaRolePanel() {
  const s = useSyncExternalStore(store.subscribe, store.snapshot),
    row = store.reaction?.objects.find(o => o.graph && s.selection.objects.includes(o.id));
  if (!row) return <p>{ui('Wähle eine Struktur im Schema aus.', 'Select a structure in the scheme.')}</p>;
  return <ReactionRole row={row} />;
}

export function BalancePanel(p: PanelProps) {
  const job = useJob(p.onError, false, undefined, 'balance');
  return (
    <>
      <p>
        {ui(
          'Die Bilanz verwendet Rollen, Faktoren, Isotope, alle H-Atome und die formalen Gesamtladungen.',
          'The check uses reaction roles, coefficients, isotopes, all hydrogens and formal charges.',
        )}
      </p>
      <Action
        primary
        onClick={() => job.run('checkReaction', { items: sceneItems() })}
        disabled={job.busy || !sceneItems().length}
      >
        {ui('Bilanz prüfen', 'Check balance')}
      </Action>
      <Busy job={job} />
      {job.result && (
        <div className="result-card">
          <h2>
            {job.result.balanced
              ? ui('Atom- und Ladungsbilanz ausgeglichen', 'Atoms and charge are balanced')
              : ui('Bilanz noch nicht ausgeglichen', 'Reaction is unbalanced')}
          </h2>
          <table>
            <thead>
              <tr>
                <th>{ui('Element / Isotop', 'Element / isotope')}</th>
                <th>{ui('Edukte', 'Reactants')}</th>
                <th>{ui('Produkte', 'Products')}</th>
                <th>{ui('Differenz', 'Difference')}</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(job.result.differences)
                .sort()
                .map(el => (
                  <tr key={el}>
                    <td>{el}</td>
                    <td>{job.result.totals.reactant[el] || 0}</td>
                    <td>{job.result.totals.product[el] || 0}</td>
                    <td>{job.result.differences[el]}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p>
            {ui('Ladungsdifferenz:', 'Charge difference:')} {job.result.chargeDifference}
          </p>
        </div>
      )}
    </>
  );
}

export function MappingPanel(p: PanelProps) {
  const job = useJob(p.onError, false, undefined, 'mapping'),
    [mark, setMark] = useState(false),
    [applied, setApplied] = useState(false),
    [previewVisible, setPreviewVisible] = useState(store.reaction?.showAtomMaps !== false);
  useEffect(() => {
    const matched =
      !!job.result?.assignments?.length &&
      !!store.reaction?.mapping &&
      job.result.assignments.every(
        (a: any) =>
          store.reaction?.objects.find(o => o.id === a.object)?.graph?.atoms.find(q => q.id === a.atom)?.atomMap ===
          a.number,
      );
    setApplied(matched);
    if (matched) setPreviewVisible(!!store.reaction?.showAtomMaps);
  }, [job.result]);
  useEffect(() => {
    if (!job.result || applied) {
      window.dispatchEvent(new CustomEvent('studio-analysis-preview', { detail: null }));
      return;
    }
    const preview = clone(store.reaction);
    if (!preview) return;
    for (const a of job.result.assignments || []) {
      const atom = preview.objects.find(o => o.id === a.object)?.graph?.atoms.find(atom => atom.id === a.atom);
      if (atom) atom.atomMap = a.number;
    }
    preview.showAtomMaps = previewVisible;
    window.dispatchEvent(new CustomEvent('studio-analysis-preview', { detail: preview }));
    return () => {
      window.dispatchEvent(new CustomEvent('studio-analysis-preview', { detail: null }));
    };
  }, [job.result, applied, previewVisible]);
  useEffect(() => {
    if (
      applied &&
      job.result &&
      !job.result.assignments?.every(
        (a: any) =>
          store.reaction?.objects.find(o => o.id === a.object)?.graph?.atoms.find(q => q.id === a.atom)?.atomMap ===
          a.number,
      )
    ) {
      setApplied(false);
      job.setResult(null);
    }
  }, [store.state.revision, applied, job.result]);
  const visible = job.result && !applied ? previewVisible : !!store.reaction?.showAtomMaps;
  const canClear = !store.state.readonly && !!store.reaction?.objects.some(o => o.graph?.atoms.some(a => a.atomMap));
  const clear = () => {
    if (!canClear || !store.reaction) return;
    const scene = clone(store.reaction);
    for (const { graph } of scene.objects) {
      if (!graph) continue;
      for (const atom of graph.atoms) delete atom.atomMap;
      for (const bond of graph.bonds)
        if (bond.highlightSource === 'mapping') {
          delete bond.highlightSource;
          delete bond.highlightColor;
        }
    }
    delete scene.mapping;
    scene.showAtomMaps = false;
    job.cancel();
    job.setResult(null);
    setApplied(false);
    setPreviewVisible(false);
    store.replaceReaction(scene, ui('Atomzuordnung löschen', 'Clear atom mapping'), false);
  };
  const apply = (result: any) => {
    const r = clone(store.reaction!);
    for (const a of result.assignments || []) {
      const atom = r.objects.find(o => o.id === a.object)?.graph?.atoms.find(atom => atom.id === a.atom);
      if (atom) atom.atomMap = a.number;
    }
    if (mark)
      for (const change of result.changes || [])
        for (const [side, color] of [
          ['before', '#c73842'],
          ['after', '#168568'],
        ] as const) {
          const ref = change[side];
          const edge = ref && r.objects.find(o => o.id === ref.object)?.graph?.bonds.find(b => b.id === ref.bond);
          if (edge && (!edge.highlightColor || edge.highlightSource === 'mapping')) {
            edge.highlightColor = color;
            edge.highlightSource = 'mapping';
          }
        }
    r.showAtomMaps = previewVisible;
    r.mapping = { complete: result.complete, valid: result.valid, note: result.note };
    store.replaceReaction(r, 'Atomzuordnung übernehmen');
    setApplied(true);
    p.onNotice(
      ui(
        'Zuordnung übernommen. Sie belegt keinen Reaktionsmechanismus.',
        'Mapping applied. It does not prove a reaction mechanism.',
      ),
    );
  };
  return (
    <>
      <p>
        {ui(
          'Zuordnung nach Element, Isotop und möglichst vielen erhaltenen Bindungen. Manuelle Nummern bleiben als Vorgaben erhalten.',
          'Mapping by element, isotope and as many kept bonds as possible. Manual numbers are kept as constraints.',
        )}
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={visible}
          onChange={e => {
            const value = e.target.checked;
            setPreviewVisible(value);
            store.change(
              'Atomnummern ' + (value ? 'anzeigen' : 'ausblenden'),
              () => {
                if (store.reaction) store.reaction.showAtomMaps = value;
              },
              false,
            );
          }}
        />
        {ui('Atomnummern anzeigen', 'Show atom numbers')}
      </label>
      <p className="hint">
        {ui(
          'Ausblenden erhält sämtliche Zuordnungen und ändert die Reaktion nicht.',
          'Hiding keeps all mappings and does not change the reaction.',
        )}
      </p>
      <div className="button-row">
        <Action
          disabled={store.state.readonly || !sceneItems().length}
          title={ui(
            'Werkzeug Atomzuordnung: von einem Atom der Edukte zum passenden Atom der Produkte ziehen',
            'Atom map tool: drag from a reactant atom to the matching product atom',
          )}
          onClick={() => {
            p.onClose();
            p.octet?.current?.run('studio_tool_map');
          }}
        >
          {ui('Von Hand zuordnen', 'Map by hand')}
        </Action>
        <Action
          primary
          disabled={job.busy || !sceneItems().length}
          onClick={() => {
            setPreviewVisible(true);
            job.run('automaticAtomMapping', { items: sceneItems() });
          }}
        >
          {ui('Automatisch zuordnen', 'Map automatically')}
        </Action>
        <Action
          disabled={job.busy || !sceneItems().length}
          onClick={() => job.run('atomMapping', { items: sceneItems() })}
        >
          {ui('Vorhandene Nummern prüfen', 'Check existing numbers')}
        </Action>
        {canClear && <button onClick={clear}>{ui('Zuordnung löschen', 'Clear mapping')}</button>}
      </div>
      <label className="check">
        <input type="checkbox" checked={mark} onChange={e => setMark(e.target.checked)} />
        {ui('Bindungsänderungen zusätzlich farbig markieren', 'Highlight bond changes')}
      </label>
      <p className="hint">
        {ui(
          'Manuell korrigieren: „Von Hand zuordnen“ und auf der Zeichnung von einem Atom der Edukte zum passenden Atom der Produkte ziehen.',
          'To correct by hand: “Map by hand”, then drag on the drawing from a reactant atom to the matching product atom.',
        )}
      </p>
      <Busy job={job} />
      {job.result && (
        <div className="result-card">
          <h2>
            {job.result.valid && job.result.complete
              ? ui('Vollständige formale Zuordnung', 'Complete atom mapping')
              : ui('Zuordnung mit offenen Stellen', 'Incomplete atom mapping')}
          </h2>
          <span className="tag">
            {applied
              ? ui('Zuordnung übernommen', 'Mapping applied')
              : ui('Vorschau · noch nicht übernommen', 'Mapping preview')}
          </span>
          <p>{job.result.note}</p>
          {job.result.errors?.map((e: string, i: number) => (
            <p key={i} className="warning">
              {e}
            </p>
          ))}
          <p>
            {job.result.changes?.length || 0} Bindungsänderungen · {job.result.unmapped?.length || 0} nicht zugeordnete
            Atome
          </p>
          <Action primary disabled={applied} onClick={() => apply(job.result)}>
            {ui('Übernehmen', 'Apply')}
          </Action>
        </div>
      )}
    </>
  );
}

const layoutPresets: {
  name: [string, string];
  arrows: [string, number, number, number, number][];
  pluses?: [number, number][];
}[] = [
  { name: ['Einfache Reaktion', 'Single reaction'], arrows: [['arrow', 0, 0, 150, 0]] },
  { name: ['Zwei Edukte', 'Two reactants'], arrows: [['arrow', 0, 0, 150, 0]], pluses: [[-125, 0]] },
  { name: ['Gleichgewicht', 'Equilibrium'], arrows: [['equilibrium', 0, 0, 150, 0]] },
  { name: [ui('Mesomerie', 'Resonance'), 'Resonance'], arrows: [['resonance', 0, 0, 150, 0]] },
  { name: ['Retrosynthese', 'Retrosynthesis'], arrows: [['retro', 0, 0, 150, 0]] },
  {
    name: ['Zwei Schritte', 'Two steps'],
    arrows: [
      ['arrow', 0, 0, 150, 0],
      ['arrow', 390, 0, 540, 0],
    ],
  },
  {
    name: ['Drei Schritte', 'Three steps'],
    arrows: [
      ['arrow', 0, 0, 150, 0],
      ['arrow', 390, 0, 540, 0],
      ['arrow', 780, 0, 930, 0],
    ],
  },
  {
    name: ['Konkurrierende Wege', 'Competing pathways'],
    arrows: [
      ['arrow', 0, 0, 165, -95],
      ['arrow', 0, 0, 165, 95],
    ],
  },
  {
    name: ['Zusammenlaufende Wege', 'Convergent pathways'],
    arrows: [
      ['arrow', 0, -95, 165, 0],
      ['arrow', 0, 95, 165, 0],
    ],
  },
  { name: ['Zwei Produkte', 'Two products'], arrows: [['arrow', 0, 0, 150, 0]], pluses: [[295, 0]] },
];

export function LayoutPanel(p: PanelProps) {
  const en = appLanguage() === 'en';
  const insert = (preset: (typeof layoutPresets)[number]) => {
    if (!store.reaction) return;
    const r = clone(store.reaction),
      bounds = sceneBounds(r);
    const x0 = r.objects.length ? bounds.x + 150 : 0;
    const minY = Math.min(0, ...preset.arrows.flatMap(a => [a[2], a[4]]));
    const y0 = r.objects.length ? bounds.y + bounds.h + 100 - minY : 0;
    for (const [type, x, y, x2, y2] of preset.arrows)
      r.objects.push({ id: uid(), kind: 'symbol', type, x: x + x0, y: y + y0, x2: x2 + x0, y2: y2 + y0 });
    for (const [x, y] of preset.pluses || [])
      r.objects.push({ id: uid(), kind: 'symbol', type: 'plus', x: x + x0, y: y + y0 });
    store.replaceReaction(r, 'Schema-Layout einsetzen');
    p.onClose();
    requestAnimationFrame(() => window.dispatchEvent(new Event('studio-fit')));
  };
  return (
    <>
      <p>
        {en
          ? 'Add a set of arrows and plus signs below the current drawing.'
          : 'Pfeile und Pluszeichen werden unter der aktuellen Zeichnung eingefügt.'}
      </p>
      <div className="layout-options">
        {layoutPresets.map(preset => (
          <button key={preset.name[1]} onClick={() => insert(preset)}>
            {preset.name[en ? 1 : 0]}
          </button>
        ))}
      </div>
    </>
  );
}
