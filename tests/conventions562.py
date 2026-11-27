"""Drawing conventions and teaching projections checked against textbook results (5.6.2).

Implicit hydrogens as IUPAC (2006/2008) and ChemDraw draw them: stereocentres from SMILES/SDF carry no fixed H count
(else the editor labels them "CH"), ring fusions get a drawn H for the wedge. Fischer, chair, Newman and Haworth
against textbook configurations, each written with its CIP descriptors so the input itself is checked too.
"""
import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'chemistry'))
import chemistry as core
from rdkit import Chem


def graph(smiles):
    return core.run(dict(action='import', text=smiles))['graph']


def cip(smiles):
    return ''.join(label for _, label in Chem.FindMolChiralCenters(Chem.MolFromSmiles(smiles), useLegacyImplementation=False))


def project(g, kind, **extra):
    return core.run(dict(action='specialProjection', graph=g, kind=kind, **extra))


class ImplicitHydrogens(unittest.TestCase):
    def test_bracket_atoms_keep_no_fixed_count_unless_needed(self):
        for smiles, fixed in [('OC[C@H]1O[C@H](O)[C@H](O)[C@@H](O)[C@@H]1O', []), ('C[C@H](N)C(=O)O', []),
                              ('C[NH3+]', []), ('C[CH2+]', []), ('CC(=O)[O-]', []), ('c1ccc2[nH]ccc2c1', []),
                              ('[CH3]', ['C3']), ('[2H]C([2H])O', ['H0', 'H0'])]:
            with self.subTest(smiles=smiles):
                g = graph(smiles)
                self.assertEqual([a['element'] + str(a['explicitHs']) for a in g['atoms'] if a['noImplicit']], fixed)
                self.assertEqual(Chem.MolToSmiles(core.from_graph(g)), Chem.MolToSmiles(Chem.MolFromSmiles(smiles)))

    def test_ring_fusions_get_a_drawn_hydrogen_for_the_wedge(self):
        for smiles, hydrogens in [('C1CC[C@H]2CCCC[C@@H]2C1', 2),
                                  ('C[C@]12CC[C@H]3[C@@H](CC=C4C[C@@H](O)CC[C@]34C)[C@@H]1CC[C@@H]2[C@H](C)CCCC(C)C', 4)]:
            with self.subTest(smiles=smiles):
                g = graph(smiles)
                atoms = {a['id']: a for a in g['atoms']}
                wedged = [b for b in g['bonds'] if b.get('style') in ('wedge', 'hash')]
                to_h = [b for b in wedged if 'H' in (atoms[b['a']]['element'], atoms[b['b']]['element'])]
                self.assertEqual(len(to_h), hydrogens)
                ring = core.from_graph(g).GetRingInfo()
                self.assertFalse([b for b in wedged if ring.NumBondRings(g['bonds'].index(b))], 'Keil auf Ringbindung')
                self.assertEqual(Chem.MolToSmiles(Chem.RemoveHs(core.from_graph(g))), Chem.MolToSmiles(Chem.MolFromSmiles(smiles)))


class Fischer(unittest.TestCase):
    CASES = [  # name, SMILES, CIP, top, bottom, right column, family
        ('D-Glycerinaldehyd', 'O=C[C@H](O)CO', 'R', 'CHO', 'CH2OH', ['OH'], 'D'),
        ('L-Alanin', 'C[C@H](N)C(=O)O', 'S', 'COOH', 'CH3', ['H'], 'L'),
        ('D-Glucose', 'O=C[C@H](O)[C@@H](O)[C@H](O)[C@H](O)CO', 'RSRR', 'CHO', 'CH2OH', ['OH', 'H', 'OH', 'OH'], 'D'),
        ('D-Ribose', 'O=C[C@H](O)[C@H](O)[C@H](O)CO', 'RRR', 'CHO', 'CH2OH', ['OH', 'OH', 'OH'], 'D'),
        ('L-Threonin', 'C[C@@H](O)[C@H](N)C(=O)O', 'RS', 'COOH', 'CH3', ['H', 'OH'], 'L'),
        ('L-Weinsäure', 'O=C(O)[C@H](O)[C@@H](O)C(=O)O', 'RR', 'COOH', 'COOH', ['OH', 'H'], 'L'),
        ('meso-Weinsäure', 'O=C(O)[C@@H](O)[C@@H](O)C(=O)O', 'SR', 'COOH', 'COOH', ['OH', 'OH'], 'meso'),
    ]

    def test_textbook_projections(self):
        for name, smiles, want, top, bottom, right, family in self.CASES:
            with self.subTest(name):
                self.assertEqual(cip(smiles), want)
                g = graph(smiles)
                centre = next(c for c in project(g, 'options')['centers'] if c['eligible'])
                result = project(g, 'fischer', atom=centre['atom'], extended=True)
                chain = result['chain']
                self.assertEqual((chain['top'], chain['bottom']), (top, bottom))
                if name.startswith('meso'):  # both OH on one side, whichever
                    self.assertEqual(len({r['right'] for r in chain['rows']}), 1)
                else:
                    self.assertEqual([r['right'] for r in chain['rows']], right)
                self.assertEqual(result['family']['letter'], family)
                self.assertEqual([r['locant'] for r in chain['rows']], list(range(2, 2 + len(chain['rows']))))


