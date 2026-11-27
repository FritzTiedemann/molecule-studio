'use strict';
// The Sequence tool's facts and DNA/RNA tools (octet/src/seqfacts.ts, 23.11.2026). Reference values:
// angiotensin II (DRVYIHPF) C50H71N13O12, average 1046.18 g/mol, monoisotopic 1045.5345 (PubChem CID 172198);
// bradykinin (RPPGFSPFR) C50H73N15O11, 1060.2 g/mol (PubChem CID 439201); the DNA 7-mer GATTACA 2104.4 g/mol as
// OligoCalc gives it (anhydrous, 5'-OH), Tm 18 °C by the Wallace rule.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
function load(file) {
  const pnpm = path.join(root, 'node_modules', '.pnpm');
  const dir = fs.readdirSync(pnpm).find(n => /^esbuild@\d/.test(n));
  const esbuild = require(path.join(pnpm, dir, 'node_modules', 'esbuild'));
  const out = esbuild.buildSync({
    entryPoints: [path.join(root, 'octet', 'src', file)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    logLevel: 'error',
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(module, module.exports, require);
  return module.exports;
}
const s = load('seqfacts.ts');
const parts = (kind, codes, start = false, end = false) => ({ kind, codes, start, end });
const mass = text => Number(/M ([\d.,]+) g\/mol/.exec(text)[1].replace(/,/g, ''));

test('Peptid: Formel und Massen wie PubChem', () => {
  const ang = parts('peptide', 'DRVYIHPF');
  assert.equal(s.formulaText(s.sequenceFormula(ang)), 'C₅₀H₇₁N₁₃O₁₂');
  const facts = s.sequenceFacts(ang, true);
  assert.ok(Math.abs(mass(facts[2]) - 1046.18) < 0.05, facts[2]);
  assert.ok(Math.abs(Number(/([\d.,]+)$/.exec(facts[3])[1].replace(/,/g, '')) - 1045.5345) < 0.002, facts[3]);
  assert.equal(s.formulaText(s.sequenceFormula(parts('peptide', 'RPPGFSPFR'))), 'C₅₀H₇₃N₁₅O₁₁');
});

test('Peptid-Enden: Acetyl +C2H2O, Amid tauscht OH gegen NH2', () => {
  assert.equal(s.formulaText(s.sequenceFormula(parts('peptide', 'G'))), 'C₂H₅NO₂');
  assert.equal(s.formulaText(s.sequenceFormula(parts('peptide', 'G', true, false))), 'C₄H₇NO₃');
  assert.equal(s.formulaText(s.sequenceFormula(parts('peptide', 'G', false, true))), 'C₂H₆N₂O');
});

test('Ladung und isoelektrischer Punkt plausibel', () => {
  assert.ok(s.isoelectricPoint(parts('peptide', 'KKKK')) > 10);
  assert.ok(s.isoelectricPoint(parts('peptide', 'DDDD')) < 4);
  assert.ok(s.peptideCharge(parts('peptide', 'KKKK'), 7) > 3.5);
  // Acetyl and amide ends carry no charge: Ac-GGG-NH2 is neutral at every pH.
  assert.ok(Math.abs(s.peptideCharge(parts('peptide', 'GGG', true, true), 3)) < 1e-9);
  // Glycine: pI between its two pKa (3.6 and 8.6 here) – 6.1.
  assert.ok(Math.abs(s.isoelectricPoint(parts('peptide', 'G')) - 6.1) < 0.01);
});

test('ε280 nach Pace: 5500 je Trp, 1490 je Tyr', () => {
  assert.equal(s.extinction280('WYY'), 8480);
  assert.match(s.sequenceFacts(parts('peptide', 'GGG'), false).join(' · '), /ohne Trp\/Tyr/);
});

test('DNA: Masse wie OligoCalc, GC-Gehalt, Tm', () => {
  const dna = parts('dna', 'GATTACA');
  assert.equal(s.formulaText(s.sequenceFormula(dna)), 'C₆₉H₈₇N₂₇O₃₉P₆');
  const facts = s.sequenceFacts(dna, true);
  assert.ok(Math.abs(mass(facts[2]) - 2104.46) < 0.1, facts[2]);
  assert.ok(facts.includes('GC 29 %'), facts.join(' | '));
  assert.ok(facts.includes('Tm ≈ 18 °C'), facts.join(' | '));
  // 20-mer, 50 % GC: 64.9 + 41 (10 − 16.4) / 20 = 51.8 °C.
  assert.ok(Math.abs(s.meltingDna('ACGTACGTACGTACGTACGT') - 51.78) < 0.01);
  // A 5'-phosphate adds HPO3.
  assert.equal(s.formulaText(s.sequenceFormula(parts('dna', 'GATTACA', true))), 'C₆₉H₈₈N₂₇O₄₂P₇');
});

test('Deutsche Zahlen und Texte', () => {
  const facts = s.sequenceFacts(parts('peptide', 'DRVYIHPF'), false);
  assert.equal(facts[0], '8 Aminosäuren');
  assert.match(facts[2], /^M 1\.046,\d\d g\/mol$/);
  assert.match(facts.join(' · '), /Ladung bei pH 7 /);
  assert.equal(s.sequenceProblemText('Not an amino acid: B', false), 'Keine Aminosäure: B');
  assert.equal(s.sequenceProblemText('Up to 30 nucleotides.', false), 'Höchstens 30 Nukleotide.');
  assert.equal(
    s.sequenceProblemText('Octet does not know the HELM monomer [Xyz].', false),
    'Unbekannter HELM-Baustein: [Xyz]',
  );
});

test('Gegenstrang, Übersetzen, DNA↔RNA', () => {
  assert.equal(s.complementStrand(parts('dna', 'ATGC')).codes, 'GCAT');
  assert.equal(s.complementStrand(parts('rna', 'AAUG')).codes, 'CAUU');
  assert.equal(s.complementStrand(parts('peptide', 'ATGC')), undefined);
  assert.equal(s.translated(parts('dna', 'ATGGCCTGGTAAGGG')).codes, 'MAW');
  assert.equal(s.translated(parts('rna', 'AUGUUUUGA')).codes, 'MF');
  assert.equal(s.translated(parts('dna', 'TAA')), undefined);
  assert.equal(s.retyped(parts('dna', 'ATtG'), 'rna').codes, 'AUuG');
  assert.equal(s.retyped(parts('rna', 'AUG', true), 'dna').codes, 'ATG');
  assert.equal(s.retyped(parts('rna', 'AUG'), 'peptide').codes, 'AUG');
});
