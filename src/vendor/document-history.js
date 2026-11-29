(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  const copy = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
  function stable(v) {
    if (Array.isArray(v)) return v.map(stable);
    if (v && typeof v === 'object')
      return Object.fromEntries(
        Object.keys(v)
          .filter(k => !['displayHs', 'cip'].includes(k))
          .sort()
          .map(k => [k, stable(v[k])]),
      );
    return v;
  }
  const same = (a, b) => JSON.stringify(stable(a ?? null)) === JSON.stringify(stable(b ?? null));
  const scope = (project, kind, id) => project + '/' + kind + '/' + id;
  // The lists of drawings in a project and the kind each holds (polymers since 5.8.0).
  const LISTS = ['molecules', 'reactions', 'polymers'];
  const KIND = { molecules: 'molecule', reactions: 'schema', polymers: 'polymer' };
  function differences(before, after) {
    const patches = [];
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (key === 'projects' || ['appVersion', 'formatVersion', 'analysisResults'].includes(key)) continue;
      // The same object (attachments are replaced as a whole, never changed in place): nothing to compare.
      if (before[key] === after[key]) continue;
      if (!same(before[key], after[key]))
        patches.push({ type: 'document', key, before: copy(before[key] ?? null), after: copy(after[key] ?? null) });
    }
    const ids = new Set([...(before.projects || []).map(p => p.id), ...(after.projects || []).map(p => p.id)]);
    for (const id of ids) {
      const a = before.projects.find(p => p.id === id),
        b = after.projects.find(p => p.id === id);
      if (!a || !b) {
        patches.push({
          type: 'project',
          id,
          before: copy(a ?? null),
          after: copy(b ?? null),
          index: (b ? after : before).projects.findIndex(p => p.id === id),
        });
        continue;
      }
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if ([...LISTS, 'id'].includes(key)) continue;
        if (!same(a[key], b[key]))
          patches.push({ type: 'meta', project: id, key, before: copy(a[key] ?? null), after: copy(b[key] ?? null) });
      }
      for (const key of LISTS)
        for (const itemId of new Set([...(a[key] || []).map(x => x.id), ...(b[key] || []).map(x => x.id)])) {
          const old = (a[key] || []).find(x => x.id === itemId),
            next = (b[key] || []).find(x => x.id === itemId);
          if (!same(old, next)) {
            const prefix = id + '/' + itemId + '/',
              analysis =
                old && !next
                  ? Object.fromEntries(
                      Object.entries(before.analysisResults || {}).filter(([k]) => k.startsWith(prefix)),
                    )
                  : undefined;
            patches.push({
              type: 'entity',
              project: id,
              key,
              id: itemId,
              before: copy(old ?? null),
              after: copy(next ?? null),
              index: (next ? b : a)[key].findIndex(x => x.id === itemId),
              ...(analysis && Object.keys(analysis).length ? { deletedAnalysis: copy(analysis) } : {}),
            });
          }
        }
    }
    return patches;
  }
  function current(doc, p) {
    if (p.type === 'document') return doc[p.key] ?? null;
    if (p.type === 'project') return doc.projects.find(x => x.id === p.id) ?? null;
    const project = doc.projects.find(x => x.id === p.project);
    if (!project)
      throw Error(
        tr('Das zugehörige Projekt ist nicht mehr vorhanden.', 'The project it belongs to no longer exists.'),
      );
    return p.type === 'meta' ? (project[p.key] ?? null) : ((project[p.key] || []).find(x => x.id === p.id) ?? null);
  }
  function put(doc, p, value) {
    if (p.type === 'document') {
      if (value === null) delete doc[p.key];
      else doc[p.key] = copy(value);
      return;
    }
    if (p.type === 'meta') {
      const project = doc.projects.find(x => x.id === p.project);
      if (value === null) delete project[p.key];
      else project[p.key] = copy(value);
      return;
    }
    const owner = p.type === 'project' ? null : doc.projects.find(x => x.id === p.project);
    if (owner) owner[p.key] ??= [];
    const rows = p.type === 'project' ? doc.projects : owner[p.key],
      index = rows.findIndex(x => x.id === p.id);
    if (value === null) {
      if (index >= 0) rows.splice(index, 1);
    } else if (index >= 0) rows[index] = copy(value);
    else rows.splice(Math.min(p.index, rows.length), 0, copy(value));
  }
  class History {
    constructor() {
      this.entries = [];
      this.serial = 0;
      this.undoSerial = 0;
    }
    clear() {
      this.entries = [];
    }
    past(key) {
      return this.entries.filter(e => e.applied && e.scopes.includes(key));
    }
    future(key) {
      return this.entries
        .filter(
          e =>
            !e.applied &&
            (e.scopes.includes(key) ||
              (e.fallbackKey === key &&
                e.patches.length === 1 &&
                e.patches[0].type === 'entity' &&
                e.patches[0].before === null)),
        )
        .sort((a, b) => a.undoneAt - b.undoneAt);
    }
    record(before, after, label, key, group, extraScopes = []) {
      const patches = differences(before, after);
      if (!patches.length) return;
      const scopes = new Set([
        ...extraScopes,
        ...patches.filter(p => p.type === 'entity').map(p => scope(p.project, KIND[p.key], p.id)),
      ]);
      if (!(patches.length === 1 && patches[0].type === 'entity' && patches[0].before === null)) scopes.add(key);
      this.entries = this.entries.filter(e => e.applied || !e.scopes.some(s => scopes.has(s)));
      const last = this.entries.at(-1),
        path = p => [p.type, p.project, p.key, p.id].join('|');
      if (
        group &&
        last?.group === group &&
        last.applied &&
        last.scopes.includes(key) &&
        last.patches.length === patches.length &&
        last.patches.every(p => patches.some(q => path(p) === path(q)))
      ) {
        for (const p of last.patches) p.after = copy(patches.find(q => path(p) === path(q)).after);
        if (last.patches.every(p => same(p.before, p.after))) this.entries.pop();
        return;
      }
      this.entries.push({
        id: ++this.serial,
        label,
        scopes: [...scopes],
        fallbackKey: key,
        patches,
        group,
        applied: true,
        undoneAt: 0,
      });
      if (this.entries.length > 140) this.entries.shift();
    }
    apply(doc, key, id, redo = false) {
      const available = redo ? this.future(key) : this.past(key),
        target = available.findIndex(e => e.id === id);
      if (target < 0)
        throw Error(
          tr('Dieser Bearbeitungsschritt ist nicht mehr verfügbar.', 'This edit step is no longer available.'),
        );
      const entries = available.slice(target).reverse(),
        next = copy(doc);
      for (const e of entries) {
        const list = redo ? e.patches : [...e.patches].reverse();
        for (const patch of list) {
          if (!same(current(next, patch), redo ? patch.before : patch.after))
            throw Error(
              tr(
                'Dieser Schritt betrifft auch später bearbeitete Inhalte. Diese Änderungen zuerst rückgängig machen; andere Zeichnungen bleiben erhalten.',
                'This step also affects content edited later. Undo those changes first; other drawings are kept.',
              ),
            );
          const value = redo ? patch.after : patch.before;
          put(next, patch, value);
          if (patch.type === 'entity') {
            const prefix = patch.project + '/' + patch.id + '/';
            if (value === null && next.analysisResults)
              for (const k of Object.keys(next.analysisResults))
                if (k.startsWith(prefix)) delete next.analysisResults[k];
            if (!redo && patch.after === null && patch.deletedAnalysis)
              next.analysisResults = { ...next.analysisResults, ...copy(patch.deletedAnalysis) };
          }
        }
      }
      for (const e of entries) {
        e.applied = redo;
        e.undoneAt = redo ? 0 : ++this.undoSerial;
      }
      return {
        document: next,
        label: entries.at(-1).label,
        count: entries.length,
        fallbackKey: entries.at(-1).fallbackKey,
        created: redo ? entries.flatMap(e => e.patches).find(p => p.type === 'entity' && p.before === null) : null,
        restored: !redo ? entries.flatMap(e => e.patches).find(p => p.type === 'entity' && p.after === null) : null,
      };
    }
  }
  const api = { History, scope, differences, same, KIND };
  root.StudioHistory = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
