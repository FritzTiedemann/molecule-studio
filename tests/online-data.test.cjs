'use strict';
// The polymer editor's online data (desktop/online-data.cjs, 5.8.0), without the network: a stand-in fetch answers as
// the services do (shapes as seen from RCSB, UniProt, AlphaFold DB, ENA and RNAcentral on 28.11.2026), and the
// failures a network brings: offline, 404, 429, a web page instead of data, a redirect elsewhere, too large.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { OnlineData, classify } = require('../desktop/online-data.cjs');

function reply(body, { status = 200, type = 'application/json', url, headers = {} } = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    url,
    headers: { get: k => ({ 'content-type': type, ...headers })[k.toLowerCase()] ?? null },
    arrayBuffer: async () => Buffer.from(text),
  };
}
function service(routes) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, method: init?.method || 'GET', body: init?.body });
    for (const [pattern, answer] of routes)
      if (pattern.test(url))
        return typeof answer === 'function' ? answer(url, init, calls) : { ...answer, url: answer.url || url };
    return reply({}, { status: 404, url });
  };
  return { data: new OnlineData({ fetch, version: 'test' }), calls };
}
const UNIPROT = {
  primaryAccession: 'P69905',
  entryType: 'UniProtKB reviewed (Swiss-Prot)',
  proteinDescription: { recommendedName: { fullName: { value: 'Hemoglobin subunit alpha' } } },
  organism: { scientificName: 'Homo sapiens' },
  sequence: { value: 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHF', length: 47 },
  entryAudit: { sequenceVersion: 2 },
  features: [
    { type: 'Chain', location: { start: { value: 2 }, end: { value: 47 } }, description: 'Hemoglobin subunit alpha' },
    { type: 'Helix', location: { start: { value: 5 }, end: { value: 900 } } },
  ],
};

test('Was eingetippt wurde: Kennungen der Quellen oder freier Text', () => {
  assert.deepEqual(classify('4hhb'), { kind: 'pdb', id: '4HHB' });
  assert.deepEqual(classify('P69905'), { kind: 'uniprot', id: 'P69905' });
  assert.deepEqual(classify('AF-P69905-F1'), { kind: 'alphafold', id: 'P69905' });
  assert.deepEqual(classify('URS000075C808_9606'), { kind: 'rnacentral', id: 'URS000075C808_9606' });
  assert.deepEqual(classify('J01636'), { kind: 'ena', id: 'J01636' });
  assert.deepEqual(classify('Hämoglobin Mensch'), { kind: 'text', text: 'Hämoglobin Mensch' });
  assert.throws(() => classify('   '), /EMPTY/);
});

test('UniProt: Sequenz, Version und nur Merkmale innerhalb der Sequenz', async () => {
  const { data, calls } = service([[/rest\.uniprot\.org\/uniprotkb\/P69905\.json/, reply(UNIPROT)]]);
  const r = await data.run('uniprot', { id: 'p69905' });
  assert.equal(r.sequence.length, 47);
  assert.equal(r.version, 2);
  assert.equal(r.reviewed, true);
  assert.deepEqual(
    r.features.map(f => f.type),
    ['Chain'],
  );
  assert.match(calls[0].url, /^https:\/\/rest\.uniprot\.org\//);
  // A second request for the same entry comes from the session cache.
  await data.run('uniprot', { id: 'P69905' });
  assert.equal(calls.length, 1);
});

test('Textsuche fragt UniProt (geprüfte Einträge) und die PDB, nur mit dem Suchtext', async () => {
  const { data, calls } = service([
    [/uniprotkb\/search/, reply({ results: [UNIPROT] })],
    [/search\.rcsb\.org/, reply({ result_set: [{ identifier: '4HHB' }, { identifier: '<script>' }] })],
    [
      /data\.rcsb\.org\/rest\/v1\/core\/entry\/4HHB/,
      reply({
        rcsb_id: '4HHB',
        struct: { title: 'DEOXYHAEMOGLOBIN' },
        exptl: [{ method: 'X-RAY DIFFRACTION' }],
        rcsb_entry_info: { resolution_combined: [1.74] },
      }),
    ],
  ]);
  const rows = await data.search('haemoglobin');
  assert.deepEqual(
    rows.map(r => r.source + ':' + r.id),
    ['uniprot:P69905', 'pdb:4HHB'],
  );
  assert.match(decodeURIComponent(calls.find(c => /uniprot/.test(c.url)).url), /\(haemoglobin\) AND \(reviewed:true\)/);
  assert.equal(JSON.parse(calls.find(c => /search\.rcsb/.test(c.url)).body).query.parameters.value, 'haemoglobin');
  assert.equal(calls.length, 3, 'keine Abfrage für eine unpassende Kennung');
});

test('PDB-Struktur und AlphaFold-Modell: mmCIF von den erwarteten Adressen', async () => {
  const cif = 'data_1CRN\n_entry.id 1CRN\n';
  const { data } = service([
    [
      /data\.rcsb\.org\/rest\/v1\/core\/entry\/1CRN/,
      reply({ rcsb_id: '1CRN', struct: { title: 'CRAMBIN' }, exptl: [{ method: 'X-RAY DIFFRACTION' }] }),
    ],
    [/files\.rcsb\.org\/download\/1CRN\.cif/, reply(cif, { type: 'chemical/x-mmcif' })],
    [
      /alphafold\.ebi\.ac\.uk\/api\/prediction\/P69905/,
      reply([
        {
          entryId: 'AF-P69905-F1',
          cifUrl: 'https://alphafold.ebi.ac.uk/files/AF-P69905-F1-model_v6.cif',
          latestVersion: 6,
          uniprotSequence: 'MVL',
        },
      ]),
    ],
    [/alphafold\.ebi\.ac\.uk\/files\//, reply('data_AF\n', { type: 'text/plain' })],
  ]);
  const pdb = await data.run('pdb', { id: '1crn' });
  assert.equal(pdb.text, cif);
  assert.match(pdb.license, /CC0/);
  const af = await data.run('alphafold', { id: 'P69905' });
  assert.equal(af.version, 6);
  assert.match(af.license, /CC BY 4\.0/);
});

test('Fehler eines Netzes: offline, 404, Webseite statt Daten, fremde Umleitung, zu groß, 429 mit einem neuen Versuch', async () => {
  const offline = new OnlineData({
    fetch: async () => {
      throw new TypeError('net::ERR_INTERNET_DISCONNECTED');
    },
  });
  await assert.rejects(offline.run('uniprot', { id: 'P69905' }), e => e.code === 'OFFLINE');
  const { data: d1 } = service([]);
  await assert.rejects(d1.run('pdb', { id: '9XXX' }), e => e.code === 'NOT_FOUND');
  const { data: d2 } = service([[/uniprot/, reply('<html>Wartung</html>', { type: 'text/html' })]]);
  await assert.rejects(d2.run('uniprot', { id: 'P69905' }), e => e.code === 'HTML');
  const { data: d3 } = service([[/uniprot/, reply(UNIPROT, { url: 'https://example.com/elsewhere' })]]);
  await assert.rejects(d3.run('uniprot', { id: 'P69905' }), e => e.code === 'REDIRECT');
  const { data: d4 } = service([
    [/core\/entry/, reply({ rcsb_id: '1ABC' })],
    [/files\.rcsb/, reply('x', { type: 'text/plain', headers: { 'content-length': String(30 * 1024 * 1024) } })],
  ]);
  await assert.rejects(d4.run('pdb', { id: '1ABC' }), e => e.code === 'TOO_BIG');
  let n = 0;
  const { data: d5 } = service([
    [/uniprot/, () => (++n === 1 ? reply({}, { status: 429, headers: { 'retry-after': '0' } }) : reply(UNIPROT))],
  ]);
  assert.equal((await d5.run('uniprot', { id: 'P69905' })).id, 'P69905');
  assert.equal(n, 2);
  const { data: d6 } = service([[/alphafold/, reply([{ cifUrl: 'https://evil.example/x.cif' }])]]);
  await assert.rejects(d6.run('alphafold', { id: 'P69905' }), e => e.code === 'HOST');
  await assert.rejects(d6.run('pdb', { id: '../etc' }), e => e.code === 'BAD_ID');
  await assert.rejects(d6.run('download', { id: 'x' }), e => e.code === 'NO_SUCH_ACTION');
});

test('Struktur zu einer Sequenz: gemessene PDB-Einträge vor AlphaFold, Identität und Abdeckung; ESMFold bis 400', async () => {
  const seq = 'MVLSPADKTNVKAAWGKVGAHAGEYGAEALERMFLSFPTTKTYFPHF';
  const match = (identity, beg, end) => ({
    services: [
      {
        nodes: [{ match_context: [{ sequence_identity: identity, query_beg: beg, query_end: end, query_length: 47 }] }],
      },
    ],
  });
  const { data, calls } = service([
    [
      /search\.rcsb\.org/,
      (url, init) =>
        /experimental/.test(init.body)
          ? reply({
              result_set: [
                { identifier: '2HHB_1', ...match(0.9, 1, 47) },
                { identifier: '1A3N_1', ...match(1, 1, 47) },
                { identifier: '1A3N_2', ...match(1, 1, 47) },
              ],
            })
          : reply({ result_set: [{ identifier: 'AF_AFP69905F1_1', ...match(1, 1, 47) }] }),
    ],
    [
      /core\/entry\/2HHB/,
      reply({ rcsb_id: '2HHB', struct: { title: 'HEMOGLOBIN' }, exptl: [{ method: 'X-RAY DIFFRACTION' }] }),
    ],
    [
      /core\/entry\/1A3N/,
      reply({
        rcsb_id: '1A3N',
        struct: { title: 'DEOXY HUMAN HEMOGLOBIN' },
        exptl: [{ method: 'X-RAY DIFFRACTION' }],
        rcsb_entry_info: { resolution_combined: [1.8] },
      }),
    ],
    [/uniprotkb\/P69905\.json/, reply(UNIPROT)],
    [
      /api\.esmatlas\.com/,
      reply('HEADER\nATOM      1  N   MET A   1       0.000   0.000   0.000  1.00  0.80           N\n', {
        type: 'text/plain',
      }),
    ],
  ]);
  const rows = await data.run('sequenceSearch', { sequence: seq });
  assert.deepEqual(
    rows.map(r => r.source + ':' + r.id),
    ['pdb:1A3N', 'pdb:2HHB', 'alphafold:P69905'],
  );
  assert.equal(rows[0].measured, true);
  assert.equal(rows[2].measured, false);
  assert.equal(rows[0].coverage, 1);
  // The sequence is what is sent, to the RCSB search only.
  assert.equal(JSON.parse(calls.find(c => /search\.rcsb/.test(c.url)).body).query.parameters.value, seq);
  await assert.rejects(data.run('sequenceSearch', { sequence: 'MKT' }), e => e.code === 'SHORT_SEQUENCE');
  const esm = await data.run('esmfold', { sequence: seq });
  assert.match(esm.text, /^ATOM/m);
  assert.equal(calls.find(c => /esmatlas/.test(c.url)).body, seq);
  await assert.rejects(data.run('esmfold', { sequence: 'A'.repeat(401) }), e => e.code === 'LONG_FOR_ESM');
  await assert.rejects(data.run('esmfold', { sequence: 'MKXT' }), e => e.code === 'BAD_SEQUENCE');
});

test('Struktursuche (29.11.2026): die gesuchte Struktur selbst steht als erster Treffer da, mit der Zahl ihrer Modelle', async () => {
  const entry = (id, models, method) =>
    reply({
      rcsb_id: id,
      struct: { title: 'T ' + id },
      exptl: [{ method }],
      rcsb_entry_info: { deposited_model_count: models },
    });
  const { data } = service([
    [
      /search\.rcsb\.org/,
      reply({
        result_set: [
          { identifier: '2ABC.A', services: [{ nodes: [{ match_context: [{ tmscore: 0.91 }] }] }] },
          { identifier: '1JH4.A', services: [{ nodes: [{ match_context: [{ tmscore: 1 }] }] }] },
        ],
      }),
    ],
    [/entry\/1JH4/, entry('1JH4', 20, 'SOLUTION NMR')],
    [/entry\/2ABC/, entry('2ABC', 1, 'X-RAY DIFFRACTION')],
  ]);
  const hits = await data.run('structureSearch', { entry: '1JH4', chain: 'A' });
  assert.deepEqual(
    hits.map(h => [h.id, !!h.self, h.models]),
    [
      ['1JH4', true, 20],
      ['2ABC', false, 1],
    ],
  );
});
