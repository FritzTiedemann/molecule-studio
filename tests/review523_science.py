import pathlib
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'chemistry'))

import chemistry as chemistry
from rdkit import Chem


class SearchAndStereo(unittest.TestCase):
    def test_online_choice_prefers_pubchem_and_keeps_local_fallback(self):
        reply = {'PropertyTable': {'Properties': [
            {'Title': 'Carbon dioxide', 'IUPACName': 'carbon dioxide', 'SMILES': 'O=C=O', 'CID': 280},
        ]}}
        with patch.object(chemistry, 'fetch', return_value=reply) as fetch:
            self.assertEqual(chemistry.resolve_name('Kohlendioxid', True)[0]['source'], 'PubChem')
            fetch.assert_called_once()
            fetch.reset_mock()
            self.assertNotEqual(chemistry.resolve_name('Kohlendioxid', False)[0]['source'], 'PubChem')
            fetch.assert_not_called()
        with patch.object(chemistry, 'fetch', side_effect=OSError('offline')):
            self.assertNotEqual(chemistry.resolve_name('Kohlendioxid', True)[0]['source'], 'PubChem')

    def test_wedge_change_preserves_explicit_neighboring_stereocenter(self):
        graph = chemistry.run({'action': 'import', 'text': 'C[C@H](O)[C@@H](Br)Cl'})['graph']
        wedged = [bond for bond in graph['bonds'] if bond.get('style') in ('wedge','hash')]
        self.assertGreaterEqual(len(wedged), 2)
        changed, untouched = wedged[:2]
        self.assertNotEqual(changed['a'], untouched['a'])
        untouched['style'] = 'plain'
        start = chemistry.from_graph(graph)
        centers = {a['id']: i for i, a in enumerate(graph['atoms'])}
        changed['style'] = 'hash' if changed['style'] == 'wedge' else 'wedge'
        after = chemistry.from_graph(graph)
        for bond, should_flip in ((changed, True), (untouched, False)):
            index = centers[bond['a']]
            first, second = (m.GetAtomWithIdx(index).GetChiralTag() for m in (start, after))
            self.assertNotEqual(first, Chem.ChiralType.CHI_UNSPECIFIED)
            self.assertEqual(first != second, should_flip)


if __name__ == '__main__':
    unittest.main(verbosity=2)
