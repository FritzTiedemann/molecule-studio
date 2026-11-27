const { test } = require('node:test'),
  assert = require('node:assert/strict');
const B = (global.StudioBonding = require('../src/vendor/bonding.js')),
  U = require('../src/vendor/orbital-ui.js'),
  D = require('../src/vendor/engine.js');
test('docking clears complex brackets and charge while captions do not move the molecular axis', () => {
  require('../src/vendor/scene-joints.js');
  const J = global.StudioJoints;
  for (const scale of [0.6, 1, 1.4]) {
    const g = complex(),
      o = { id: 'm', kind: 'molecule', graph: g, x: 15, y: 20, scale, dockSpacing: 0 },
      box = D.depictionLayout(g).coordination[0].box,
      p = J.ports(o)[1];
    assert(p.x + 1e-8 >= o.x + (box.x + box.w) * scale);
    const y = p.y;
    o.showLabel = true;
    o.name = 'Complex with long caption';
    assert.equal(J.ports(o)[1].y, y);
  }
});
test('new project format preserves typed bonds and is writable; older projects remain readable', async () => {
  const fs = require('node:fs/promises'),
    path = require('node:path'),
    { ProjectFiles } = require('../desktop/files.cjs'),
    root = path.resolve(__dirname, '../.test-data/format48');
  await fs.mkdir(root, { recursive: true });
  const p = path.join(root, 'complex.molstudio'),
    files = new ProjectFiles(root),
    doc = {
      formatVersion: 3,
      appVersion: '4.8.0',
      projects: [
        { id: 'p', name: 'Koordination', molecules: [{ id: 'm', name: 'Probe', graph: complex() }], reactions: [] },
      ],
    };
  await files.save(null, doc, p);
  const r = await files.open(p);
  assert.equal(r.readonly, false);
  assert.deepEqual(r.document, doc);
  doc.formatVersion = 2;
  await files.save(null, doc, path.join(root, 'old.molstudio'));
  assert.equal((await files.open(path.join(root, 'old.molstudio'))).readonly, false);
});
function complex() {
  return {
    atoms: [
      { id: 'm', element: 'Cu', x: 0, y: 0, charge: 2, noImplicit: true },
      { id: 'n', element: 'N', x: 64, y: 0, explicitHs: 3, noImplicit: true },
    ],
    bonds: [{ id: 'b', a: 'n', b: 'm', kind: 'coordinate', order: 1 }],
  };
}
test('directed donation preserves ligand H; ionic and hydrogen contacts contribute zero valence', () => {
  let g = complex();
  assert.equal(B.contribution(g.bonds[0], 'n'), 0);
  assert.equal(D.implicitH(g, g.atoms[1]), 3);
  g.atoms[1].noImplicit = false;
  g.atoms[1].explicitHs = 0;
  assert.equal(D.implicitH(g, g.atoms[1]), 3);
  for (const kind of ['ionic', 'hydrogen']) {
    g.bonds[0].kind = kind;
    assert.equal(B.contribution(g.bonds[0], 'n'), 0);
    assert.equal(B.contribution(g.bonds[0], 'm'), 0);
    assert.equal(D.implicitH(g, g.atoms[1]), 3);
  }
});
test('complex brackets show total charge while preserving atomic charges and identities', () => {
  const g = complex(),
    before = JSON.stringify(g),
    svg = D.graphSVG(g);
  assert(svg.includes('coordination-bracket'));
  assert(svg.includes('coordination-charge'));
  assert(svg.includes('2+'));
  assert.equal(JSON.stringify(g), before);
  const original = D.bounds(g);
  g.presentation = { coordinationBrackets: false };
  assert(!D.graphSVG(g).includes('coordination-bracket'));
  assert(D.bounds(g).w < original.w);
});
test('coordinate line versus arrow and two contact types remain visually and semantically distinct', () => {
  for (const kind of ['coordinate', 'ionic', 'hydrogen']) {
    const g = complex();
    g.bonds[0].kind = kind;
    const svg = D.graphSVG(g);
    if (kind === 'coordinate') {
      assert(!svg.includes('coordinate-arrow'));
      g.bonds[0].coordinateStyle = 'arrow';
      assert(D.graphSVG(g).includes('coordinate-arrow'));
    } else {
      assert(svg.includes('noncovalent-contact ' + kind));
      assert(!svg.includes('coordination-bracket'));
    }
  }
});
test('changing bond semantics removes stale stereochemistry and resets noncovalent multiplicity', () => {
  const g = complex(),
    b = g.bonds[0];
  b.order = 3;
  g.atoms[0].chiral = 'CHI_SQUAREPLANAR';
  g.atoms[0].chiralPermutation = 2;
  B.setKind(g, b, 'ionic');
  assert.equal(b.order, 1);
  assert(!g.atoms[0].chiral);
  assert(!g.atoms[0].chiralPermutation);
  assert.throws(() => B.setKind(g, b, 'made-up'));
});
test('copying a complex rekeys all atom and bond references and retains typed donation', () => {
  const g = complex(),
    copy = D.freshGraph(g);
  assert.equal(copy.bonds[0].kind, 'coordinate');
  assert.notEqual(copy.atoms[0].id, g.atoms[0].id);
  assert(copy.atoms.some(a => a.id === copy.bonds[0].a));
  assert.equal(B.groups(copy)[0].charge, 2);
});
test('all potential scales use the same explicit endpoint and zero colors for legends and 3D interpolation', () => {
  for (const p of U.palettes) {
    assert.equal(U.color(p.id, 0), p.colors[0]);
    assert.equal(U.color(p.id, 1), p.colors.at(-1));
    assert.match(U.color(p.id, 0.5), /^#[a-f0-9]{6}$/);
  }
  assert.equal(U.color('rwb', 0.5), '#ffffff');
  assert.equal(U.color('jet', 0), '#000080');
  assert.equal(U.color('jet', 1), '#800000');
  assert.equal(U.label(4, 4), 'HOMO');
  assert.equal(U.label(5, 4), 'LUMO');
  assert.equal(U.label(0, 4), 'HOMO−4');
  assert.equal(U.label(7, 4), 'LUMO+2');
});
