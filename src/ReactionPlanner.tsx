import { ReactionRole, setSchemaRole } from './ReactionRole';
import { label as ui } from './app-language';
import {
  sourceContext,
  sourceMatches,
  getReactionSession,
  saveReactionSession,
  tasks,
  cancelTask,
  sessionKey,
} from './tasks';
import { useAssistantStatus, assistantPhase } from './AISettings';
import './reaction-planner.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  GitBranch,
  Plus,
  Search,
  Trash2,
  Workflow,
  RotateCw,
} from 'lucide-react';
import { store } from './store';
import { clone, chem, StudioJoints, ChemDraw, fullSVG, StudioFlow, opts, uid } from './core';
import { Busy, useJob } from './ToolPanels';
import type { PanelProps } from './ToolPanels';
import { StructureThumb } from '@studio/octet-editor';
import { studioToOctet, structureOnly, graphFrom } from './octet-exchange';
import type { Graph } from './types';
import { PlannerResults } from './ReactionPlannerResults';

const conditions: any = {
  auto: ui('Offen', 'Unspecified'),
  polar: ui('Polar', 'Polar'),
  radical: ui('Radikalisch', 'Radical'),
  acid: ui('Sauer', 'Acidic'),
  base: ui('Basisch', 'Basic'),
};
function Picture({ row }: { row: any }) {
  return (
    <div
      className="rp-molecule-picture"
      dangerouslySetInnerHTML={{ __html: fullSVG(structureOnly(row.graph), store.state.document.settings, 230, 95) }}
    />
  );
}
function SchemaPicture({ id, graph }: { id: string; graph: Graph }) {
  const settings = store.state.document.settings;
  const { mol } = useMemo(() => studioToOctet(structureOnly(graph), settings), [graph, settings]);
  return (
    <div className="rp-schema-picture" aria-hidden="true">
      <StructureThumb id={'reaction-role:' + id} mol={mol} px={72} documentStyle />
    </div>
  );
}
function Evidence({ c }: { c: any }) {
  return (
    <div className="rp-evidence" aria-label={ui('Prüfstatus', 'Verification status')}>
      {[
        [ui('Vorgaben berücksichtigt', 'Inputs accounted for'), c.mandatory],
        ...(c.catalysis !== undefined ? [[ui('Katalysezyklus geprüft', 'Catalytic cycle checked'), c.catalysis]] : []),
        [ui('Ziel abgeglichen', 'Target matched'), c.target],
        [ui('Bilanz geprüft', 'Balance checked'), c.balance],
        [ui('Pfeile geprüft', 'Electron arrows checked'), c.electrons],
        // Only when the AI took part: a rule-based result has no plausibility of its own (it is not "pending").
        ...(c.plausibility === undefined
          ? []
          : [
              [
                c.plausibility === 'contested'
                  ? ui('KI hat Einwände', 'AI raised concerns')
                  : c.plausibility === 'not-assessed'
                    ? ui('KI-Bewertung offen', 'AI assessment pending')
                    : ui('KI-Plausibilität bewertet', 'Plausibility assessed by AI'),
                c.plausibility === 'model-assessed',
              ],
            ]),
      ].map(([label, ok]) => (
        <span key={String(label)} className={ok ? 'passed' : 'pending'}>
          {ok ? <Check size={13} /> : <span className="rp-dot" />}
          {String(label)}
        </span>
      ))}
    </div>
  );
}

