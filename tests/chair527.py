import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'chemistry'))
import chemistry as core


class Chair(unittest.TestCase):
    def test_flip_preserves_faces_and_swaps_substituent_positions(self):
        for smiles, axial in (
            ('CC1CCCCC1', 0),
            ('C[C@H]1CCCC[C@@H]1C', 0),
            ('C[C@H]1CCCC[C@H]1C', 1),
            ('Cl[C@H]1CC[C@@H](Cl)CC1', 1),
            ('CC1(C)CCCCC1', 1),
        ):
            with self.subTest(smiles=smiles):
                graph = core.run(dict(action='import', text=smiles))['graph']
                identity = core.name_identity(core.from_graph(graph))
                normal, flipped = (core.run(dict(action='specialProjection', graph=graph, kind='chair', ringFlip=flip))
                                   for flip in (False, True))
                for view in (normal, flipped):
                    self.assertEqual(core.name_identity(core.from_graph(view['graph'])), identity)
                    self.assertEqual({b['id'] for b in view['graph']['bonds']}, {b['id'] for b in graph['bonds']})
                    self.assertTrue(view['model']['stereoVerified'])
                    self.assertAlmostEqual(view['cameraBasis'][0][2], 0, places=6)
                before = {s['atom']: s for s in normal['substituents']}
                after = {s['atom']: s for s in flipped['substituents']}
                self.assertEqual(before.keys(), after.keys())
                self.assertEqual(sum(s['position'] == 'axial' for s in before.values()), axial)
                for atom, site in before.items():
                    self.assertEqual(site['face'], after[atom]['face'])
                    self.assertNotEqual(site['position'], after[atom]['position'])

    def test_formula_indices_feed_composition_without_guessing_bond_orders(self):
        nitrogen = dict(atoms=[dict(id='N', element='N', x=0, y=0, formulaIndex=2)], bonds=[])
        expected = core.run(dict(action='import', text='N#N'))['graph']
        self.assertEqual(core.composition(nitrogen)[:3], ({'N': 2}, 0, 'N2'))
        self.assertAlmostEqual(core.composition(nitrogen)[3], 28.014, places=3)
        items = [dict(id='left', graph=nitrogen, role='reactant', quantity={'value': 2}),
                 dict(id='right', graph=expected, role='product')]
        self.assertTrue(core.check_reaction(items)['balanced'])
        self.assertEqual(core.run(dict(action='reactionQuantities',items=items))['rows'][1]['theoreticalMol'], .002)
        with self.assertRaisesRegex(ValueError,'Summenformel'):
            core.from_graph(nitrogen)


if __name__ == '__main__':
    unittest.main(verbosity=2)
