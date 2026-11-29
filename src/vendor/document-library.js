(function (root) {
  'use strict';
  const tr = (de, en) => (root.StudioLabel ? root.StudioLabel(de, en) : de);
  // The project's lists of drawings, by kind (polymers since 5.8.0).
  const KEYS = { molecule: 'molecules', schema: 'reactions', polymer: 'polymers' };
  const all = p => [...(p.molecules || []), ...(p.reactions || []), ...(p.polymers || [])];
  const rows = (p, kind) => {
    if (!['molecule', 'schema', 'polymer'].includes(kind))
      throw Error(tr('Unbekannte Zeichnungsart.', 'Unknown kind of drawing.'));
    const key = KEYS[kind];
    p[key] ??= [];
    return p[key];
  };
  function normalize(p) {
    p.folders ??= [];
    p.polymers ??= [];
    if (!Array.isArray(p.folders) || p.folders.length > 2000)
      throw Error(tr('Die Ordnerliste ist nicht lesbar.', 'The folder list cannot be read.'));
    const ids = new Set();
    for (const f of p.folders) {
      if (!f || typeof f.id !== 'string' || !f.id || typeof f.name !== 'string' || !f.name.trim() || ids.has(f.id))
        throw Error(tr('Ein Ordner enthält keine eindeutigen Angaben.', 'A folder has no clear details.'));
      ids.add(f.id);
    }
    for (const item of all(p)) if (item.folderId && !ids.has(item.folderId)) delete item.folderId;
    return p;
  }
  function name(value) {
    const n = String(value || '').trim();
    if (!n || n.length > 160) throw Error('Einen Namen mit 1 bis 160 Zeichen eingeben.');
    return n;
  }
  function checkFolder(p, id) {
    if (id && !p.folders?.some(f => f.id === id))
      throw Error(tr('Der gewählte Ordner ist nicht mehr vorhanden.', 'The chosen folder no longer exists.'));
  }
  function createFolder(p, value, id) {
    const n = name(value);
    if (p.folders?.some(f => f.name.toLocaleLowerCase('de') === n.toLocaleLowerCase('de')))
      throw Error('Ein Ordner mit diesem Namen ist bereits vorhanden.');
    p.folders ??= [];
    if (p.folders.length >= 2000) throw Error('Zu viele Ordner in diesem Projekt.');
    p.folders.push({ id, name: n });
    return id;
  }
  function renameFolder(p, id, value) {
    const f = p.folders?.find(f => f.id === id);
    if (!f) throw Error(tr('Der Ordner ist nicht mehr vorhanden.', 'The folder no longer exists.'));
    const n = name(value);
    if (p.folders.some(f => f.id !== id && f.name.toLocaleLowerCase('de') === n.toLocaleLowerCase('de')))
      throw Error('Ein Ordner mit diesem Namen ist bereits vorhanden.');
    f.name = n;
  }
  function move(p, kind, id, folderId) {
    checkFolder(p, folderId);
    const item = rows(p, kind).find(x => x.id === id);
    if (!item) throw Error(tr('Die Zeichnung ist nicht mehr vorhanden.', 'The drawing no longer exists.'));
    if (folderId) item.folderId = folderId;
    else delete item.folderId;
  }
  function rename(p, kind, id, value) {
    const item = rows(p, kind).find(x => x.id === id);
    if (!item) throw Error(tr('Die Zeichnung ist nicht mehr vorhanden.', 'The drawing no longer exists.'));
    item.name = name(value);
  }
  function dissolve(p, id) {
    checkFolder(p, id);
    for (const x of all(p)) if (x.folderId === id) delete x.folderId;
    p.folders = p.folders.filter(f => f.id !== id);
  }
  function uniqueFolderName(p, value) {
    const base = name(value),
      used = new Set((p.folders || []).map(f => f.name.toLocaleLowerCase('de')));
    let n = base,
      i = 2;
    while (used.has(n.toLocaleLowerCase('de'))) n = base.slice(0, 150) + ' (' + i++ + ')';
    return n;
  }
  function mechanismName(p, title, items, fallback) {
    let base = String(title || '').trim();
    if (!base || /^(Neues Schema|Reaktionsschema|Neue Reaktion)(\s+\d+)?$/i.test(base)) {
      const side = role =>
          (items || [])
            .filter(x => x.role === role)
            .map(x => String(x.name || '').trim())
            .filter(Boolean)
            .join(' + '),
        a = side('reactant'),
        b = side('product');
      base = a && b ? a + ' → ' + b : fallback || 'Reaktion';
    }
    return uniqueFolderName(p, base.slice(0, 140) + ' · Mechanismus');
  }
  const api = {
    KEYS,
    all,
    rows,
    normalize,
    name,
    checkFolder,
    createFolder,
    renameFolder,
    move,
    rename,
    dissolve,
    uniqueFolderName,
    mechanismName,
  };
  root.StudioLibrary = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
