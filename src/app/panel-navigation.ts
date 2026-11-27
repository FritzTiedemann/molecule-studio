// Which panel a request opens, and for which structure. Old names lead to their new place (measured → Spektren,
// hints → Prüfung, exchange → Export → Chemiedateien …). In a reaction scheme an analysis of a structure needs one
// structure: the one asked for, the one selected, the one already open (switching tabs keeps it), or the only one;
// with no unique choice the overview lists the structures to pick from (chooseFor).
import { label as t } from '../app-language';
import { store } from '../store';

export type PanelTarget = { name: string; data: any } | { error: string };

/** Analyses of one structure (in a scheme: of the selected structure). */
const STRUCTURE_PANELS = [
  'overview',
  '3d',
  'variants',
  'partialCharges',
  'oxidation',
  'coordination',
  'names',
  'projections',
  'properties',
  'validation',
];
/** Analyses of a whole scheme. */
const SCHEME_PANELS = ['mechanism', 'analysis', 'mapping', 'balance', 'amounts', 'layout'];

/**
 * Resolves a panel request. drawingIssue: why the drawing cannot be analysed right now (shown instead of opening an
 * analysis). Sets or clears the structure opened from the scheme (editObjectId) as a side effect.
 */
export function resolvePanel(name: string, data: any, drawingIssue?: string): PanelTarget {
  if (name === 'measured') {
    name = 'nmr';
    data = { ...data, mode: 'measured' };
  }
  if (name === 'insert') {
    name = 'search';
    data = { ...data, tab: 'library' };
  }
  if (name === 'structureSearch') {
    name = 'search';
    data = { ...data, tab: 'structure' };
  }
  if (name === 'hints') name = 'validation';
  if (name === 'exchange') {
    name = 'export';
    data = { ...data, tab: 'chemical' };
  }
  const measured = name === 'nmr' && (data?.mode === 'measured' || !!data?.spectrum);
  const structure = STRUCTURE_PANELS.includes(name) || (name === 'nmr' && !measured);
  const whole = SCHEME_PANELS.includes(name);
  if ((structure || whole) && drawingIssue && name !== 'validation') return { error: drawingIssue };

  if (store.state.kind === 'schema') {
    if (structure) {
      const rows = store.reaction?.objects.filter(o => o.graph?.atoms.length) || [];
      const selected = rows.filter(o => store.state.selection.objects.includes(o.id));
      const requested = data?.targetObjectId && rows.find(o => o.id === data.targetObjectId);
      // Switching between analysis tabs keeps the structure that is already open.
      const current =
        selected.length === 0 && store.state.editObjectId
          ? rows.find(o => o.id === store.state.editObjectId)
          : undefined;
      const row =
        requested ||
        (selected.length === 1
          ? selected[0]
          : current || (selected.length === 0 && rows.length === 1 ? rows[0] : undefined));
      if (row) {
        if (store.state.editObjectId !== row.id) store.set({ editObjectId: row.id });
      } else if (name === 'nmr' && !data?.nucleus) {
        data = { ...data, mode: 'measured', chooseStructure: true };
        if (store.state.editObjectId) store.set({ editObjectId: undefined });
      } else if (rows.length) {
        // No unique choice: the overview lists the structures and opens the requested analysis for the one picked.
        data = { chooseFor: name };
        name = 'overview';
        if (store.state.editObjectId) store.set({ editObjectId: undefined });
      } else {
        return {
          error: t(
            'Das Schema enthält noch keine Struktur zum Analysieren.',
            'The scheme does not contain a structure to analyse yet.',
          ),
        };
      }
    } else if ((whole || measured || name === 'search' || name === 'export') && store.state.editObjectId) {
      store.set({ editObjectId: undefined });
    }
  }
  return { name, data };
}
