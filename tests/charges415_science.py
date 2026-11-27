import pathlib,sys,os,json,math,collections
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
os.environ.update(OMP_NUM_THREADS='4',OPENBLAS_NUM_THREADS='4',PYTHONDONTWRITEBYTECODE='1')
OUT=ROOT/'.test-data/charges415';OUT.mkdir(exist_ok=True);(OUT/'work').mkdir(exist_ok=True)
os.environ.update(MOLECULE_STUDIO_CACHE=str(OUT/'cache'),MOLECULE_STUDIO_WORK=str(OUT/'work'))
import chemistry as c
import partial_charges as p,assistant_chemistry as ac,electron_protocol as ep
from rdkit import Chem
def graph(s):return c.run(dict(action='import',text=s))['graph']
checks=[]
for s in ['O','CCO','CC(=O)C','CC(=O)[O-]','C[NH3+]','c1ccncc1']:
 g=graph(s);r=p.calculate(c,g);assert abs(r['sum']-Chem.GetFormalCharge(c.from_graph(g)))<1e-5
 assert len(r['atoms'])==Chem.AddHs(c.from_graph(g)).GetNumAtoms()
 if s=='O':assert r['atoms'][0]['value']<0 and all(a['value']>0 for a in r['atoms'][1:])
 context=ac.structure_context(c,dict(graph=g));assert context['description']['partialCharges']['atoms']==r['atoms']
 checks.append(dict(smiles=s,sum=r['sum'],atoms=len(r['atoms'])))
 print('partial',s,r['sum'],flush=True)
for s in ['C[NH3+]','CC(=O)[O-]','O']:
 model=c.run(dict(action='conformer',graph=graph(s)));r=c.run(dict(action='potentialSurface',model=model))
 stats=r['surfaceStatistics'];assert stats['sampleCount']>200
 assert stats['maximum']>stats['minimum'];assert stats['suggestedRange'][1]>stats['suggestedRange'][0]
 expected=r['farField']['monopoleExpectation'];actual=sum(r['farField']['potential'])/3
 assert abs(actual-expected)<.0003,(s,actual,expected)
 assert abs(r['integratedElectrons']-r['electrons'])<1e-5
 if s=='C[NH3+]':assert stats['p01']>0 and stats['p99']>.05
 if s=='CC(=O)[O-]':assert stats['p99']<0 and stats['p01']<-.05
 print('ESP',s,stats,flush=True);checks.append(dict(smiles=s,surface=stats,farError=actual-expected))
# Explicit regenerated acid catalyst in Fischer esterification.
rows=[dict(id=str(i),role=role,name=s,graph=graph(s)) for i,(role,s) in enumerate([('reactant','CC(=O)O'),('reactant','CCO'),('catalyst','[H+]'),('product','CC(=O)OCC'),('product','O')])]
result=ac.prepare(c,dict(items=rows,condition='acid',useRetrosynthesis=False,seconds=3))
assert not result['issues'],result
f=next(v for v in result['candidates'] if v['kind']=='fischer')
assert f['catalystChecks'][0]['status']=='regenerated',f['catalystChecks']
for step in f['preview']['steps']:
 assert [x['electrons'] for x in step['flows']]==[x['electrons'] for x in step['electronValidation']['operations']]
 assert any(row['graph'].get('presentation',{}).get('partialCharges',{}).get('values') for row in step['sources'])
assert all(op['electrons']==2 for step in f['assessmentInput']['steps'] for op in step['electronMovements'])
assert any(k['id']=='catalyst-cycle' for k in result['knowledge']['cards'])
# Common explicitly supplied acid catalysts must participate, not be duplicated as H+.
for acid in ['OS(=O)(=O)O','OP(=O)(O)O','Cl','Br']:
 newrows=[dict(r) for r in rows];newrows[2]=dict(id='2',role='catalyst',name=acid,graph=graph(acid))
 value=ac.prepare(c,dict(items=newrows,condition='acid',useRetrosynthesis=False,seconds=3))
 entry=next(v for v in value['candidates'] if v['kind']=='fischer')
 assert entry['catalystChecks'][0]['status']=='regenerated'
 assert not entry['missingReactants']
 assert len(entry['preview']['steps'][0]['flows'])==2
 assert Chem.GetFormalCharge(ac._parse(entry['preview']['steps'][0]['electronValidation']['states']['before']))==0
 print('explicit acid regenerated',acid,flush=True)
# Catalyst declared both in the role and as a product must be demanded once.
rows.append(dict(id='again',role='product',name='H+',graph=graph('[H+]')))
prob=ac.initial_problem(c,rows,'acid');assert prob['targets'].count('[H+]')==1
# A user-declared catalyst may not disappear in a formally balanced proposal.
before=ep.initial('[OH-].[H+]');ops=[dict(source=[1],sink=[1,2],electrons=2)]
after,_,_=ep.execute(before,ops);assert ep.identity(after)=='O'
try:ac.compile_result(c,dict(state=Chem.MolToSmiles(before,allHsExplicit=True),targets=['O','[H+]'],proposal=dict(status='proposal',notes=[],steps=[dict(label='Consume acid',moves=ops)])));raise AssertionError('Catalyst consumption accepted')
except ValueError:pass
(OUT/'report.json').write_text(json.dumps(checks,indent=2),encoding='utf-8')
print('catalyst and electron-pair contracts passed',flush=True)
