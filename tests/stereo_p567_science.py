"""Stereocentres at phosphorus and sulfur (chemistry.exchange_equivalent, 23.11.2026).

A phosphodiester (DNA, RNA, ATP, phospholipids) carries =O and -OH (or -O-) on P. They swap by proton exchange and
resonance, so P is no stereocentre, although RDKit lists it as one and the check used to report "Stereozentrum ohne
festgelegte Konfiguration" at every phosphate of a DNA. Real stereocentres must stay: a phosphonofluoridate (sarin,
chiral at P), a sulfoxide, a phosphorothioate (Rp/Sp diastereomers of antisense oligonucleotides), cyclophosphamide
(sold as racemate, chiral at P) and a phosphate triester with three different groups.
"""
import pathlib
import sys
import unittest

from rdkit import Chem
from rdkit.Chem import AllChem

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'chemistry'))
import chemistry


def graph_of(smiles):
    """A drawing as the editor hands it over: 2D coordinates (y down), Kekulé bonds, wedges where the SMILES sets them."""
    m = Chem.MolFromSmiles(smiles)
    Chem.Kekulize(m, clearAromaticFlags=True)
    AllChem.Compute2DCoords(m)
    Chem.WedgeMolBonds(m, m.GetConformer())
    c = m.GetConformer()
    atoms = [dict(id=f'a{i}', element=a.GetSymbol(), x=c.GetAtomPosition(i).x * 40, y=-c.GetAtomPosition(i).y * 40,
                  charge=a.GetFormalCharge(), isotope=0, radicals=0, explicitHs=a.GetNumExplicitHs(), noImplicit=False)
             for i, a in enumerate(m.GetAtoms())]
    styles = {Chem.BondDir.BEGINWEDGE: 'wedge', Chem.BondDir.BEGINDASH: 'hash'}
    bonds = [dict(id=f'b{b.GetIdx()}', a=f'a{b.GetBeginAtomIdx()}', b=f'a{b.GetEndAtomIdx()}',
                  order=int(b.GetBondTypeAsDouble()), kind='covalent', style=styles.get(b.GetBondDir(), 'plain'))
             for b in m.GetBonds()]
    return dict(atoms=atoms, bonds=bonds)


def heteroatom_centres(smiles):
    """Stereocentres (assigned or not) the program counts on P/As/S/Se."""
    m = Chem.MolFromSmiles(smiles)
    return [i for i, _ in chemistry.stereo_centres(m, includeUnassigned=True, useLegacyImplementation=False)
            if m.GetAtomWithIdx(i).GetSymbol() in ('P', 'As', 'S', 'Se')]


ATP = 'Nc1ncnc2c1ncn2[C@@H]1O[C@H](COP(=O)(O)OP(=O)(O)OP(=O)(O)O)[C@@H](O)[C@H]1O'
DNA_DIMER = ('OC[C@H]1O[C@@H](n2cnc3c(N)ncnc32)C[C@@H]1OP(=O)(O)'
             'OC[C@H]1O[C@@H](n2cc(C)c(=O)[nH]c2=O)C[C@@H]1O')


class PhosphorusSulfurStereo(unittest.TestCase):
    def test_exchange_equivalent_centres_are_not_stereocentres(self):
        for name, smiles in [('Methylethylphosphat', 'COP(=O)(O)OCC'), ('dasselbe als Anion', 'COP(=O)([O-])OCC'),
                             ('ATP', ATP), ('DNA-Dimer dA-dT', DNA_DIMER), ('Methansulfinsäure', 'CS(=O)O'),
                             ('Phenylphosphonsäuremonomethylester', 'COP(=O)(O)c1ccccc1')]:
            with self.subTest(name):
                self.assertEqual(heteroatom_centres(smiles), [], name)

    def test_real_heteroatom_stereocentres_stay(self):
        for name, smiles in [('Sarin', 'CC(C)OP(C)(=O)F'), ('Methylphenylsulfoxid', 'CS(=O)c1ccccc1'),
                             ('Phosphorothioat-Diester', 'COP(=S)([O-])OCC'),
                             ('Cyclophosphamid', 'O=P1(NCCCO1)N(CCCl)CCCl'),
                             ('Phosphattriester', 'COP(=O)(OCC)OC(C)C')]:
            with self.subTest(name):
                self.assertEqual(len(heteroatom_centres(smiles)), 1, name)

    def test_atp_keeps_its_four_ribose_centres(self):
        m = Chem.MolFromSmiles(ATP)
        self.assertEqual(len(chemistry.stereo_centres(m, includeUnassigned=True, useLegacyImplementation=False)), 4)

    def test_check_of_a_drawn_dna_reports_no_open_stereocentre(self):
        result = chemistry.validate_graph(graph_of(DNA_DIMER))
        codes = [i.get('code') for i in result.get('issues', [])]
        self.assertNotIn('stereoUndefined', codes, codes)


if __name__ == '__main__':
    unittest.main()
