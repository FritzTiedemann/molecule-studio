"""The polymer editor's worker parts after the user's test of 28.11.2026 (chemistry/polymer3d.py), with RDKit.

Own repeat units: PMMA written as SMILES with two attachment points has the unit formula C5H8O2 (100.12 g/mol); the
monomer methyl acrylate opens its C=C into the unit C4H6O2 with the monomer's own formula; a unit without two
attachment points and a monomer without a C=C are refused with a reason. The plain SMILES of a unit, joined three
times between H ends, gives the oligomer's formula. A 3D stretch of 6 polystyrene units: every atom belongs to a unit
or an end group, and the conformation is optimised with MMFF94.
"""
import os
import sys

from rdkit import Chem
from rdkit.Chem.rdMolDescriptors import CalcMolFormula

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'chemistry'))
import polymer3d  # noqa: E402

failures = []


def check(ok, text):
    if not ok:
        failures.append(text)


pmma = polymer3d.unit(dict(smiles='*CC(C)(C(=O)OC)*'))
check(pmma.get('formula') == 'C5H8O2', 'PMMA formula %s' % pmma)
check(abs(pmma.get('mass', 0) - 100.12) < 0.02, 'PMMA mass %s' % pmma.get('mass'))
check('<svg' in pmma.get('svg', ''), 'PMMA picture')
tri = Chem.MolFromSmiles('[H]' + pmma['smiles'] * 3 + '[H]')
check(tri is not None and CalcMolFormula(tri) == 'C15H26O6', 'PMMA trimer %s' % (tri and CalcMolFormula(tri)))

acrylate = polymer3d.unit(dict(monomer='C=CC(=O)OC'))
check(acrylate.get('formula') == 'C4H6O2' and acrylate.get('monomer') == 'C4H6O2', 'methyl acrylate %s' % acrylate)
pet = polymer3d.unit(dict(smiles='*OCCOC(=O)c1ccc(cc1)C(=O)*'))
check(pet.get('formula') == 'C10H8O4', 'PET unit %s' % pet.get('formula'))

check('problem' in polymer3d.unit(dict(smiles='CCO')), 'no attachment points refused')
check('problem' in polymer3d.unit(dict(smiles='*CC(*)C*')), 'three attachment points refused')
check('problem' in polymer3d.unit(dict(monomer='CCO')), 'monomer without C=C refused')
check('problem' in polymer3d.unit(dict(smiles='not a smiles')), 'unreadable SMILES refused')

chain = polymer3d.chain(dict(parts=['[H]'] + ['CC(c1ccccc1)'] * 6 + ['[H]']))
check('molblock' in chain, 'PS chain %s' % chain.get('problem'))
if 'molblock' in chain:
    units = chain['units']
    check(len(units) == chain['atoms'], 'one unit per atom')
    check(set(units) == {-1, 0, 1, 2, 3, 4, 5}, 'units %s' % sorted(set(units)))
    check(chain['method'] == 'ETKDGv3 + MMFF94', chain['method'])
    m = Chem.MolFromMolBlock(chain['molblock'], removeHs=False)
    check(CalcMolFormula(m) == 'C48H50', 'PS hexamer %s' % CalcMolFormula(m))

if failures:
    print('\n'.join(failures))
    sys.exit(1)
print('polymer_rework_science: alle Prüfungen bestanden')
