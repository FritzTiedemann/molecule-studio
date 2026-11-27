const { test } = require('node:test'),
  assert = require('node:assert/strict');
const L = require('../src/vendor/document-library.js'),
  { History, scope } = require('../src/vendor/document-history.js');
global.StudioBonding = require('../src/vendor/bonding.js');
global.StudioGeometry = require('../src/vendor/geometry.js');
global.StudioPresentation = require('../src/vendor/presentation.js');
global.StudioAnnotations = require('../src/vendor/annotations.js');
const D = (global.ChemDraw = require('../src/vendor/engine.js'));
global.StudioObjects = { supports: () => false };
require('../src/vendor/scene-joints.js');
const graph = () => ({
    atoms: [
      { id: 'c', element: 'C', x: 0, y: 0 },
      { id: 'o', element: 'O', x: 40, y: 0 },
    ],
    bonds: [{ id: 'b', a: 'c', b: 'o', order: 1 }],
  }),
  project = () => ({
    id: 'p',
    molecules: [
      { id: 'a', name: 'Ethanol', graph: graph() },
      { id: 'b', name: 'Wasser', graph: graph() },
    ],
    reactions: [{ id: 'r', name: 'Reaktion', objects: [] }],
    folders: [],
  }),
  molecule = () => ({
    id: 'm',
    kind: 'molecule',
    graph: graph(),
    x: 100,
    y: 80,
    scale: 1.4,
    name: 'Ethanol',
    showLabel: true,
  });
