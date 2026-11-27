"""Regression for the reported sulfuryl case and independently specified names."""
import copy,json,pathlib,sys,time,unittest
from unittest.mock import patch
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'chemistry'));sys.path.insert(0,str(ROOT/'tests'))
from rdkit import Chem,RDLogger
RDLogger.DisableLog('rdApp.*')
import chemistry as core
import inorganic_names as inorganic
from reaction_planner43 import items,plan
CASES=[]

def graph(s):return core.run(dict(action='import',text=s))['graph']
def identify(s,online=False,known=None):return core.run(dict(action='identify',graph=graph(s),online=online,known=known))

class Reactions44(unittest.TestCase):
 def sulfuryl(self,result):
  c=next((c for c in result['candidates'] if c['kind']=='radical-sulfuryl'),None)
  self.assertIsNotNone(c,result)
  self.assertTrue(all(c['checks'][k] for k in ('mandatory','target','balance','electrons')))
  d=c['preview'];self.assertEqual(d['network']['propagation'],[1,2,3])
  self.assertEqual([len(f['flows']) for f in d['steps']],[2,3,3,2,2])
  for f in d['steps']:
   self.assertTrue(f['electronValidation']['arrowsReproduceState'])
   self.assertTrue(core.check_reaction(f['sources']+f['products'])['balanced'])
   self.assertTrue(all(a['electrons']==1 for a in f['flows']))
  self.assertTrue(core.check_reaction(d['sources']+d['products'])['balanced'])
  self.assertIn('O=S(=O)(Cl)Cl',[core.information(core.from_graph(r['graph']))['smiles'] for r in d['sources']])
  return c
 def test_reported_case(self):
  c=self.sulfuryl(plan(['C1CCCCC1','O=S(=O)(Cl)Cl'],['ClC1CCCCC1']))
  self.assertEqual({m['smiles'] for m in c['missingProducts']},{'Cl','O=S=O'})
  self.assertEqual(c['missingReactants'],[])
 def test_missing_substrate(self):
  c=self.sulfuryl(plan(['O=S(=O)(Cl)Cl'],['ClC1CCCCC1']))
  self.assertEqual([r['smiles'] for r in c['missingReactants']],['C1CCCCC1'])
 def test_sulfuryl_in_conditions_and_complete_coproducts(self):
  self.sulfuryl(plan(['C1CCCCC1'],['ClC1CCCCC1'],agents=['O=S(=O)(Cl)Cl']))
  c=self.sulfuryl(plan(['C1CCCCC1','O=S(=O)(Cl)Cl'],['ClC1CCCCC1','Cl','O=S=O']))
  self.assertTrue(c['exact']);self.assertEqual(c['missingProducts'],[])
 def test_12_additional_structures(self):
  pairs=[('C1CC1','ClC1CC1'),('C1CCC1','ClC1CCC1'),('C1CCCC1','ClC1CCCC1'),('C1CCCCCC1','ClC1CCCCCC1'),('C1CCCCCCC1','ClC1CCCCCCC1'),('C','CCl'),('CC','CCCl'),('CCC','CCCCl'),('CCC','CC(Cl)C'),('CCCC','CCCCCl'),('CC(C)C','CC(C)(C)Cl'),('CC(C)C','CC(C)CCl')]
  for left,right in pairs:
   with self.subTest(left=left,right=right):
    r=plan([left,'O=S(=O)(Cl)Cl'],[right]);self.sulfuryl(r);CASES.append(dict(reactant=left,target=right,seconds=r['seconds']))
 def test_incorrect_sources_targets_conditions(self):
  for left,right,condition in [(['C1CCCCC1','O=S(Cl)Cl'],['ClC1CCCCC1'],'radical'),(['C1CCCCC1','O=S(=O)(Cl)Cl'],['BrC1CCCCC1'],'radical'),(['c1ccccc1','O=S(=O)(Cl)Cl'],['Clc1ccccc1'],'radical'),(['C1CCCCC1','O=S(=O)(Cl)Cl'],['ClC1CCCCC1'],'polar')]:
   with self.subTest(left=left,right=right,condition=condition):self.assertFalse(plan(left,right,condition=condition)['candidates'])
 def test_common_factors_and_invalid_factor(self):
  rows=items(['C1CCCCC1','O=S(=O)(Cl)Cl'],['ClC1CCCCC1']);[r.update(coefficient=2) for r in rows]
  request=dict(action='planReaction',items=rows,condition='radical',useRetrosynthesis=False);original=copy.deepcopy(request)
  r=core.run(request);self.sulfuryl(r);self.assertEqual(r['scaledBy'],2);self.assertEqual(request,original)
  for value in ('x',None,0,-1,1.5):
   rows[0]['coefficient']=value;r=core.run(request);self.assertEqual(r['status'],'incomplete');self.assertTrue(r['issues'])
 def test_inorganic_names(self):
  rows=[('O=S(=O)(Cl)Cl','Sulfurylchlorid'),('O=S(Cl)Cl','Thionylchlorid'),('O=S=O','Schwefeldioxid'),('[Na+].[Cl-]','Natriumchlorid'),('[Fe+2].[Cl-].[Cl-]','Eisen(II)-chlorid'),('Cl[Fe](Cl)Cl','Eisen(III)-chlorid'),('[Cu+].[Cl-]','Kupfer(I)-chlorid'),('[Cu+2].[Cl-].[Cl-]','Kupfer(II)-chlorid'),('[Mg+2].[O-2]','Magnesiumoxid'),('[Ca+2].[OH-].[OH-]','Calciumhydroxid'),('[Na+].[Na+].[O-][O-]','Natriumperoxid'),('[K+].[O-][N+](=O)[O-]','Kaliumnitrat'),('[NH4+].[Cl-]','Ammoniumchlorid'),('[NH4+].CC(=O)[O-]','Ammoniumacetat'),('[Cu+2].[O-]S(=O)(=O)[O-].O.O.O.O.O','Kupfer(II)-sulfat-Pentahydrat'),('[Fe+2]','Eisen(II)-Ion'),('[Cl-]','Chlorid-Ion')]
  for smiles,name in rows:
   with self.subTest(smiles=smiles):self.assertEqual(identify(smiles)['name'],name)
 def test_hydrate_formula_units_and_unknown_charge(self):
  unit='[Cu+2].[O-]S(=O)(=O)[O-]'
  self.assertEqual(identify(unit+'.'+unit+'.'+'.'.join(['O']*10))['name'],'Kupfer(II)-sulfat-Pentahydrat')
  self.assertIsNone(inorganic.name(Chem.MolFromSmiles(unit+'.'+unit+'.'+'.'.join(['O']*5))))
  self.assertIsNone(inorganic.name(Chem.MolFromSmiles('[Na+2].[Cl-].[Cl-]')))
 def test_strict_structure_identity(self):
  equal=lambda a,b:inorganic.equivalent(Chem.MolFromSmiles(a),Chem.MolFromSmiles(b))
  self.assertTrue(equal('Cl[Fe]Cl','[Fe+2].[Cl-].[Cl-]'))
  for a,b in [('Cl[Fe](Cl)Cl','[Fe+2].[Cl-].[Cl-]'),('C[C@H](O)C(=O)O','C[C@@H](O)C(=O)O'),('[13CH3]CO','CCO'),('[Cu+2].[O-]S(=O)(=O)[O-].O','[Cu+2].[O-]S(=O)(=O)[O-]'),('[Co-2](Cl)(Cl)(Cl)Cl','[Co+2].[Cl-].[Cl-].[Cl-].[Cl-]')]:
   with self.subTest(a=a,b=b):self.assertFalse(equal(a,b))
 def remote(self,s,name,**extra):
  p=dict(CID=42,SMILES=s,IUPACName=name,Title='database title',Charge=Chem.GetFormalCharge(Chem.MolFromSmiles(s)),**extra)
  return patch.object(core,'fetch',side_effect=[{'IdentifierList':{'CID':[42]}},{'PropertyTable':{'Properties':[p]}}])
 def test_online_preferred_even_with_local_name(self):
  with self.remote('O=S(=O)(Cl)Cl','sulfuryl dichloride'):
   r=identify('O=S(=O)(Cl)Cl',True);self.assertEqual(r['name'],'sulfuryl dichloride');self.assertTrue(r['comparison']['confirmed']);self.assertEqual(r['localAlternative']['name'],'Sulfurylchlorid');self.assertTrue(r['verification']['opsin'])
 def test_wrong_online_name_and_structure_rejected(self):
  for s,name in [('O=S(Cl)Cl','thionyl dichloride'),('O=S(=O)(Cl)Cl','thionyl dichloride')]:
   with self.subTest(smiles=s,name=name),self.remote(s,name):
    r=identify('O=S(=O)(Cl)Cl',True);self.assertEqual(r['name'],'Sulfurylchlorid');self.assertFalse(r['comparison']['confirmed'])
 def test_online_stereo_isotope_and_counterion_mismatches(self):
  import name_service
  for requested,remote,name in [('C[C@H](O)C(=O)O','C[C@@H](O)C(=O)O','lactic acid'),('[13CH3]CO','CCO','ethanol'),('[Na+].[Cl-]','[K+].[Cl-]','potassium chloride')]:
   with self.subTest(requested=requested),self.remote(remote,name),self.assertRaises(ValueError):name_service._online(core,Chem.MolFromSmiles(requested))
 def test_database_proof_not_false_opsin_proof(self):
  with self.remote('[Na+].[Cl-]','sodium chloride'),patch.object(core,'opsin',side_effect=ValueError('unsupported')):
   r=identify('[Na+].[Cl-]',True);self.assertEqual(r['verification']['method'],'pubchem-structure');self.assertFalse(r['verification']['opsin'])
 def test_network_fallback_and_offline(self):
  with patch.object(core,'fetch',side_effect=OSError('network unavailable')) as fetch:
   r=identify('[Fe+3].[Cl-].[Cl-].[Cl-]',True);self.assertEqual(r['name'],'Eisen(III)-chlorid');self.assertIn('network unavailable',r['onlineError'])
   count=fetch.call_count;identify('[Na+].[Cl-]');self.assertEqual(fetch.call_count,count)
 def test_unknown_complex_not_given_organic_name(self):
  with self.assertRaisesRegex(ValueError,'Koordinationsstruktur'):identify('[Co-2](Cl)(Cl)(Cl)Cl')
 def test_catalog_typo_sulfuryl_not_thionyl(self):
  r=core.run(dict(action='resolveName',text='sufurylchlorid',online=False))
  self.assertEqual(core.information(core.from_graph(r[0]['graph']))['smiles'],'O=S(=O)(Cl)Cl')

if __name__=='__main__':
 folder=ROOT/'.test-data/reactions44';folder.mkdir(parents=True,exist_ok=True)
 start=time.monotonic();suite=unittest.defaultTestLoader.loadTestsFromTestCase(Reactions44);r=unittest.TextTestRunner(verbosity=2).run(suite)
 (folder/'report.json').write_text(json.dumps(dict(tests=r.testsRun,failures=len(r.failures),errors=len(r.errors),seconds=round(time.monotonic()-start,2),additionalSulfurylCases=CASES),indent=2),encoding='utf-8')
 sys.exit(not r.wasSuccessful())

