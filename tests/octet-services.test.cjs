'use strict';
// The drawing editor's online services and file helpers (desktop/octet-services.cjs, desktop/connection-table.cjs).
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const {
  OctetServices,
  searchUrl,
  pubchemPage,
  casIn,
  structureOf,
  encode,
  make3mf,
} = require('../desktop/octet-services.cjs');
const { ctToMolfile } = require('../desktop/connection-table.cjs');

test('search addresses carry the structure, encoded, and nothing else', () => {
  const reaxys = searchUrl({ site: 'reaxys', smiles: 'CC(=O)Oc1ccccc1C(=O)O', exact: false }, '5.6.5');
  assert.ok(reaxys.startsWith('https://www.reaxys.com/reaxys/secured/hopinto.do?context=S&query=SMILES%3D%27CC%28'));
  assert.ok(
    reaxys.includes('&options=substructure,isotopes,') && reaxys.endsWith('&origin=MoleculeStudio5%2E6%2E5&ln='),
  );
  assert.ok(searchUrl({ site: 'reaxys', smiles: 'CCO', role: 'product' }).includes('?context=R&'));
  assert.throws(() => searchUrl({ site: 'reaxys', smiles: 'CCO', role: 'reagent;rm' }));
  assert.strictEqual(
    searchUrl({ site: 'pubchem', smiles: 'C#N', exact: true }),
    'https://pubchem.ncbi.nlm.nih.gov/#query=C%23N&input_type=smiles',
  );
  assert.strictEqual(searchUrl({ site: 'scifinder', smiles: 'C' }), 'https://scifinder-n.cas.org/');
  assert.strictEqual(searchUrl({ site: 'scholar', text: 'aspirin' }), 'https://scholar.google.com/scholar?q=aspirin');
  assert.strictEqual(searchUrl({ site: 'patents', text: 'a b' }), 'https://patents.google.com/?q=a%20b');
  assert.throws(() => searchUrl({ site: 'pubchem', molfile: 'x', smiles: 'C' }), /GENERIC/);
  assert.throws(() => searchUrl({ site: 'elsewhere', smiles: 'C' }));
  assert.throws(() => searchUrl({ site: 'reaxys', smiles: 'C'.repeat(1900) }), /TOO_LONG/);
  assert.ok([...encode("&x='y' %10")].every(c => /[A-Za-z0-9%]/.test(c)));
});

test('only a PubChem compound number opens a PubChem page', () => {
  assert.strictEqual(pubchemPage('2244'), 'https://pubchem.ncbi.nlm.nih.gov/compound/2244');
  assert.throws(() => pubchemPage('2244/../x'));
});

test("PubChem's answers: one structure, a valid CAS number", () => {
  assert.strictEqual(structureOf('CCO\n'), 'CCO');
  assert.strictEqual(structureOf('CCO\nCCO\n'), 'CCO');
  assert.throws(() => structureOf('CCO\nCOC\n'), /SEVERAL/);
  assert.throws(() => structureOf('<html>'), /UNREACHED/);
  assert.strictEqual(casIn('Aspirin\n50-78-2\n'), '50-78-2');
  assert.strictEqual(casIn('50-78-3\n'), null); // wrong check digit
});

test('look-ups send what the user chose and read only what fits', async () => {
  const asked = [];
  const services = new OctetServices({
    version: '5.6.5',
    open: async () => {},
    fetch: async (url, init) => {
      asked.push([url, init]);
      if (url.endsWith('/synonyms/TXT')) return new Response('Ethanol\n64-17-5\n');
      if (url.includes('/cids/TXT')) return new Response('702\n');
      if (url.includes('pug_view')) return new Response('{"Record":{}}');
      return new Response('CCO\n');
    },
  });
  assert.strictEqual(await services.cas('LFQSCWFLJHTTHZ-UHFFFAOYSA-N'), '64-17-5');
  assert.strictEqual(await services.cas('not a key'), null);
  assert.strictEqual(await services.structure('ethanol'), 'CCO');
  assert.strictEqual(asked.at(-1)[1].body, 'name=ethanol');
  assert.strictEqual(asked.at(-1)[1].headers['User-Agent'], 'Molecule Studio 5.6.5');
  assert.ok((await services.hazards('LFQSCWFLJHTTHZ-UHFFFAOYSA-N')).includes('Record'));
  const failing = new OctetServices({ fetch: async () => new Response('x', { status: 500 }), open: async () => {} });
  await assert.rejects(failing.cas('LFQSCWFLJHTTHZ-UHFFFAOYSA-N'), /UNREACHED/);
});

test('a 3MF file is a zip with the model and its two package parts', () => {
  const bytes = make3mf('<model/>');
  assert.strictEqual(bytes.readUInt32LE(0), 0x04034b50);
  const names = [];
  for (let at = 0; bytes.readUInt32LE(at) === 0x04034b50;) {
    const packed = bytes.readUInt32LE(at + 18),
      length = bytes.readUInt16LE(at + 26),
      name = bytes.subarray(at + 30, at + 30 + length).toString();
    const data = zlib.inflateRawSync(bytes.subarray(at + 30 + length, at + 30 + length + packed));
    assert.strictEqual(zlib.crc32(data), bytes.readUInt32LE(at + 14));
    if (name === '3D/3dmodel.model') assert.strictEqual(data.toString(), '<model/>');
    names.push(name);
    at += 30 + length + packed;
  }
  assert.deepStrictEqual(names, ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model']);
});

test('a connection table opens as a molfile', () => {
  const molfile = ctToMolfile('ethanol\n3 2\n0 0 0 C\n1.5 0 0 C\n2.2 1.2 0 O\n1 2 1\n2 3 1\n');
  const lines = molfile.split('\n');
  assert.strictEqual(lines[0], 'ethanol');
  assert.ok(lines[3].startsWith('  3  2') && lines[3].endsWith('V2000'));
  assert.ok(lines[6].includes(' O   '));
  assert.ok(molfile.includes('  2  3  1') && molfile.trimEnd().endsWith('M  END'));
  assert.throws(() => ctToMolfile('x\n1 0\n0 0 0 Xx\n'));
  assert.throws(() => ctToMolfile('x\n2 1\n0 0 0 C\n1 0 0 C\n1 1 1\n'));
});