export function ReactionPlanner(p: PanelProps) {
  const context = useRef(sourceContext()),
    cached = useRef(getReactionSession(context.current) || {});

  const assistant = useAssistantStatus(p.onError);
  const [conditionsText, setConditionsText] = useState(cached.current.conditionsText || ''),
    [lookupChoices, setLookupChoices] = useState<any[]>([]);
  const [draft, setItems] = useState<any[]>(() =>
      (cached.current.items || []).filter((row: any) => !store.reaction?.objects.some(o => o.id === row.id)),
    ),
    [condition, setCondition] = useState(cached.current.condition || 'auto'),
    [result, setResult] = useState<any>(cached.current.result || null),
    [choice, setChoice] = useState(cached.current.choice || 0),
    [step, setStep] = useState<number | 'overall'>(cached.current.step ?? 0),
    [figure, setFigure] = useState<any>(null);
  const schemaItems = store.reaction?.objects.filter(row => row.graph?.atoms.length) ?? [];
  const items = [...schemaItems, ...draft];
  const [highlights, setHighlights] = useState(cached.current.highlights !== false),
    [solvent, setSolvent] = useState(cached.current.solvent || ''),
    [temperature, setTemperature] = useState(cached.current.temperature || ''),
    [activation, setActivation] = useState(cached.current.activation || '');
  const [polarity, setPolarity] = useState(cached.current.polarity === true);
  const [stateIndex, setStateIndex] = useState<number | null>(null);
  const [numbers, setNumbers] = useState(false),
    [bend, setBend] = useState(65),
    [input, setInput] = useState(''),
    [inputMode, setInputMode] = useState<'smiles' | 'name'>('name'),
    [library, setLibrary] = useState(false),
    [onlineLookup, setOnlineLookup] = useState(true),
    [thorough, setThorough] = useState(false),
    [modelNote, setModelNote] = useState<any>(null),
    [modelsInstalled, setModelsInstalled] = useState(false),
    [searchKind, setSearchKind] = useState<'rules' | 'assistant' | 'all'>('rules'),
    [loadingExample, setLoadingExample] = useState(false),
    [zoom, setZoom] = useState(1),
    [inserting, setInserting] = useState(false);
  const planner = useJob(p.onError, true, context),
    model = useJob(p.onError),
    lookup = useJob(p.onError),
    ticket = useRef(0),
    source = useRef({ id: store.state.documentId, revision: store.state.revision });
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    saveReactionSession(context.current, {
      polarity,
      items: draft,
      condition,
      conditionsText,
      solvent,
      temperature,
      activation,
      highlights,
      choice,
      step,
    });
  }, [polarity, draft, condition, conditionsText, solvent, temperature, activation, highlights, choice, step]);
  useEffect(() => {
    const update = () => {
      const v = getReactionSession(context.current);
      if (v?.result) {
        setResult(v.result);
        setChoice(v.choice || 0);
        setStep(v.step ?? 0);
      }
    };
    window.addEventListener('studio-reaction-session', update);
    return () => window.removeEventListener('studio-reaction-session', update);
  }, []);

  useEffect(() => {
    if (result) container.current?.closest('.workbench')?.scrollTo({ top: 0 });
  }, [result]);
  const candidates = result?.candidates || [],
    candidate = candidates[choice],
    data = candidate?.preview,
    frames = data ? (window as any).MechanismUI.frames(data) : [],
    working = planner.busy || model.busy || loadingExample || lookup.busy || inserting;
  const invalidate = () => {
    for (const row of tasks.rows)
      if (
        row.action === 'assistantRun' &&
        sessionKey(row.source) === sessionKey(context.current) &&
        ['queued', 'running'].includes(row.status)
      )
        cancelTask(row.id);
    saveReactionSession(context.current, {
      result: null,
      generation: (getReactionSession(context.current)?.generation || 0) + 1,
    });
    ticket.current++;
    planner.cancel();
    model.cancel();
    setResult(null);
    setFigure(null);
    setChoice(0);
    setStep(0);
    setStateIndex(null);
    setModelNote(null);
  };
  const edit = (next: any[]) => {
    invalidate();
    setItems(next);
  };
  useEffect(() => {
    let alive = true;
    setFigure(null);
    if (!data) return;
    try {
      const scene = (window as any).MechanismUI.scene(data, {
        showUnchanged: stateIndex !== null,
        view: stateIndex !== null ? Math.min(stateIndex, frames.length - 1) : step,
        polarity,
        numbers,
        bend,
        bondLength: store.state.length,
      });
      if (stateIndex !== null) {
        const side = stateIndex === frames.length ? 'product' : 'reactant';
        scene.objects = scene.objects.filter((o: any) => o.kind === 'molecule' && o.role === side);
        scene.joints = [];
        scene.name =
          (stateIndex === 0
            ? 'Ausgangszustand'
            : stateIndex === frames.length
              ? 'Endzustand'
              : 'Zwischenzustand ' + stateIndex) +
          ' · ' +
          (data.label || 'Reaktion');
        scene.mechanism.mode = 'intermediate';
      }
      scene.showMechanismHighlights = highlights;
      Promise.all(scene.objects.filter((o: any) => o.graph).map((o: any) => window.ElectronView.ready(o.graph)))
        .then(() => {
          if (alive) {
            (window as any).MechanismUI.finalize(scene, bend);
            setFigure(scene);
          }
        })
        .catch(p.onError);
    } catch (e) {
      p.onError(e);
    }
    return () => {
      alive = false;
    };
  }, [data, stateIndex, step, polarity, numbers, bend, highlights]);
  // Separate searches (user request 5.7.0): rule-based (local, no AI), with the AI assistant (LLM), with the local
  // reaction model (FlowER, searchModel) and "all": rules, assistant and FlowER, the assistant choosing the most likely
  // route. Before, the rule search could not be started on its own once the assistant was on.
  const calculate = async (kind: 'rules' | 'assistant' | 'all') => {
    setSearchKind(kind);
    setStateIndex(null);
    model.cancel();
    setModelNote(null);
    setFigure(null);
    setResult(null);
    const version = ++ticket.current;
    source.current = { id: store.state.documentId, revision: store.state.revision };
    context.current = sourceContext();
    const generation = (getReactionSession(context.current)?.generation || 0) + 1;
    saveReactionSession(context.current, { result: null, generation });
    // The rule-based search is the same one the assistant starts from (planReaction, local, no AI).
    const local = kind === 'rules' || !assistant?.enabled;
    const value = await planner.run(local ? 'planReaction' : 'assistantRun', {
      ...(local ? { useRetrosynthesis: true, seconds: 25 } : {}),
      ...(kind === 'all' && !local ? { includeModel: true, thorough } : {}),
      items: clone(items),
      condition,
      conditionsText: [
        conditionsText,
        solvent && ui('Lösungsmittel: ', 'Solvent: ') + solvent,
        temperature && ui('Temperatur: ', 'Temperature: ') + temperature,
        activation && ui('Aktivierung: ', 'Activation: ') + activation,
      ]
        .filter(Boolean)
        .join('; '),
    });
    if (value && version === ticket.current && getReactionSession(context.current)?.generation === generation) {
      saveReactionSession(context.current, { result: value, choice: 0, step: 0 });
      setResult(value);
      setChoice(0);
      setStep(0);
    }
  };
  const appendInput = (m: any) => {
    edit([
      ...draft,
      {
        id: uid(),
        kind: 'molecule',
        name: m.name || input.trim(),
        graph: clone(m.graph),
        role: 'reactant',
        coefficient: 1,
      },
    ]);
    setLookupChoices([]);
    setInput('');
  };
  const add = async () => {
    if (!input.trim()) return;
    const version = ticket.current,
      text = input.trim();
    const found = (value: any) =>
      value ? (Array.isArray(value) ? value : value.items || value.results || [value]).filter((r: any) => r.graph) : [];
    // Names as the search does it (audit F17): the local dictionary first, then the offline name resolver, then,
    // when "Online" is on, the online name search. Before, only the offline resolver was asked.
    let rows: any[] = [];
    if (inputMode === 'smiles') rows = found(await lookup.run('import', { text }));
    else {
      try {
        const drawing = await p.octet?.current?.lookupStructure(text);
        if (drawing?.atoms?.length) rows = [{ graph: graphFrom(drawing), name: text }];
      } catch {
        // not in the dictionary
      }
      if (!rows.length)
        rows = found(await lookup.run('resolveName', { text, online: false }, onlineLookup ? () => {} : p.onError));
      if (!rows.length && onlineLookup && version === ticket.current)
        rows = found(await lookup.run('resolveName', { text, online: true }));
    }
    if (version !== ticket.current) return;
    if (!rows.length) {
      p.onError(
        Error(
          onlineLookup || inputMode === 'smiles'
            ? ui(
                'Kein Strukturtreffer. Anderen Namen oder SMILES verwenden.',
                'No structure match. Try another name or SMILES.',
              )
            : ui(
                'Kein lokaler Strukturtreffer. „Online suchen“ einschalten oder SMILES verwenden.',
                'No local structure match. Turn on “Search online” or use SMILES.',
              ),
        ),
      );
      return;
    }
    if (rows.length > 1) {
      setLookupChoices(rows);
      return;
    }
    appendInput(rows[0]);
  };

  const example = async (radical: boolean, sulfuryl = false) => {
    setLoadingExample(true);
    const version = ++ticket.current;
    planner.cancel();
    model.cancel();
    lookup.cancel();
    const rows: any[] = [];
    for (const [role, text, name] of sulfuryl
      ? [
          ['reactant', 'C1CCCCC1', 'Cyclohexan'],
          ['reactant', 'O=S(=O)(Cl)Cl', 'Sulfurylchlorid'],
          ['product', 'ClC1CCCCC1', 'Chlorcyclohexan'],
        ]
      : radical
        ? [
            ['reactant', 'C', ui('Methan', 'Methane')],
            ['product', 'CCl', ui('Chlormethan', 'Chloromethane')],
          ]
        : [
            ['reactant', 'CC(=O)O', ui('Essigsäure', 'Acetic acid')],
            ['product', 'CC(=O)OCCC', ui('Essigsäurepropylester', 'Propyl acetate')],
          ]) {
      const r = await chem('import', { text });
      rows.push({ id: uid(), kind: 'molecule', role, name, graph: r.graph, coefficient: 1 });
    }
    setLoadingExample(false);
    if (version !== ticket.current) return;
    setItems(rows);
    setCondition(radical ? 'radical' : 'acid');
    setResult(null);
    setFigure(null);
    setChoice(0);
    setStep(0);
    setStateIndex(null);
    setModelNote(null);
  };
  // The search with the local reaction model is offered once the AI reaction models are installed (audit F15).
  useEffect(() => {
    let alive = true;
    window.studio
      .mlStatus()
      .then((s: any) => alive && setModelsInstalled(!!s?.installed))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const searchModel = async () => {
    setStateIndex(null);
    planner.cancel();
    setFigure(null);
    setResult(null);
    const version = ++ticket.current,
      selected = {
        preparedItems: clone(items),
        missingReactants: [],
        conditions: ui('Bedingungen durch das Modell nicht bestimmt.', 'Conditions not determined by the model.'),
      };
    source.current = { id: store.state.documentId, revision: store.state.revision };
    context.current = sourceContext();
    const generation = (getReactionSession(context.current)?.generation || 0) + 1;
    saveReactionSession(context.current, { result: null, generation });
    setModelNote(null);
    const value = await model.run('exploreReaction', { items: selected.preparedItems, thorough });
    if (!value || version !== ticket.current || getReactionSession(context.current)?.generation !== generation) return;
    setModelNote(value);
    {
      const additions = (value.candidates || []).map((c: any) => ({
        ...c,
        id: 'model-' + uid(),
        checks: {
          mandatory: true,
          target: true,
          balance: true,
          electrons: !!c.preview?.electronVerified,
          stereo: false,
          forward: 'model',
        },
        preparedItems: selected.preparedItems,
        missingReactants: selected.missingReactants,
        conditions: selected.conditions,
      }));
      const next = {
        status: additions.length ? 'matched' : 'unsupported',
        summary: value.summary,
        candidates: additions,
      };
      saveReactionSession(context.current, { result: next, choice: 0, step: 0 });
      setResult(next);
      setChoice(0);
      setStep(0);
    }
  };
  // A mechanism scene with its highlights on its atoms and bonds, when highlights are on.
  const withHighlights = (scene: any) =>
    keepShownMaps(
      highlights
        ? (window as any).StudioMechanismHighlights.decorate({ ...scene, showMechanismHighlights: true })
        : scene,
    );
  // The drawing editor shows every atom map number it gets (blue numbers on the inserted mechanism, user report
  // 5.7.0). Only the numbers the preview shows go into the scheme: none when "Atomnummern" is off, else the reactive
  // ones or all, as chosen. Arrows and highlights refer to atom ids, not to map numbers.
  const keepShownMaps = (scene: any) => {
    const shown = !scene.showAtomMaps
      ? new Set<number>()
      : scene.atomMapScope === 'reactive'
        ? new Set<number>(scene.mechanism?.reactiveMaps || [])
        : null;
    if (shown)
      for (const o of scene.objects || [])
        for (const a of o.graph?.atoms || []) if (a.atomMap && !shown.has(a.atomMap)) delete a.atomMap;
    return scene;
  };
  const insertHere = async (complete: boolean) => {
    if (!data || !figure || inserting || !store.reaction) return;
    const from = context.current,
      active = () =>
        store.state.documentId === from.documentId && store.state.projectId === from.projectId && sourceMatches(from);
    if (!active()) {
      p.onError(
        Error(
          ui(
            'Das Quelldokument wurde verändert. Bitte neu berechnen.',
            'The source document has changed. Please calculate again.',
          ),
        ),
      );
      return;
    }
    const mechanismView = (window as any).MechanismUI;
    setInserting(true);
    try {
      const parts = complete
        ? frames.map((_: any, i: number) =>
            mechanismView.scene(data, { view: i, polarity, numbers, bend, bondLength: store.state.length }),
          )
        : [figure];
      if (!parts.length) return;
      const prepared = [];
      for (const part of parts) {
        const next = mechanismView.foldHydrogens(mechanismView.instantiate(part));
        await Promise.all(next.objects.filter((o: any) => o.graph).map((o: any) => window.ElectronView.ready(o.graph)));
        mechanismView.finalize(next, bend);
        // Highlights (start and end of each electron arrow) go onto the atoms and bonds themselves, so the scheme
        // shows them as the preview does (until 5.6.8 only export applied them).
        prepared.push(withHighlights(next));
      }
      if (!active() || !store.reaction)
        throw Error(
          ui(
            'Das Quelldokument wurde verändert. Bitte neu berechnen.',
            'The source document has changed. Please calculate again.',
          ),
        );
      const scene = clone(store.reaction),
        initial = scene.objects.map(o => ChemDraw.objectBounds(o));
      const left = initial.length ? Math.min(...initial.map(b => b.x)) : 0;
      let y = initial.length ? Math.max(...initial.map(b => b.y + b.h)) + 100 : 0;
      for (const next of prepared) {
        const boxes = next.objects.map(ChemDraw.objectBounds);
        if (!boxes.length) continue;
        const minX = Math.min(...boxes.map((b: any) => b.x)),
          minY = Math.min(...boxes.map((b: any) => b.y));
        for (const object of next.objects) {
          ChemDraw.translateObject(object, left - minX, y - minY);
          if (object.graph) object.angleLocked = true;
          scene.objects.push(object);
        }
        (scene.joints ??= []).push(...(next.joints || []));
        y += Math.max(...boxes.map((b: any) => b.y + b.h)) - minY + 100;
      }
      store.replaceReaction(
        scene,
        complete
          ? ui('Mechanismus ins Schema einfügen', 'Insert mechanism into scheme')
          : ui('Ansicht ins Schema einfügen', 'Insert view into scheme'),
      );
      p.onClose();
      requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new Event('studio-fit'))));
    } catch (e) {
      p.onError(e);
    } finally {
      setInserting(false);
    }
  };
  const insert = async (overall: boolean) => {
    if (!data || !figure || inserting) return;
    if (context.current.documentId !== store.state.documentId || !sourceMatches(context.current)) {
      p.onError(
        Error(
          ui(
            'Das Quelldokument wurde verändert. Bitte neu berechnen.',
            'The source document has changed. Please calculate again.',
          ),
        ),
      );
      return;
    }
    setInserting(true);
    try {
      const series = uid(),
        views = overall ? ['overall'] : ['overall', ...frames.map((_: any, i: number) => i)],
        scenes = views.map((view: any) =>
          (window as any).MechanismUI.foldHydrogens(
            (window as any).MechanismUI.instantiate(
              (window as any).MechanismUI.scene(data, {
                view,
                polarity,
                numbers: view === 'overall' ? false : numbers,
                bend,
                bondLength: store.state.length,
              }),
            ),
          ),
        );
      for (const scene of scenes) {
        await Promise.all(
          scene.objects.filter((o: any) => o.graph).map((o: any) => window.ElectronView.ready(o.graph)),
        );
        (window as any).MechanismUI.finalize(scene, bend);
      }
      for (const [i, scene] of scenes.entries()) scenes[i] = withHighlights(scene);
      if (context.current.documentId !== store.state.documentId || !sourceMatches(context.current))
        throw Error(
          ui(
            'Das Quelldokument wurde verändert. Bitte neu berechnen.',
            'The source document has changed. Please calculate again.',
          ),
        );
      const origin = store.reaction;
      store.change(
        overall
          ? ui('Vollständige Reaktionsgleichung hinzufügen', 'Add complete reaction equation')
          : ui('Geprüften Mechanismus hinzufügen', 'Add checked mechanism'),
        () => {
          const L = (window as any).StudioLibrary,
            folderId = overall ? origin?.folderId : uid();
          if (!overall)
            L.createFolder(
              store.project,
              L.mechanismName(store.project, origin?.name, candidate.preparedItems || items, data.label),
              folderId,
            );
          let previous = '';
          for (const [i, r] of scenes.entries()) {
            const view = views[i],
              frame = view === 'overall' ? null : frames[Number(view)];
            r.id = uid();
            if (folderId) r.folderId = folderId;
            r.showMechanismHighlights = highlights;
            r.name =
              data.label + (view === 'overall' ? ' · Gesamtgleichung' : ' · ' + (Number(view) + 1) + ' ' + frame.label);
            r.seriesId = series;
            r.stepIndex = view === 'overall' ? 0 : Number(view) + 1;
            r.previousStep = previous;
            previous = r.id;
            r.analysisSource = origin?.id;
            r.mechanism.evidence = clone(candidate.checks);
            r.mechanism.network = data.network;
            r.mechanism.electronValidation =
              view === 'overall' ? undefined : frame.electronValidation || data.electronValidation;
            store.project.reactions.push(r);
          }
        },
        false,
      );
      store.select('schema', scenes[overall ? 0 : 1].id);
      p.onNotice(
        overall
          ? ui('Gesamtgleichung hinzugefügt.', 'Overall equation added.')
          : ui(
              'Gesamtgleichung und Einzelschritte im Mechanismusordner gespeichert.',
              'Overall equation and individual steps saved in the mechanism folder.',
            ),
      );
      p.onClose();
    } catch (e) {
      p.onError(e);
    } finally {
      setInserting(false);
    }
  };

  const schemaRoles = (
    <section className="rp-schema-roles">
      <h3>{ui('Reaktionsrollen im Schema', 'Reaction roles in the scheme')}</h3>
      {schemaItems.length ? (
        schemaItems.map(row => (
          <div className="rp-schema-participant" key={row.id}>
            <SchemaPicture id={row.id} graph={row.graph!} />
            <div className="rp-schema-role-control">
              <span title={row.name}>{row.name || ui('Struktur', 'Structure')}</span>
              <ReactionRole
                row={row}
                onChange={role => {
                  invalidate();
                  setSchemaRole(row.id, role);
                  context.current = sourceContext();
                }}
              />
            </div>
          </div>
        ))
      ) : (
        <p className="hint">
          {ui('Zeichne oder platziere zuerst Strukturen im Schema.', 'Draw or place structures in the scheme first.')}
        </p>
      )}
    </section>
  );
  // Without the assistant the rule-based search runs locally (F14); the assistant only adds its own suggestions.
  const localOnly = !assistant?.enabled,
    ready = !working && items.some(r => r.role === 'product') && !items.some(r => !r.role);
  return (
    <div ref={container} className={'reaction-planner' + (result ? ' has-result' : '')}>
      <div className="ai-mode-line">
        <span>
          {localOnly
            ? ui(
                'Regelbasierte Suche · lokal, ohne KI-Assistent',
                'Rule-based search · local, without the AI assistant',
              )
            : assistant.mode === 'local'
              ? ui('Lokaler Reaktionsassistent · auf diesem PC', 'Local reaction assistant · on this PC')
              : ui('Online-Reaktionsassistent · ', 'Online reaction assistant · ') + assistant.online.model}
          {working && !localOnly ? ' · ' + assistantPhase(assistant) : ''}
        </span>
        <button
          disabled={working}
          onClick={() => p.onNavigate('settings', { assistantFocus: localOnly, returnToReaction: true })}
        >
          {localOnly
            ? ui('KI-Assistent einrichten (optional)', 'Set up AI assistant (optional)')
            : ui('Assistenteneinstellungen', 'Assistant settings')}
        </button>
      </div>
      <div className="rp-intro">
        <div>
          <p className="rp-eyebrow">{ui('VON DER REAKTION ZU DEN EINZELSCHRITTEN', 'REACTION MECHANISM')}</p>
          <h2>{ui('Welche Stoffe führen zu deinem Ziel?', 'Which compounds lead to your target?')}</h2>
          <p>
            {ui(
              ui(
                'Vorhandene Edukte und gewünschte Produkte vorgeben, passende Ergänzungen vergleichen und die einzelnen Schritte ansehen.',
                'Enter available starting materials and desired products, compare suitable additions and look at the individual steps.',
              ),
              'Enter reactants and target products, compare suggested additions and inspect individual steps.',
            )}
          </p>
        </div>
        <span className="rp-local">
          <FlaskConical size={17} />
          {localOnly || assistant.mode === 'local'
            ? ui('Lokal auf deinem PC', 'On this PC')
            : ui('Gewählter Online-Anbieter', 'Selected online provider')}
        </span>
      </div>
      <nav className="rp-progress" aria-label={ui('Ablauf', 'Workflow')}>
        {[
          ui('Stoffe vorgeben', 'Enter compounds'),
          ui('Ergänzungen vergleichen', 'Compare additions'),
          ui('Mechanismus ansehen', 'View mechanism'),
        ].map((label, i) => (
          <React.Fragment key={label}>
            {i > 0 && <ArrowRight size={15} />}
            <span
              className={(i === 0 && !result) || (i === 1 && result && !data) || (i === 2 && data) ? 'current' : ''}
            >
              <b>{i + 1}</b>
              {label}
            </span>
          </React.Fragment>
        ))}
      </nav>
      <div className="rp-layout">
        <details className="rp-inputs" open={!result}>
          <summary>
            {ui('Vorgaben und Bedingungen ·', 'Compounds and conditions ·')} {items.length} {ui('Stoffe', 'compounds')}
          </summary>
          <div className="rp-section-title">
            <h3>{ui('Deine Vorgaben', 'Your inputs')}</h3>
            <span>
              {items.length} {ui('Stoffe', 'compounds')}
            </span>
          </div>
          <p className="hint">
            {ui(
              'Edukte bleiben verbindlich. Katalysatoren eigens markieren; Lösungsmittel als Bedingung.',
              'Starting materials are binding. Mark catalysts separately; solvents as a condition.',
            )}
          </p>
          {lookupChoices.length > 0 && (
            <div className="rp-lookup-choices">
              <p>
                {ui(
                  'Der Name ist mehrdeutig. Bitte die gewünschte Struktur auswählen.',
                  'The name is ambiguous. Please choose the structure you mean.',
                )}
              </p>
              {lookupChoices.map((m: any, i: number) => (
                <button key={i} onClick={() => appendInput(m)}>
                  <Picture row={m} />
                  <b>{m.name}</b>
                </button>
              ))}
            </div>
          )}
          {schemaRoles}
          <div className="rp-input-list">
            {draft.map((row, index) => (
              <article key={row.id} className={'rp-input ' + row.role}>
                <div className="rp-input-heading">
                  <b title={row.name}>{row.name || ui('Molekül', 'Molecule')}</b>
                  <button
                    aria-label={ui('Stoff entfernen: ', 'Remove compound: ') + (row.name || index + 1)}
                    title={ui('Aus dem Entwurf entfernen', 'Remove from draft')}
                    onClick={() => edit(draft.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                {row.roleInference === 'position' && (
                  <small className="hint">
                    {ui(
                      'Rolle aus der Position am Pfeil vorgeschlagen',
                      'Role suggested from the position at the arrow',
                    )}
                  </small>
                )}
                <Picture row={row} />
                <ReactionRole
                  row={row}
                  schema={false}
                  onChange={role =>
                    edit(draft.map((r, i) => (i === index ? { ...r, role: role === 'auto' ? undefined : role } : r)))
                  }
                />
                <label className="rp-factor">
                  {row.role === 'catalyst'
                    ? ui('Molare Äquivalente', 'Molar equivalents')
                    : ui('Faktor', 'Coefficient')}
                  <input
                    aria-label={ui('Faktor für ', 'Coefficient for ') + row.name}
                    type="number"
                    min="0.000001"
                    max="1000000"
                    step="any"
                    value={row.coefficient || 1}
                    onChange={e =>
                      edit(draft.map((r, i) => (i === index ? { ...r, coefficient: Number(e.target.value) } : r)))
                    }
                  />
                </label>
              </article>
            ))}
          </div>
          {!items.length && (
            <p className="hint">
              {ui(
                'Du kannst auch mit einem einzelnen Zielprodukt beginnen.',
                'You can also start with a single target product.',
              )}
            </p>
          )}
          <details className="rp-add" open={!items.length}>
            <summary>
              <Plus size={15} />
              {ui('Stoff hinzufügen', 'Add compound')}
            </summary>
            <div className="rp-role-buttons">
              <button className={inputMode === 'smiles' ? 'active' : ''} onClick={() => setInputMode('smiles')}>
                SMILES
              </button>
              <button className={inputMode === 'name' ? 'active' : ''} onClick={() => setInputMode('name')}>
                Name
              </button>
            </div>
            <input
              aria-label={ui('Weiterer Reaktionsstoff', 'Additional compound')}
              placeholder={inputMode === 'smiles' ? ui('z. B. CCO', 'e.g. CCO') : ui('z. B. Ethanol', 'e.g. ethanol')}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') add();
              }}
            />
            <button disabled={lookup.busy || !input.trim()} onClick={add}>
              <Plus size={14} />
              {ui('In Entwurf aufnehmen', 'Add to draft')}
            </button>
            {inputMode === 'name' && (
              <label className="check">
                <input type="checkbox" checked={onlineLookup} onChange={e => setOnlineLookup(e.target.checked)} />
                {ui(
                  'Auch online suchen (PubChem), wenn lokal nichts passt',
                  'Also search online (PubChem) when nothing matches locally',
                )}
              </label>
            )}
            <Busy job={lookup} label={ui('Struktur suchen …', 'Finding structure…')} />
            <button onClick={() => setLibrary(!library)}>{ui('Aus Bibliothek wählen', 'Choose from library')}</button>
            {library && (
              <div className="rp-library">
                {store.project.molecules.map(m => (
                  <button
                    key={m.id}
                    onClick={() =>
                      edit([
                        ...draft,
                        {
                          id: uid(),
                          kind: 'molecule',
                          name: m.name,
                          graph: clone(m.graph),
                          role: 'reactant',
                          coefficient: 1,
                        },
                      ])
                    }
                  >
                    {m.name || ui('Unbenanntes Molekül', 'Unnamed molecule')}
                  </button>
                ))}
              </div>
            )}
          </details>
          {!items.some(r => r.role === 'product') && (
            <p className="warning">
              {ui(
                'Wähle die Rolle „Produkt“ für mindestens eine Struktur.',
                'Choose the role “Product” for at least one structure.',
              )}
            </p>
          )}
          <h3>{ui('Bedingungen', 'Conditions')}</h3>
          <div className="rp-conditions">
            {Object.entries(conditions).map(([key, label]) => (
              <button
                key={key}
                className={condition === key ? 'active' : ''}
                aria-pressed={condition === key}
                onClick={() => {
                  invalidate();
                  setCondition(key);
                }}
              >
                {String(label)}
              </button>
            ))}
          </div>
          <p className="hint">
            {ui(
              '„Offen“ erlaubt verschiedene Annahmen. Licht, Säure oder Base werden beim Vorschlag benannt.',
              '“Open” allows different assumptions. Light, acid or base are named in the suggestion.',
            )}
          </p>
          <label className="field">
            <span>{ui('Bekannte Bedingungen (optional)', 'Known conditions (optional)')}</span>
            <textarea
              aria-label={ui('Bekannte Reaktionsbedingungen', 'Known reaction conditions')}
              value={conditionsText}
              onChange={e => {
                invalidate();
                setConditionsText(e.target.value);
              }}
              placeholder={ui(
                'Zum Beispiel wässrig, Licht oder Radikalstarter',
                'For example aqueous, light or radical initiator',
              )}
              maxLength={3000}
            />
          </label>
          <details className="structured-conditions">
            <summary>{ui('Weitere Bedingungen (optional)', 'Additional conditions (optional)')}</summary>
            <label>
              {ui('Lösungsmittel', 'Solvent')}
              <input
                aria-label={ui('Lösungsmittel', 'Solvent')}
                value={solvent}
                onChange={e => {
                  invalidate();
                  setSolvent(e.target.value);
                }}
                maxLength={160}
                placeholder={ui('z. B. Wasser, Ethanol', 'e.g. water, ethanol')}
              />
            </label>
            <label>
              {ui('Temperatur', 'Temperature')}
              <input
                aria-label={ui('Reaktionstemperatur', 'Reaction temperature')}
                value={temperature}
                onChange={e => {
                  invalidate();
                  setTemperature(e.target.value);
                }}
                maxLength={80}
                placeholder={ui('z. B. Raumtemperatur', 'e.g. room temperature')}
              />
            </label>
            <label>
              {ui('Aktivierung', 'Activation')}
              <select
                aria-label={ui('Aktivierung', 'Activation')}
                value={activation}
                onChange={e => {
                  invalidate();
                  setActivation(e.target.value);
                }}
              >
                <option value="">{ui('Nicht angegeben', 'Unspecified')}</option>
                <option>{ui('Licht / UV', 'Light / UV')}</option>
                <option>{ui('Wärme', 'Heat')}</option>
                <option>{ui('Radikalstarter', 'Radical initiator')}</option>
              </select>
            </label>
          </details>
          <div className="rp-searches">
            <button className="primary rp-start" disabled={!ready} onClick={() => calculate('rules')}>
              <Search size={17} />
              {planner.busy && searchKind === 'rules'
                ? ui('Vorschläge werden geprüft …', 'Checking suggestions…')
                : ui('Regelbasiert suchen (ohne KI)', 'Rule-based search (no AI)')}
            </button>
            {!localOnly && (
              <button className="rp-start" disabled={!ready} onClick={() => calculate('assistant')}>
                <Search size={16} />
                {ui('Mit KI-Assistent suchen', 'Search with the AI assistant')}
              </button>
            )}
            {modelsInstalled && (
              <button className="rp-start" disabled={!ready} onClick={searchModel}>
                <Workflow size={16} />
                {ui('Mit Reaktionsmodell suchen (FlowER, lokal)', 'Search with reaction model (FlowER, local)')}
              </button>
            )}
            {/* Only with every AI part in place: the assistant and the installed reaction models. */}
            {!localOnly && modelsInstalled && (
              <button className="rp-start" disabled={!ready} onClick={() => calculate('all')}>
                <Workflow size={16} />
                {ui(
                  'Alle Suchen starten, KI wählt den wahrscheinlichsten Weg',
                  'Run all searches, AI picks the most likely route',
                )}
              </button>
            )}
            {modelsInstalled && (
              <label className="check">
                <input type="checkbox" checked={thorough} onChange={e => setThorough(e.target.checked)} />
                {ui(
                  'Reaktionsmodell gründlich (bis etwa 3 Minuten)',
                  'Reaction model thorough (up to about 3 minutes)',
                )}
              </label>
            )}
          </div>
          <Busy
            job={planner}
            label={
              searchKind === 'rules' || localOnly
                ? ui('Reaktionsregeln werden geprüft', 'Checking reaction rules')
                : searchKind === 'all'
                  ? ui('Regeln, Reaktionsmodell und KI-Assistent · ', 'Rules, reaction model and AI assistant · ') +
                    assistantPhase(assistant)
                  : assistantPhase(assistant)
            }
          />
          <Busy
            job={model}
            label={ui('Das Reaktionsmodell rechnet lokal …', 'The reaction model is calculating locally…')}
          />
          {modelNote && !model.busy && (
            <p className="hint">
              {modelNote.summary}
              {modelNote.seconds ? ' · ' + Math.round(modelNote.seconds) + ' s' : ''}
              {modelNote.device ? ' · ' + modelNote.device : ''}
            </p>
          )}
          {!schemaItems.length && (
            <details className="rp-examples">
              <summary>{ui('Mit einem Beispiel ausprobieren', 'Try an example')}</summary>
              <button disabled={loadingExample} onClick={() => example(false)}>
                {ui('Fehlenden Alkohol finden', 'Find missing alcohol')}
              </button>
              <button disabled={loadingExample} onClick={() => example(true)}>
                {ui('Radikalkette ergänzen', 'Complete radical chain')}
              </button>
              <button onClick={() => example(true, true)} disabled={working}>
                {ui('Cyclohexan mit Sulfurylchlorid', 'Cyclohexane with sulfuryl chloride')}
              </button>
              <p className="hint">
                {ui('Beispiele ersetzen den aktuellen Entwurf.', 'Examples replace the current draft.')}
              </p>
            </details>
          )}
        </details>
        <section className="rp-preview">
          <div className="rp-section-title">
            <h3>{candidate ? candidate.label : ui('Mechanismusvorschau', 'Mechanism preview')}</h3>
            {candidate && (
              <span className="tag">
                {candidate.checks.forward === 'model'
                  ? candidate.checks.electrons
                    ? ui('Reaktionsmodell · Pfeile formal geprüft', 'Reaction model · arrows formally checked')
                    : ui('Reaktionsmodell · Pfeile nicht geprüft', 'Reaction model · arrows not checked')
                  : candidate.checks.electrons
                    ? candidate.checks.plausibility === undefined
                      ? ui('Formal geprüft · regelbasiert, ohne KI', 'Formally checked · rule-based, no AI')
                      : candidate.checks.plausibility === 'contested'
                        ? ui('Formal geprüft · KI-Einwände', 'Formally checked · AI objections')
                        : candidate.checks.plausibility === 'not-assessed'
                          ? ui('Formal geprüft · KI offen', 'Formally checked · AI pending')
                          : ui('Formal geprüft · KI-Hypothese', 'Formally checked · AI hypothesis')
                    : candidate.mode === 'net'
                      ? ui('Nettoumwandlung · keine Einzelschritte', 'Net conversion · no individual steps')
                      : ui('Vorläuferhypothese', 'Precursor hypothesis')}
              </span>
            )}
          </div>
          {!candidate && (
            <div className="rp-empty">
              <Workflow size={48} />
              <h3>
                {planner.busy
                  ? ui('Mögliche Wege werden verglichen', 'Comparing possible routes')
                  : ui('Vom Ziel zu passenden Reaktionspartnern', 'From the target to suitable reaction partners')}
              </h3>
              <p>
                {result?.summary ||
                  ui(
                    'Links Stoffe und Rollen prüfen und eine Suche starten. Deine Zeichnung wird während der Suche nicht verändert.',
                    'Check substances and roles on the left and start a search. Your drawing is not changed during the search.',
                  )}
              </p>
            </div>
          )}
          {candidate && (
            <>
              <Evidence c={candidate.checks} />
              {result.ranking?.reason && (
                <p className="hint rp-ranking">
                  {result.ranking.first === candidate.id
                    ? ui(
                        'Von der KI als wahrscheinlichster Weg gewählt: ',
                        'Chosen by the AI as the most likely route: ',
                      )
                    : ui('Rangfolge der KI: ', 'AI ranking: ')}
                  {result.ranking.reason}
                </p>
              )}
              {result.modelSearch?.summary && (
                <p className="hint">
                  {ui('Reaktionsmodell: ', 'Reaction model: ')}
                  {result.modelSearch.summary}
                  {result.modelSearch.seconds ? ' · ' + Math.round(result.modelSearch.seconds) + ' s' : ''}
                </p>
              )}
              {candidate.mode === 'net' && (
                // Audit F09: say plainly that only the net product was recognised, and how to add steps by hand.
                <p className="hint rp-net">
                  {ui(
                    'Nettoprodukt erkannt, keine Formalschritte erzeugt: Für diese Umwandlung sind keine geprüften Einzelschritte hinterlegt (z. B. ein Katalysezyklus).' +
                      ' Die Gesamtgleichung lässt sich ins Schema einfügen und dort mit Elektronenpfeilen von Hand in Schritte gliedern.',
                    'Net product recognised, no formal steps generated: no checked individual steps are stored for this conversion (e.g. a catalytic cycle).' +
                      ' Insert the overall equation into the scheme and divide it into steps there by hand with electron arrows.',
                  )}
                </p>
              )}
              {candidate.workup?.length > 0 && (
                // Audit F10: the rule ends at another protonation state or ion form than the drawn product.
                <p className="hint rp-workup">
                  {ui(
                    'Abgleich nach Aufarbeitung: Der Regelweg endet bei einer anderen Protonierungs- oder Ionenform als die gezeichneten Produkte (z. B. Enolat statt β-Ketoester, Br⁻ statt HBr).',
                    'Matched after workup: the rule route ends at another protonation state or ion form than the drawn products (e.g. the enolate instead of the β-keto ester, Br⁻ instead of HBr).',
                  )}
                </p>
              )}
              {result.safety?.notices?.length > 0 && (
                <details className="reaction-input-notices">
                  <summary>{ui('Hinweise zu deinen Vorgaben', 'Notes on your inputs')}</summary>
                  {result.safety.notices.map((n: any) => (
                    <p key={n.code} className={n.severity === 'warning' ? 'warning' : 'hint'}>
                      {n.message}
                    </p>
                  ))}
                </details>
              )}
              <details
                className="rp-assumptions"
                open={
                  candidate.checks.plausibility === 'contested' ||
                  candidate.catalystChecks?.some((c: any) => c.status !== 'regenerated')
                }
              >
                <summary>{ui('Bedingungen und Katalysatorverlauf', 'Conditions and catalyst cycle')}</summary>
                {candidate.catalystChecks?.map((c: any) => (
                  <p key={c.id} className={c.status === 'regenerated' ? 'hint' : 'warning'}>
                    {ui('Katalysator', 'Catalyst')} {c.name}:{' '}
                    {c.status === 'regenerated'
                      ? ui('Im Schrittmodell verändert und regeneriert.', 'Changed and regenerated in the step model.')
                      : c.status === 'unchanged'
                        ? ui(
                            'Erhalten; ein beteiligter Katalysezyklus ist hier noch nicht nachgewiesen.',
                            'Retained; an involved catalytic cycle is not yet shown here.',
                          )
                        : ui('Regeneration nicht vollständig nachgewiesen.', 'Regeneration not fully shown.')}
                    {c.participationSteps?.length > 0 && (
                      <span className="catalyst-step-links">
                        {ui('Beteiligt in', 'Involved in')}{' '}
                        {c.participationSteps.map((i: number) => (
                          <button
                            key={i}
                            onClick={() => {
                              setStep(i);
                              setStateIndex(null);
                            }}
                          >
                            {ui('Schritt', 'Step')} {i + 1}
                          </button>
                        ))}
                      </span>
                    )}
                  </p>
                ))}
                <p>{candidate.conditions}</p>
                {candidate.assessment && (
                  <p className={candidate.checks.plausibility === 'contested' ? 'warning' : ''}>
                    {candidate.assessment.reason}
                  </p>
                )}
                {candidate.assessment?.missingConditions?.map((n: string, i: number) => (
                  <p className="warning" key={i}>
                    {ui('Offene Bedingung: ', 'Open condition: ')}
                    {n}
                  </p>
                ))}
              </details>
              {data ? (
                <>
                  <div className="rp-step-navigation">
                    <label>
                      Ansicht
                      <select
                        aria-label={ui('Zwischenzustand anzeigen', 'Show intermediate state')}
                        value={stateIndex === null ? 'steps' : stateIndex}
                        onChange={e => setStateIndex(e.target.value === 'steps' ? null : Number(e.target.value))}
                      >
                        <option value="steps">
                          {ui('Elementarschritte mit Pfeilen', 'Elementary steps with arrows')}
                        </option>
                        {Array.from({ length: frames.length + 1 }, (_, i) => (
                          <option value={i} key={i}>
                            {i === 0 ? 'Ausgangszustand' : i === frames.length ? 'Endzustand' : 'Zwischenzustand ' + i}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className={step === 'overall' ? 'active' : ''}
                      onClick={() => {
                        setStateIndex(null);
                        setStep('overall');
                      }}
                    >
                      {ui('Gesamtgleichung', 'Overall equation')}
                    </button>
                    <button
                      aria-label={ui('Vorheriger Schritt', 'Previous step')}
                      disabled={stateIndex !== null ? stateIndex === 0 : step === 'overall' || step === 0}
                      onClick={() =>
                        stateIndex !== null
                          ? setStateIndex(Math.max(0, stateIndex - 1))
                          : setStep(Math.max(0, Number(step) - 1))
                      }
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <span>
                      {stateIndex !== null
                        ? `${stateIndex + 1} / ${frames.length + 1} ${ui('Zustände', 'states')}`
                        : step === 'overall'
                          ? ui('Überblick', 'Overview')
                          : `${Number(step) + 1} / ${frames.length}`}
                    </span>
                    <button
                      aria-label={ui('Nächster Schritt', 'Next step')}
                      disabled={
                        stateIndex !== null
                          ? stateIndex >= frames.length
                          : step !== 'overall' && Number(step) >= frames.length - 1
                      }
                      onClick={() =>
                        stateIndex !== null
                          ? setStateIndex(Math.min(frames.length, stateIndex + 1))
                          : setStep(step === 'overall' ? 0 : Number(step) + 1)
                      }
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                  <div className="rp-step-tabs">
                    {frames.map((f: any, i: number) => (
                      <button
                        key={i}
                        className={step === i ? 'active' : ''}
                        onClick={() => {
                          setStateIndex(null);
                          setStep(i);
                        }}
                      >
                        <b>{i + 1}</b>
                        <span>{f.label}</span>
                      </button>
                    ))}
                  </div>
                  {data.network && (
                    <p className="rp-cycle">
                      <RotateCw size={16} />
                      Kettenzyklus: Schritte{' '}
                      {data.network.propagation
                        .map((n: number) => n + 1)
                        .concat(data.network.propagation[0] + 1)
                        .join(' → ')}{' '}
                      · Radikal wird regeneriert. Start und Abbruch sind eigene Teilgleichungen.
                    </p>
                  )}
                  <div className="mechanism-preview rp-main-figure">
                    {figure ? (
                      <div
                        style={{ width: zoom * 100 + '%', minWidth: zoom > 1 ? 650 * zoom : undefined }}
                        dangerouslySetInnerHTML={{ __html: fullSVG(figure, store.state.document.settings, 1100, 490) }}
                      />
                    ) : (
                      <p className="hint">{ui('Vorschau wird aufgebaut …', 'Building preview …')}</p>
                    )}
                  </div>
                  {figure?.mechanism.hiddenUnchanged?.length > 0 && (
                    <p className="hint rp-unchanged">
                      {step === 'overall'
                        ? ui('In der Gesamtbilanz gekürzt', 'Cancelled in the overall balance')
                        : ui('Unveränderte Begleitstoffe', 'Unchanged accompanying substances')}
                      : {figure.mechanism.hiddenUnchanged.join(', ')}
                    </p>
                  )}
                  <div className="rp-preview-controls">
                    <label className="check">
                      <input type="checkbox" checked={polarity} onChange={e => setPolarity(e.target.checked)} />
                      Partialladungen
                    </label>
                    <label className="check">
                      <input type="checkbox" checked={highlights} onChange={e => setHighlights(e.target.checked)} />
                      Reaktive Stellen hervorheben
                    </label>
                    <button
                      aria-label={ui('Vorschau verkleinern', 'Zoom out preview')}
                      onClick={() => setZoom(z => Math.max(1, z - 0.25))}
                    >
                      −
                    </button>
                    <span>{Math.round(zoom * 100)} %</span>
                    <button
                      aria-label={ui('Vorschau vergrößern', 'Zoom in preview')}
                      onClick={() => setZoom(z => Math.min(3, z + 0.25))}
                    >
                      +
                    </button>
                    <label>
                      <input
                        type="checkbox"
                        disabled={step === 'overall'}
                        checked={numbers}
                        onChange={e => setNumbers(e.target.checked)}
                      />
                      Atomnummern
                    </label>
                    <label>
                      Pfeilbogen
                      <input
                        aria-label={ui('Pfeilkrümmung im Mechanismus', 'Arrow curvature in the mechanism')}
                        type="range"
                        min="25"
                        max="140"
                        value={bend}
                        onChange={e => setBend(Number(e.target.value))}
                      />
                    </label>
                  </div>
                  {figure?.mechanism.layoutCheck && (
                    <details className="rp-layout-qa">
                      <summary>
                        {ui('Darstellungsprüfung ·', 'Drawing check ·')}{' '}
                        {figure.mechanism.layoutCheck.passed
                          ? ui('keine erfassten Überschneidungen', 'no overlaps detected')
                          : ui('Hinweise vorhanden', 'warnings available')}
                      </summary>
                      <p className="hint">{figure.mechanism.layoutCheck.scope}</p>
                      {figure.mechanism.layoutCheck.issues.map((i: any, n: number) => (
                        <p key={n} className="warning">
                          {i.message}
                        </p>
                      ))}
                    </details>
                  )}
                  <details className="rp-notes">
                    <summary>{ui('Herkunft und Grenzen', 'Sources and limitations')}</summary>
                    <p>{candidate.source}</p>
                    {data.notes?.map((n: string, i: number) => (
                      <p key={i}>{n}</p>
                    ))}
                    <p>
                      {ui(
                        'Die formale Prüfung berechnet keine Aktivierungsbarrieren oder Produktverteilung.',
                        'The formal check does not calculate activation barriers or product distribution.',
                      )}
                    </p>
                  </details>
                  <div className="rp-apply">
                    {store.reaction && (
                      <>
                        <button disabled={!figure || working || inserting} onClick={() => insertHere(false)}>
                          {stateIndex !== null
                            ? ui('Diesen Zustand ins Schema einfügen', 'Insert this state into the scheme')
                            : step === 'overall'
                              ? ui('Gesamtgleichung ins Schema einfügen', 'Insert overall equation into the scheme')
                              : ui('Diesen Schritt ins Schema einfügen', 'Insert this step into the scheme')}
                        </button>
                        <button
                          className="primary"
                          disabled={!frames.length || working || inserting || data.mode === 'net'}
                          onClick={() => insertHere(true)}
                        >
                          {ui('Gesamten Mechanismus ins Schema einfügen', 'Insert full mechanism into the scheme')}
                        </button>
                      </>
                    )}
                    <details className="rp-save-separate">
                      <summary>{ui('Als neue Zeichnung speichern', 'Save as new drawing')}</summary>
                      <div className="button-row">
                        {stateIndex !== null && figure && (
                          <button
                            onClick={() => {
                              const scene = clone(figure);
                              scene.id = store.addReaction(figure.name);
                              store.replaceReaction(scene);
                              p.onClose();
                            }}
                          >
                            {ui('Diesen Zustand als Schema speichern', 'Save this state as a scheme')}
                          </button>
                        )}
                        <button disabled={!figure || working} onClick={() => insert(true)}>
                          {ui('Gesamtgleichung als neues Schema', 'Save overall equation as new scheme')}
                        </button>
                        <button disabled={!figure || working || data.mode === 'net'} onClick={() => insert(false)}>
                          {ui('Mechanismus in neuem Ordner speichern', 'Save mechanism in new folder')}
                        </button>
                      </div>
                    </details>
                  </div>
                </>
              ) : (
                <div className="rp-precursors">
                  <GitBranch size={32} />
                  <h3>
                    {ui(
                      'Vorläufer gefunden – Einzelschritte noch offen',
                      'Precursors found – individual steps still open',
                    )}
                  </h3>
                  <p>
                    {ui(
                      'Die Vorlagen-Rückprüfung erreicht das Ziel. Für diese Kombination liegt noch kein geprüfter Detailmechanismus vor.',
                      'The template back-check reaches the target. There is no checked detailed mechanism for this combination yet.',
                    )}
                  </p>
                  <div className="rp-precursor-pictures">
                    {candidate.preparedItems
                      .filter((r: any) => r.role !== 'product')
                      .map((row: any) => (
                        <article key={row.id}>
                          <Picture row={row} />
                          <small>{row.name}</small>
                        </article>
                      ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
        <PlannerResults
          result={result}
          candidates={candidates}
          choice={choice}
          candidate={candidate}
          onChoose={i => {
            setChoice(i);
            setStep(0);
            setStateIndex(null);
            setModelNote(null);
          }}
        />
      </div>
    </div>
  );
}
