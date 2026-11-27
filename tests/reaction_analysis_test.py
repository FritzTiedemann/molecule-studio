from pathlib import Path
import os,sys,json,time,unittest
r=Path(__file__).resolve().parents[1];sys.path.insert(0,str(r/'chemistry'))
import chemistry as c
def row(smiles,role,i):return dict(id=str(i),name=smiles,kind='molecule',role=role,coefficient=1,graph=c.run(dict(action='import',text=smiles))['graph'])
def analyze(left,right,agents=()):return c.run(dict(action='analyzeReaction',items=[row(s,'reactant',i) for i,s in enumerate(left)]+[row(s,'product',i+20) for i,s in enumerate(right)]+[row(s,'reagent',i+40) for i,s in enumerate(agents)]))
class Cases(unittest.TestCase):
 def test_sn2(self):
  result=analyze(['CBr','[OH-]'],['CO','[Br-]']);self.assertTrue(any(x['exact'] and x['preview']['kind']=='sn2' for x in result['candidates']));self.assertTrue(result['balance']['balanced'])
 def test_missing_coproduct(self):
  result=analyze(['CBr','[OH-]'],['CO']);self.assertEqual(result['status'],'incomplete');self.assertTrue(any(any(m['smiles']=='[Br-]' for m in x['missingProducts']) for x in result['candidates']))
 def test_missing_nucleophile(self):
  result=analyze(['CBr'],['CO','[Br-]']);self.assertEqual(result['status'],'incomplete');self.assertTrue(any(any(m['smiles']=='[OH-]' for m in x['missingReactants']) for x in result['candidates']))
 def test_proton(self):
  result=analyze(['Cl','[OH-]'],['[Cl-]','O']);self.assertTrue(any(x['exact'] for x in result['candidates']))
 def test_elimination(self):
  result=analyze(['CC(C)Br','[OH-]'],['C=CC','O','[Br-]']);self.assertTrue(any(x['exact'] and x['preview']['kind']=='e2' for x in result['candidates']))
 def test_esterification(self):
  result=analyze(['CC(=O)O','CCO'],['CC(=O)OCC','O'],['[H+]']);self.assertTrue(any(x['exact'] for x in result['candidates']),result['summary'])
 def test_no_fabrication(self):
  result=analyze(['CC'],['c1ccccc1']);self.assertEqual(result['candidates'],[]);self.assertEqual(result['status'],'unsupported')
 def test_useful_net_changes_without_invented_mechanism(self):
  result=analyze(['CCCO'],['CC(O)C']);self.assertEqual(result['status'],'unsupported');self.assertTrue(result['netMapping']['complete']);self.assertTrue(result['netMapping']['changes'])
 def test_unconnected(self):
  item=row('CCO','reactant',0);item.pop('role');result=c.run(dict(action='analyzeReaction',items=[item]));self.assertEqual(result['status'],'incomplete');self.assertTrue(any(x['code']=='role' for x in result['issues']))
 def test_stereo_conflict(self):
  result=analyze(['C[C@H](Br)CC','[OH-]'],['C[C@H](O)CC','[Br-]']);self.assertFalse(any(x['exact'] for x in result['candidates']))
if __name__=='__main__':unittest.main(verbosity=2)
