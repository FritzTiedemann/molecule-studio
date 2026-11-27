"""3D models of larger molecules (chemistry.conformer, 23.11.2026).

Before 5.6.7 the force field ran 750 steps; from about 120 atoms no conformer converged, and 3D failed with the
wrong message that no conformer fits the stereochemistry (a drawn 12-residue peptide, a DNA hexamer). The models must
now come out, and every stereocentre the drawing defines must have the same configuration in 3D.
"""
import pathlib
import sys
import unittest

from rdkit import Chem

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'chemistry'))
import chemistry
from stereo_p567_science import graph_of

SIDES = dict(A='C', C='CS', D='CC(=O)O', E='CCC(=O)O', F='Cc1ccccc1', H='Cc1cnc[nH]1', I='[C@@H](C)CC', K='CCCCN',
             L='CC(C)C', M='CCSC', N='CC(N)=O')
PEPTIDE = ''.join('NCC(=O)' if k == 'G' else f'N[C@@H]({SIDES[k]})C(=O)' for k in 'ACDEFGHIKLMN') + 'O'
BASES = dict(A='n2cnc3c(N)ncnc32', G='n2cnc3c2nc(N)[nH]c3=O', C='n2ccc(N)nc2=O', T='n2cc(C)c(=O)[nH]c2=O')
DNA = 'P(=O)(O)'.join(f'OC[C@H]1O[C@@H]({BASES[b]})C[C@@H]1O' for b in 'GATTAC')


class LargeConformers(unittest.TestCase):
    def check(self, smiles, centres):
        g = graph_of(smiles)
        result = chemistry.conformer(g)
        m = Chem.AddHs(chemistry.from_graph(g))
        conf = Chem.Conformer(m.GetNumAtoms())
        for i, a in enumerate(result['atoms']):
            conf.SetAtomPosition(i, (a['x'], a['y'], a['z']))
        m.RemoveAllConformers()
        m.AddConformer(conf)
        Chem.AssignStereochemistryFrom3D(m)
        want = dict(Chem.FindMolChiralCenters(Chem.MolFromSmiles(smiles), useLegacyImplementation=False))
        got = dict(Chem.FindMolChiralCenters(m, includeUnassigned=True, useLegacyImplementation=False))
        self.assertEqual(len(want), centres)
        self.assertEqual({i: got.get(i) for i in want}, want)

    def test_peptide_with_twelve_residues(self):
        self.check(PEPTIDE, 12)

    def test_dna_hexamer(self):
        # Three stereocentres per 2'-deoxyribose; the phosphates are none (stereo_p567_science).
        self.check(DNA, 18)


if __name__ == '__main__':
    unittest.main()
