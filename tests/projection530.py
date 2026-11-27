import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'chemistry'))
import chemistry as core
from projections import drawn_identity


class DrawingProjections(unittest.TestCase):
    def graph(self, smiles):
        return core.run(dict(action='import', text=smiles))['graph']

    def identity(self, graph):
        return core.name_identity(core.from_graph(graph))

    def test_fischer_d_glucose_from_each_centre(self):
        graph = self.graph('O=C[C@H](O)[C@@H](O)[C@H](O)[C@H](O)CO')
        options = core.run(dict(action='specialProjection', graph=graph, kind='options'))
        self.assertEqual(len(options['centers']), 4)
        for center in options['centers']:
            with self.subTest(center=center['number']):
                result = core.run(dict(action='specialProjection', graph=graph, kind='fischer',
                                       atom=center['atom'], extended=True))
                chain = result['chain']
                self.assertEqual((chain['top'], chain['bottom']), ('CHO', 'CH2OH'))
                self.assertEqual([row['right'] for row in chain['rows']], ['OH', 'H', 'OH', 'OH'])
                self.assertTrue(result['verified'])

    def test_ring_templates_keep_bonds_readable_and_configuration_intact(self):
        for smiles in ['CC1CCCCC1', 'C[C@H]1CCCC[C@H]1C', 'CCC1CCC(CC1)CC', 'Cl[C@H]1CC[C@@H](Cl)CC1']:
            graph = self.graph(smiles)
            for kind in ['chair', 'boat']:
                with self.subTest(smiles=smiles, kind=kind):
                    view = core.run(dict(action='specialProjection', graph=graph, kind=kind))['graph']
                    self.assertEqual(self.identity(view), self.identity(graph))
                    self.assertEqual(drawn_identity(core,view), self.identity(graph))
                    atoms = {a['id']: (a['x'], a['y']) for a in view['atoms']}
                    lengths = [math.dist(atoms[b['a']], atoms[b['b']]) for b in view['bonds']]
                    self.assertGreater(min(lengths), 32)
                    self.assertLess(max(lengths), 46)

    def test_editable_camera_projection_is_order_independent_and_stereospecific(self):
        for smiles in ['CCC', 'C[C@H](F)CO', 'F/C=C/Cl']:
            graph = self.graph(smiles)
            graph['bonds'].reverse()
            model = core.run(dict(action='conformer', graph=graph))
            result = core.run(dict(action='spatialProjection', graph=graph, model=model, editable=True,
                                   cameraBasis=[[0, 0, 1], [0, 1, 0], [-1, 0, 0]]))['graph']
            self.assertEqual(self.identity(result), self.identity(graph))
            self.assertEqual(drawn_identity(core,result), self.identity(graph))
            original = {b['id']: {b['a'], b['b']} for b in graph['bonds']}
            self.assertEqual(original, {b['id']: {b['a'], b['b']} for b in result['bonds'] if b['id'] in original})
            self.assertNotEqual([(a['x'], a['y']) for a in graph['atoms']],
                                [(a['x'], a['y']) for a in result['atoms']])


if __name__ == '__main__':
    unittest.main(verbosity=2)
