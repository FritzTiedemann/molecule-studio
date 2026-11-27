import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'chemistry'))
import chemistry as core
from projections import drawn_identity
from rdkit import Chem
from rdkit.Chem.EnumerateStereoisomers import EnumerateStereoisomers


class HalogenatedChairs(unittest.TestCase):
    def test_trisubstituted_halogenated_chairs(self):
        for layout in ('BrC1C(Cl)CC(Br)CC1', 'BrC1CC(Cl)CC(Br)C1'):
            molecule = Chem.MolFromSmiles(layout)
            for smiles in [layout, *map(Chem.MolToSmiles, EnumerateStereoisomers(molecule))]:
                with self.subTest(smiles=smiles):
                    graph = core.run(dict(action='import', text=smiles))['graph']
                    identity = core.name_identity(core.from_graph(graph))
                    pair = [core.run(dict(action='specialProjection', kind='chair', graph=graph, ringFlip=flip))
                            for flip in (False, True)]
                    sites = []
                    for drawing in pair:
                        self.assertEqual(drawn_identity(core, drawing['graph']), identity)
                        self.assertTrue(drawing['model']['stereoVerified'])
                        atoms = {a['id']: (a['x'], a['y']) for a in drawing['graph']['atoms']}
                        sites.append({s['atom']: s for s in drawing['substituents']})
                        self.assertEqual(len(sites[-1]), 3)
                        for site in sites[-1].values():
                            self.assertAlmostEqual(math.dist(atoms[site['atom']], atoms[site['ringAtom']]), 40, places=3)
                            if site['position'] == 'axial':
                                self.assertAlmostEqual(atoms[site['atom']][0], atoms[site['ringAtom']][0], places=3)
                    for atom, site in sites[0].items():
                        self.assertEqual(site['face'], sites[1][atom]['face'])
                        self.assertNotEqual(site['position'], sites[1][atom]['position'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
