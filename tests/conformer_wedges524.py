import copy
import pathlib
import sys
import unittest

import numpy as np
from rdkit import Chem

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'chemistry'))
import chemistry
from projections import verify_model


def drawing(top, bottom):
    atoms = [('C', 0, 0), ('C', 40, 0), ('F', -20, -34.64), ('Cl', -20, 34.64),
             ('C', 60, -34.64), ('O', 60, 34.64), ('C', 100, -34.64), ('C', 100, 34.64)]
    edges = [(0, 1, 2, 'plain'), (0, 2, 1, 'plain'), (0, 3, 1, 'plain'), (1, 4, 1, 'plain'),
             (1, 5, 1, 'plain'), (4, 6, 1, top), (5, 7, 1, bottom)]
    return dict(inferDoubleStereo=True,
                atoms=[dict(id=str(i), element=e, x=x, y=y) for i, (e, x, y) in enumerate(atoms)],
                bonds=[dict(id=str(i), a=str(a), b=str(b), order=o, style=s) for i, (a, b, o, s) in enumerate(edges)])


def heights(result):
    coords = np.array([[a[k] for k in ('x', 'y', 'z')] for a in result['atoms']])
    normal = np.cross(coords[1] - coords[0], coords[4] - coords[1])
    normal /= np.linalg.norm(normal)
    return np.array([(coords[b] - coords[a]) @ normal for a, b in [(4, 6), (5, 7)]])


class ConformerWedges(unittest.TestCase):
    def test_screenshot_both_wedges_same_side_mixed_opposite(self):
        models = []
        for top, bottom, direction in [('wedge', 'wedge', [1, 1]), ('wedge', 'hash', [1, -1]),
                                       ('hash', 'hash', [-1, -1]), ('hash', 'wedge', [-1, 1])]:
            with self.subTest(top=top, bottom=bottom):
                graph = drawing(top, bottom)
                model = chemistry.conformer(graph)
                mol = chemistry.from_graph(graph)
                self.assertEqual(mol.GetBondWithIdx(0).GetStereo(), Chem.BondStereo.STEREOZ)
                verify_model(Chem.AddHs(mol), model)
                self.assertEqual(model['wedgeConstraints'], 2)
                self.assertTrue(np.all(heights(model) * direction > 0.4))
                models.append(model)
        self.assertEqual(len({model['sourceIdentity'] for model in models}), 1)
        free = chemistry.conformer(drawing('plain', 'plain'))
        self.assertEqual(free['wedgeConstraints'], 0)
        self.assertLessEqual(free['energy'], models[0]['energy'])
        self.assertLess(np.prod(heights(free)), 0)

    def test_rotating_drawing_does_not_change_wedge_directions(self):
        graph = copy.deepcopy(drawing('wedge', 'wedge'))
        for atom in graph['atoms']:
            atom['x'], atom['y'] = -atom['y'] + 10, atom['x'] + 25
        self.assertTrue(np.all(heights(chemistry.conformer(graph)) > 0.4))

    def test_ring_configuration_remains_enforced_by_stereochemistry(self):
        identities = set()
        for smiles in ('C[C@H]1CC[C@H](C)CC1', 'C[C@H]1CC[C@@H](C)CC1'):
            expected = Chem.MolToSmiles(Chem.MolFromSmiles(smiles))
            graph = chemistry.to_graph(Chem.MolFromSmiles(smiles))
            model = chemistry.conformer(graph)
            self.assertEqual(model['sourceIdentity'], expected)
            self.assertEqual(model['wedgeConstraints'], 0)
            identities.add(expected)
        self.assertEqual(len(identities), 2)

    def test_wedge_without_reference_plane_reported(self):
        graph = chemistry.to_graph(Chem.MolFromSmiles('CCC'))
        graph['bonds'][-1]['style'] = 'wedge'
        model = chemistry.conformer(graph)
        self.assertEqual(model['wedgeConstraints'], 0)
        self.assertEqual(model['unresolvedWedges'], 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