test('folders accept molecules and schemas, reject unknown destinations without losing drawings', () => {
  const p = project();
  L.createFolder(p, 'Versuch A', 'f');
  L.move(p, 'molecule', 'a', 'f');
  L.move(p, 'schema', 'r', 'f');
  assert.equal(p.molecules[0].folderId, 'f');
  assert.equal(p.reactions[0].folderId, 'f');
  const before = structuredClone(p);
  assert.throws(() => L.move(p, 'molecule', 'b', 'missing'), /vorhanden/);
  assert.deepEqual(p, before);
});
test('folder names are deliberate and duplicate names and empty names are explained', () => {
  const p = project();
  L.createFolder(p, '  Synthese  ', 'f');
  assert.equal(p.folders[0].name, 'Synthese');
  assert.throws(() => L.createFolder(p, 'synthese', 'f2'), /bereits/);
  assert.throws(() => L.renameFolder(p, 'f', ' '), /Namen/);
  L.renameFolder(p, 'f', 'Praktikum');
  assert.equal(p.folders[0].name, 'Praktikum');
});
test('dissolving a folder preserves the complete chemistry and both drawing types', () => {
  const p = project();
  L.createFolder(p, 'Versuch', 'f');
  L.move(p, 'molecule', 'a', 'f');
  L.move(p, 'schema', 'r', 'f');
  const g = structuredClone(p.molecules[0].graph);
  L.dissolve(p, 'f');
  assert.equal(p.folders.length, 0);
  assert.equal(p.molecules.length, 2);
  assert.equal(p.reactions.length, 1);
  assert(!p.molecules[0].folderId && !p.reactions[0].folderId);
  assert.deepEqual(p.molecules[0].graph, g);
});
test('old documents and orphaned folder references keep their drawings visible', () => {
  const p = project();
  delete p.folders;
  p.molecules[0].folderId = 'lost';
  L.normalize(p);
  assert.deepEqual(p.folders, []);
  assert(!p.molecules[0].folderId);
  assert.equal(p.molecules.length, 2);
  assert.throws(
    () =>
      L.normalize({
        ...project(),
        folders: [
          { id: 'f', name: 'A' },
          { id: 'f', name: 'B' },
        ],
      }),
    /eindeutigen/,
  );
});
test('mechanism folders use the overall reaction and repeated generations receive unique names', () => {
  const p = project(),
    name = L.mechanismName(p, 'Brompropan aus Propanol', [], 'Substitution');
  assert.equal(name, 'Brompropan aus Propanol · Mechanismus');
  L.createFolder(p, name, 'f');
  assert.equal(L.mechanismName(p, 'Brompropan aus Propanol', [], 'Substitution'), name + ' (2)');
  assert.equal(
    L.mechanismName(
      p,
      'Neues Schema',
      [
        { name: 'Propanol', role: 'reactant' },
        { name: 'HBr', role: 'reactant' },
        { name: 'Brompropan', role: 'product' },
        { name: 'Säure', role: 'reagent' },
      ],
      'SN2',
    ),
    'Propanol + HBr → Brompropan · Mechanismus',
  );
});
test('deleting a drawing restores its own compressed analyses on undo without touching another analysis', () => {
  const before = {
      projects: [project()],
      analysisResults: { 'p/a/': { names: { data: 'compressed A' } }, 'p/b/': { names: { data: 'compressed B' } } },
    },
    after = structuredClone(before),
    h = new History();
  after.projects[0].molecules.shift();
  delete after.analysisResults['p/a/'];
  h.record(before, after, 'Molekül löschen', scope('p', 'molecule', 'a'), undefined, [scope('p', 'molecule', 'b')]);
  assert.equal(h.past(scope('p', 'molecule', 'b')).length, 1);
  let restored = h.apply(after, scope('p', 'molecule', 'b'), h.entries[0].id);
  assert.equal(restored.restored.id, 'a');
  assert.deepEqual(restored.document.analysisResults, before.analysisResults);
  let removed = h.apply(restored.document, scope('p', 'molecule', 'a'), h.entries[0].id, true).document;
  assert(!removed.analysisResults['p/a/']);
  assert.deepEqual(removed.analysisResults['p/b/'], before.analysisResults['p/b/']);
});
test('folder and contents deletion is one reversible action including object analysis records', () => {
  const p = project();
  L.createFolder(p, 'Mechanismus', 'f');
  L.move(p, 'molecule', 'a', 'f');
  L.move(p, 'schema', 'r', 'f');
  const before = { projects: [p], analysisResults: { 'p/r/obj': { surface: { data: 'computed' } } } },
    after = structuredClone(before);
  after.projects[0].folders = [];
  after.projects[0].molecules.shift();
  after.projects[0].reactions = [];
  after.analysisResults = {};
  const h = new History();
  h.record(before, after, 'Ordner löschen', scope('p', 'molecule', 'b'));
  const restored = h.apply(after, scope('p', 'molecule', 'b'), h.entries[0].id).document;
  assert.deepEqual(restored, before);
});
test('label offset moves only the label and export bounds contain it above and beside the molecule', () => {
  const o = molecule(),
    before = structuredClone(o),
    base = D.labelBounds(o);
  o.labelOffset = { x: -190, y: -220 };
  const label = D.labelBounds(o),
    b = D.objectBounds(o);
  assert.equal(label.cx, base.cx - 190);
  assert.equal(label.baseline, base.baseline - 220);
  assert(b.x <= label.x && b.y <= label.y && b.x + b.w >= label.x + label.w && b.y + b.h >= label.y + label.h);
  const svg = D.reactionSVG({ objects: [o] });
  assert(svg.includes('data-molecule-label="m"'));
  assert(svg.includes('x="' + label.cx + '" y="' + label.baseline + '"'));
  assert.deepEqual(o.graph, before.graph);
  assert.equal(o.x, before.x);
  assert.equal(o.y, before.y);
});
test('visible generated labels can be picked without an explicit label field; reset is exact', () => {
  const o = molecule(),
    base = D.objectBounds(o);
  o.labelOffset = { x: 160, y: -70 };
  let b = D.labelBounds(o);
  assert.equal(D.pickObject([o], { x: b.cx, y: b.baseline - 6 }).id, 'm');
  delete o.labelOffset;
  assert.deepEqual(D.objectBounds(o), base);
  o.showLabel = false;
  assert.equal(D.labelBounds(o), null);
});
test('moving a molecule carries its relative label and preserves the chosen offset', () => {
  const o = molecule();
  o.labelOffset = { x: 35, y: 28 };
  const before = D.labelBounds(o);
  D.translateObject(o, 60, -40);
  const after = D.labelBounds(o);
  assert.equal(after.cx - before.cx, 60);
  assert.equal(after.baseline - before.baseline, -40);
  assert.deepEqual(o.labelOffset, { x: 35, y: 28 });
});
test('label placement cannot move docking ports or the molecular axis', () => {
  const o = molecule(),
    ports = StudioJoints.ports(o);
  o.labelOffset = { x: 350, y: -90 };
  assert.deepEqual(StudioJoints.ports(o), ports);
});
test('invalid saved label coordinates fall back safely and captions escape markup', () => {
  const o = molecule(),
    before = D.labelBounds(o);
  o.labelOffset = { x: 'wrong', y: Infinity };
  assert.deepEqual(D.labelBounds(o), before);
  o.label = '<script>&"';
  const svg = D.reactionSVG({ objects: [o] });
  assert(!svg.includes('<script>'));
  assert(svg.includes('&lt;script&gt;'));
  assert(!svg.includes('NaN'));
});
