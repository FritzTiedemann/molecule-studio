"""Product-specific acceptance cases, adversarial arrows and real local models.

The 120 completion cases cover selected families, not all organic chemistry.
Expected structures are specified independently of the planner's rule edits.
"""
import copy
import json
import os
import pathlib
import sys
import time
import unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'chemistry'))
os.environ['MOLECULE_STUDIO_CACHE'] = str(ROOT/'.test-data/reactions43/cache')
from rdkit import Chem, RDLogger
RDLogger.DisableLog('rdApp.*')
import chemistry as core
import retrosynthesis
from electron_steps import validate

REPORT = []

def items(left, right, agents=()):
    return [dict(id=role+str(i), name=s, role=role, coefficient=1, graph=core.run(dict(action='import', text=s))['graph'])
            for role, rows in [('reactant', left), ('product', right), ('reagent', agents)] for i, s in enumerate(rows)]

def plan(left, right, agents=(), condition='auto', neural=False):
    request = dict(action='planReaction', items=items(left, right, agents), condition=condition, seconds=12, useRetrosynthesis=neural)
    snapshot = copy.deepcopy(request)
    result = core.run(request)
    assert request == snapshot, 'Die Eingabe wurde verändert'
    return result


class Reactions43(unittest.TestCase):
    def verified(self, result, kind):
        candidate = next((c for c in result['candidates'] if c['kind'] == kind and c['checks']['electrons']), None)
        self.assertIsNotNone(candidate, (kind, result['summary'], result.get('rejected')))
        data = candidate['preview']
        for frame in data.get('steps', [data]):
            certificate = frame.get('electronValidation')
            self.assertTrue(certificate and certificate['arrowsReproduceState'])
            self.assertTrue(core.check_reaction(frame['sources']+frame['products'])['balanced'])
        return candidate

    def test_120_product_conditioned_cases(self):
        count = 0
        for acid in ['CC(=O)O', 'CCC(=O)O', 'CC(C)C(=O)O', 'c1ccccc1C(=O)O']:
            for alkyl in ['C', 'CC', 'CCC', 'CCCC', 'CCCCC']:
                alcohol, ester = alkyl+'O', acid[:-1]+'O'+alkyl
                for given in ([acid], [alcohol], [acid, alcohol]):
                    with self.subTest(family='ester', given=given, target=ester):
                        result = plan(given, [ester], condition='acid')
                        c = self.verified(result, 'fischer')
                        missing = {m['smiles'] for m in c['missingReactants']}
                        required = {retrosynthesis.identity(Chem.MolFromSmiles(s)) for s in [acid, alcohol]} - {retrosynthesis.identity(Chem.MolFromSmiles(s)) for s in given}
                        self.assertTrue(required.issubset(missing), (required, missing))
                        self.assertIn('[H+]', missing)
                        self.assertIn('O', [m['smiles'] for m in c['missingProducts']])
                        REPORT.append(dict(family='ester', given=given, target=ester, supplements=sorted(missing), seconds=result['seconds']))
                        count += 1
        nucleophiles = [('[OH-]', 'O'), ('C[O-]', 'OC'), ('CC[O-]', 'OCC'), ('[C-]#N', 'C#N'), ('[SH-]', 'S')]
        for chain, halogen in [('C', 'Br'), ('CC', 'Br'), ('CCC', 'Br'), ('CC', 'Cl')]:
            for nu, group in nucleophiles:
                substrate, product = chain+halogen, chain+group
                for given in ([substrate], [substrate, nu]):
                    with self.subTest(family='sn2', given=given, target=product):
                        result = plan(given, [product, '['+halogen+'-]'], condition='polar')
                        c = self.verified(result, 'sn2')
                        if len(given) == 1:
                            self.assertIn(retrosynthesis.identity(Chem.MolFromSmiles(nu)), [m['smiles'] for m in c['missingReactants']])
                        REPORT.append(dict(family='sn2', given=given, target=product, seconds=result['seconds']))
                        count += 1
        for chain in ['C', 'CC', 'CCC', 'CCCC', 'CCCCC']:
            for halogen in ['Cl', 'Br']:
                for given in ([chain], [chain, halogen+halogen]):
                    with self.subTest(family='radical', given=given, target=chain+halogen):
                        result = plan(given, [chain+halogen], condition='radical')
                        c = self.verified(result, 'radical-halogenation')
                        self.assertEqual(c['preview']['network']['propagation'], [1, 2])
                        self.assertTrue(all(f['electrons'] == 1 for s in c['preview']['steps'] for f in s['flows']))
                        self.assertIn(halogen, [m['smiles'] for m in c['missingProducts']])
                        REPORT.append(dict(family='radical', given=given, target=chain+halogen, seconds=result['seconds']))
                        count += 1
        self.assertEqual(count, 120)

    def test_real_onnx_model_and_forward_template(self):
        result = retrosynthesis.suggest('CCOC(C)=O', limit=32)
        self.assertTrue(result['available'])
        self.assertTrue(any(set(c['reactants']) == {'CC(=O)O', 'CCO'} and c['forwardTemplateVerified'] for c in result['candidates']))

    def test_product_only_has_alternatives(self):
        result = plan([], ['CCOC(C)=O'], condition='acid', neural=True)
        self.assertGreaterEqual(len(result['candidates']), 2)
        self.assertTrue(any(c['checks']['electrons'] for c in result['candidates']))
        self.assertTrue(any(c['mode'] == 'precursors' and not c['checks']['balance'] and not c['checks']['electrons'] for c in result['candidates']))

    def test_given_substrate_cannot_be_ignored(self):
        for left, right in [(['CC'], ['c1ccccc1']), (['CBr', 'CC'], ['CO'])]:
            self.assertEqual(plan(left, right, neural=True)['candidates'], [])

    def test_counterion_is_explicitly_declared(self):
        result = plan(['CBr', '[Na+].[OH-]'], ['CO', '[Br-]'])
        c = self.verified(result, 'sn2')
        self.assertTrue(result['spectatorNames'])
        self.assertIn('Nettoionische', c['conditions'])

    def test_stereo_conflict_rejected(self):
        result = plan(['C[C@H](Br)CC', '[OH-]'], ['C[C@H](O)CC', '[Br-]'])
        self.assertFalse(any(c['kind'] == 'sn2' and c['checks']['electrons'] for c in result['candidates']))

    def test_roles_factor_and_empty_target(self):
        self.assertEqual(plan(['CCO'], [])['status'], 'incomplete')
        req = items(['CBr'], ['CO'])
        req[0]['coefficient'] = .5
        self.assertTrue(core.run(dict(action='planReaction', items=req))['issues'])
        req[0]['coefficient'] = 1
        req[0]['role'] = 'unknown'
        self.assertTrue(core.run(dict(action='planReaction', items=req))['issues'])

    def test_invalid_arrows_and_atom_creation_rejected(self):
        c = self.verified(plan(['CBr', '[OH-]'], ['CO', '[Br-]']), 'sn2')
        cert = c['preview']['electronValidation']
        parser = Chem.SmilesParserParams(); parser.removeHs = False
        before, after = [Chem.MolFromSmiles(cert['states'][key], parser) for key in ('before', 'after')]
        frame = c['preview']
        def ref(r):
            if 'bond' in r: return ('bond', *[int(v[1:]) for v in r['bond'][2:].split('_')])
            return ('electron' if r.get('electron') else 'atom', int(r['atom'][1:]))
        moves = [(ref(f['start']), ref(f['end']), 2) for f in frame['flows']]
        self.assertTrue(validate(before, after, moves)['valid'])
        with self.assertRaises(ValueError): validate(before, after, moves[:-1])
        with self.assertRaises(ValueError): validate(before, after, [(a, b, 1) for a, b, _ in moves])
        changed = Chem.Mol(after); changed.GetAtomWithIdx(0).SetIsotope(13)
        with self.assertRaises(ValueError): validate(before, changed, moves)

    def test_real_goal_directed_flow_model(self):
        result = core.run(dict(action='exploreReaction', items=items(['[CH3]', '[Cl]'], ['CCl'])))
        self.assertTrue(result['candidates'], result)
        self.assertTrue(result['candidates'][0]['preview']['electronVerified'])
        self.assertTrue(all(s['electronValidation']['valid'] for s in result['candidates'][0]['preview']['steps']))


if __name__ == '__main__':
    folder = ROOT/'.test-data/reactions43'; folder.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(Reactions43)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    (folder/'chemistry-report.json').write_text(json.dumps(dict(tests=result.testsRun, failures=len(result.failures), errors=len(result.errors), seconds=round(time.monotonic()-started, 2), completionCases=REPORT), indent=2), encoding='utf-8')
    sys.exit(not result.wasSuccessful())