class Chair(unittest.TestCase):
    # Ring positions of two methyl groups: same face (cis) or opposite (trans) → axial/equatorial in the better chair.
    RULE = {(1, True): ['axial', 'equatorial'], (1, False): ['equatorial', 'equatorial'],
            (2, True): ['equatorial', 'equatorial'], (2, False): ['axial', 'equatorial'],
            (3, True): ['axial', 'equatorial'], (3, False): ['equatorial', 'equatorial']}

    def positions(self, smiles, **extra):
        g = graph(smiles)
        result = project(g, 'chair', **extra)
        heavy = {a['id'] for a in g['atoms']}
        return [s for s in result['substituents'] if s['atom'] in heavy]

    def test_dimethylcyclohexanes_follow_the_textbook_rule(self):
        for smiles, apart in [('C[C@H]1CCCC[C@@H]1C', 1), ('C[C@H]1CCCC[C@H]1C', 1), ('C[C@H]1CCC[C@@H](C)C1', 2),
                              ('C[C@H]1CCC[C@H](C)C1', 2), ('C[C@H]1CC[C@@H](C)CC1', 3), ('C[C@H]1CC[C@H](C)CC1', 3)]:
            with self.subTest(smiles=smiles):
                rows = self.positions(smiles)
                same = rows[0]['face'] == rows[1]['face']
                self.assertEqual(sorted(r['position'] for r in rows), self.RULE[(apart, same)])

    def test_bulky_groups_and_sugars_equatorial(self):
        self.assertEqual([r['position'] for r in self.positions('CC1CCCCC1')], ['equatorial'])
        self.assertEqual([r['position'] for r in self.positions('CC1CCCCC1', ringFlip=True)], ['axial'])
        tbu = self.positions('C[C@H]1CC[C@@H](C(C)(C)C)CC1')
        self.assertEqual(sorted(r['position'] for r in tbu), ['axial', 'equatorial'])
        self.assertTrue(all(r['position'] == 'equatorial' for r in self.positions('CC(C)[C@@H]1CC[C@@H](C)C[C@H]1O')))
        beta = 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O'  # β-D-glucopyranose: all equatorial
        self.assertEqual([r['position'] for r in self.positions(beta)], ['equatorial'] * 5)
        alpha = 'OC[C@H]1O[C@H](O)[C@H](O)[C@@H](O)[C@@H]1O'  # α: only the anomeric OH axial
        self.assertEqual(sorted(r['position'] for r in self.positions(alpha)), ['axial'] + ['equatorial'] * 4)


class Newman(unittest.TestCase):
    def view(self, smiles, element):
        g = graph(smiles)
        axis = project(g, 'options')['bonds'][0]
        pick = lambda ligands: next(l['index'] for l in ligands if l['element'] == element)
        return project(g, 'newman', bond=axis['bond'], torsionDegrees=180., frontLigand=pick(axis['frontLigands']),
                       backLigand=pick(axis['backLigands']))

    @staticmethod
    def methyl_angle(result):
        front = next(r for r in result['frontRays'] if r['element'] == 'C')
        back = next(r for r in result['backRays'] if r['element'] == 'C')
        return abs((math.degrees(front['angle'] - back['angle']) + 180) % 360 - 180)

    def test_dibromobutanes_with_bromine_anti(self):
        meso, chiral = 'C[C@@H](Br)[C@@H](Br)C', 'C[C@@H](Br)[C@H](Br)C'
        self.assertEqual((cip(meso), cip(chiral)), ('RS', 'RR'))
        self.assertAlmostEqual(self.methyl_angle(self.view(meso, 'Br')), 180, places=3)
        self.assertAlmostEqual(self.methyl_angle(self.view(chiral, 'Br')), 60, places=3)

    def test_chosen_reference_groups_and_chain_positions(self):
        result = self.view('C[C@@H](Br)[C@@H](Br)C', 'H')
        front = next(r for r in result['frontRays'] if r['index'] == result['frontLigand'])
        self.assertEqual(front['element'], 'H')
        self.assertEqual((result['frontLocant'], result['backLocant']), (2, 3))


class Haworth(unittest.TestCase):
    CASES = [  # name, SMILES, (up, down) per ring atom from the ring O clockwise, family
        ('β-D-Glucopyranose', 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O',
         [('', ''), ('OH', 'H'), ('H', 'OH'), ('OH', 'H'), ('H', 'OH'), ('CH2OH', 'H')], ('D', 'β', 'Pyranose')),
        ('α-D-Glucopyranose', 'OC[C@H]1O[C@H](O)[C@H](O)[C@@H](O)[C@@H]1O',
         [('', ''), ('H', 'OH'), ('H', 'OH'), ('OH', 'H'), ('H', 'OH'), ('CH2OH', 'H')], ('D', 'α', 'Pyranose')),
        ('β-D-Ribofuranose', 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H]1O',
         [('', ''), ('OH', 'H'), ('H', 'OH'), ('H', 'OH'), ('CH2OH', 'H')], ('D', 'β', 'Furanose')),
        ('α-L-Glucopyranose', 'OC[C@@H]1O[C@@H](O)[C@@H](O)[C@H](O)[C@H]1O',
         [('', ''), ('OH', 'H'), ('OH', 'H'), ('H', 'OH'), ('OH', 'H'), ('H', 'CH2OH')], ('L', 'α', 'Pyranose')),
    ]

    def test_textbook_sugars(self):
        for name, smiles, rows, family in self.CASES:
            with self.subTest(name):
                result = project(graph(smiles), 'haworth')
                self.assertEqual([(r['up'], r['down']) for r in result['ring']], rows)
                self.assertEqual((result['family']['letter'], result['family']['anomer'], result['family']['ring']), family)
                self.assertTrue(result['verified'])


if __name__ == '__main__':
    unittest.main()
