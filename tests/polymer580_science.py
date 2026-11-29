"""Chemistry checks of the polymer editor's library (src/polymer/library.json, 28.11.2026), with RDKit.

Each repeat unit's SMILES, capped with H on both ends, must have the unit's formula plus H2; an oligomer joined from
start group, units and end group must have the formula the editor adds up; PLLA's stereocentres must be S. The
reference cases of the polymer editor (PE n = 3 with H ends: C6H14; PEG, PET, PA 6.6 and PDMS with their usual ends)
come out of the same joining rule as src/polymer/chemistry.ts uses.
"""
import json
import os
import re
import sys

from rdkit import Chem
from rdkit.Chem.rdMolDescriptors import CalcMolFormula

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB = json.load(open(os.path.join(ROOT, 'src', 'polymer', 'library.json'), encoding='utf-8'))
ENDS = {e['id']: e for e in LIB['ends']}
failures = []


def check(ok, text):
    if not ok:
        failures.append(text)


def parse(formula):
    out = {}
    for el, n in re.findall(r'([A-Z][a-z]?)(\d*)', formula):
        out[el] = out.get(el, 0) + int(n or 1)
    return out


def hill(counts):
    keys = sorted(counts)
    order = (['C', 'H'] if 'C' in counts else []) + [k for k in keys if k not in ('C', 'H') or 'C' not in counts]
    return ''.join(k + (str(counts[k]) if counts[k] != 1 else '') for k in order if counts[k])


def plus(*parts):
    out = {}
    for times, f in parts:
        for el, n in parse(f).items():
            out[el] = out.get(el, 0) + n * times
    return out


def oligomer(unit, n, start, end):
    return ENDS[start]['start'] + unit['smiles'] * n + ENDS[end]['end']


for unit in LIB['units']:
    # Capped with explicit [H] on head and tail (a bracket atom such as [Si] gets no implicit hydrogens).
    m = Chem.MolFromSmiles('[H]' + unit['smiles'] + '[H]')
    check(m is not None, unit['id'] + ': SMILES nicht lesbar')
    if m is None:
        continue
    check(CalcMolFormula(m) == hill(plus((1, unit['formula']), (1, 'H2'))),
          f"{unit['id']}: {CalcMolFormula(m)} statt {unit['formula']} + H2")
    start, end = unit.get('ends', ['h', 'h'])
    for n in (1, 3, 7):
        smiles = oligomer(unit, n, start, end)
        mol = Chem.MolFromSmiles(smiles)
        want = hill(plus((n, unit['formula']), (1, ENDS[start]['formula']), (1, ENDS[end]['formula'])))
        check(mol is not None and CalcMolFormula(mol) == want,
              f"{unit['id']} n={n}: {smiles} -> {mol and CalcMolFormula(mol)} statt {want}")

for end in LIB['ends']:
    for side in ('start', 'end'):
        smiles = end[side]
        if not smiles:
            continue
        mol = Chem.MolFromSmiles(smiles + '[H]' if side == 'start' else '[H]' + smiles)
        check(mol is not None and CalcMolFormula(mol) == hill(plus((1, end['formula']), (1, 'H'))),
              f"Endgruppe {end['id']} ({side}): {mol and CalcMolFormula(mol)}")

pe = next(u for u in LIB['units'] if u['id'] == 'pe')
check(CalcMolFormula(Chem.MolFromSmiles(oligomer(pe, 3, 'h', 'h'))) == 'C6H14', 'PE n=3 mit H-Enden ist nicht C6H14')

plla = next(u for u in LIB['units'] if u['id'] == 'plla')
mol = Chem.MolFromSmiles(oligomer(plla, 3, 'h', 'oh'))
Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
labels = [a.GetProp('_CIPCode') for a in mol.GetAtoms() if a.HasProp('_CIPCode')]
check(labels == ['S', 'S', 'S'], f'PLLA-Stereozentren: {labels} statt S, S, S')

if failures:
    print('\n'.join(failures))
    sys.exit(1)
print(f"polymer580_science: {len(LIB['units'])} Wiederholungseinheiten und {len(LIB['ends'])} Endgruppen geprüft")
