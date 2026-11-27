import pathlib,sys,os,json,math,collections,copy,traceback
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
os.environ.update(OMP_NUM_THREADS='4',OPENBLAS_NUM_THREADS='4',PYTHONDONTWRITEBYTECODE='1')
OUT=ROOT/'.test-data/science416';OUT.mkdir(parents=True,exist_ok=True)
os.environ.update(MOLECULE_STUDIO_CACHE=str(OUT/'cache'),MOLECULE_STUDIO_WORK=str(OUT/'work'))
import chemistry as c,assistant_chemistry as ac,projections,partial_charges as pc
from rdkit import Chem
checks=[]
def rec(feature,case,details=None):checks.append(dict(feature=feature,case=case,details=details));print(feature,case,flush=True)
def graph(s):return c.run(dict(action='import',text=s))['graph']
def rows(spec):return [dict(id=str(i),role=role,name=s,coefficient=.1 if role=='catalyst' else 1,graph=graph(s)) for i,(role,s) in enumerate(spec)]
def run():
 for s in ['C[C@H](O)C(=O)O','C[C@@H](O)C(=O)O','F/C=C/F','F/C=C\\F','C[C@H]1CCC[C@@H](C)C1','C[C@@H]1CCC[C@@H](C)C1']:
  g=graph(s);r=c.run(dict(action='conformer',graph=g));assert r['stereoVerified'];projections.verify_model(Chem.AddHs(c.from_graph(g)),r);rec('3d-stereo',s)
 for s in ['C1CCCCC1','C[C@H]1CCC[C@@H](C)C1','C[C@@H]1CCC[C@@H](C)C1']:
  g=graph(s)
  for kind,flip in [('chair',False),('chair',True),('boat',False)]:
   r=c.run(dict(action='specialProjection',graph=g,kind=kind,ringFlip=flip))
   assert r['verified'] and r['model']['stereoVerified']
   assert c.name_identity(c.from_graph(r['graph']))==c.name_identity(c.from_graph(g))
   expected={g['atoms'][i]['id']:v for i,v in Chem.FindMolChiralCenters(c.from_graph(g),includeUnassigned=True,useLegacyImplementation=False)}
   actual={r['graph']['atoms'][i]['id']:v for i,v in Chem.FindMolChiralCenters(c.from_graph(r['graph']),includeUnassigned=True,useLegacyImplementation=False)}
   assert actual==expected,(expected,actual)
   projections.verify_model(Chem.AddHs(c.from_graph(g)),r['model']);assert all(a['element']!='H' for a in r['graph']['atoms'])
   rec('ring-stereo',s+':'+kind+str(flip),dict(atoms=len(r['graph']['atoms'])))
 spec=[('reactant','CC(=O)O'),('reactant','CCO'),('catalyst','OS(=O)(=O)O'),('product','CC(=O)OCC'),('product','O')]
 for acid in ['OS(=O)(=O)O','OP(=O)(O)O','Cl','Br']:
  rr=rows(spec);rr[2]['graph']=graph(acid);rr[2]['name']=acid
  r=ac.prepare(c,dict(items=rr,condition='acid',useRetrosynthesis=False,seconds=3))
  f=next(v for v in r['candidates'] if v['kind']=='fischer');assert f['catalystChecks'][0]['status']=='regenerated'
  assert not f['missingReactants'],f['missingReactants']
  bal=f['assessmentInput']['materialBalance'];assert bal['allRequiredContained'];assert bal['explicitWater']==1
  assert '[H+]' not in bal['initialSpecies'],bal
  assert c.name_identity(c.from_graph(rr[2]['graph'])) in bal['regeneratedSpecies'],bal
  assert len(f['preview']['steps'])>=4
  for step in f['preview']['steps']:assert step['electronValidation']['valid']
  (OUT/('catalyst-'+str(len(checks))+'.json')).write_text(json.dumps(f),encoding='utf-8')
  rec('catalyst',acid,dict(steps=len(f['preview']['steps']),balance=bal))
 for name,sp,condition in [
  ('Propanol/HBr/H2SO4',[('reactant','CCCO'),('reactant','Br'),('catalyst','OS(=O)(=O)O'),('product','CCCBr'),('product','O')],'acid'),
  ('Radical sulfuryl chloride',[('reactant','C1CCCCC1'),('reactant','O=S(=O)(Cl)Cl'),('product','ClC1CCCCC1')],'radical'),
  ('Base aldol',[('reactant','CC=O'),('reactant','CC=O'),('catalyst','[OH-]'),('product','CC(O)CC=O')],'base')]:
  r=ac.prepare(c,dict(items=rows(sp),condition=condition,useRetrosynthesis=False,seconds=4));assert r['candidates'],(name,r)
  for f in r['candidates']:
   if f.get('preview'):
    for step in f['preview']['steps']:assert step['electronValidation']['valid']
  rec('reaction',name,[dict(label=f['label'],catalyst=f.get('catalystChecks'),missing=[a.get('smiles') for a in f.get('missingReactants',[])]) for f in r['candidates'][:4]])
 for s in ['O','CCO','CC(=O)C','CC(=O)[O-]','C[NH3+]','c1ccncc1','CCCCCC']:
  g=graph(s);r=pc.calculate(c,g);assert abs(r['sum']-Chem.GetFormalCharge(c.from_graph(g)))<1e-5
  assert len(r['atoms'])==Chem.AddHs(c.from_graph(g)).GetNumAtoms()
  assert set(r['suggestedAtoms'])<=set(a['id'] for a in g['atoms'])
  if s=='CCCCCC':assert not r['suggestedAtoms']
  if s in ['CC(=O)[O-]','C[NH3+]']:assert all(a['id'] not in r['suggestedAtoms'] for a in g['atoms'] if a.get('charge',0))
  rec('partial-charge',s,dict(sum=r['sum'],labels=len(r['suggestedAtoms'])))
 for s,h,cnt in [('CCO',5,2),('CC(=O)C',6,3),('c1ccccc1',6,6),('CC(=O)OCC',8,4),('Cc1ccccc1',8,7),('CC(=O)Oc1ccccc1C(=O)O',7,9)]:
  for nucleus,total in [('1H',h),('13C',cnt)]:
   g=graph(s);r=c.run(dict(action='predictNMR',graph=g,nucleus=nucleus));assert r['signals']
   for a in r['signals']:assert math.isfinite(a['ppm']) and a['observations']>=5 and a['spread']>=0 and set(a['atoms'])<=set(v['id'] for v in g['atoms'])
   assigned=sum(a['count'] for a in r['signals']);assert assigned<=total,(s,nucleus,assigned,total)
   if not r['missingAtoms']:assert assigned==total,(s,nucleus,assigned,total)
   if s=='c1ccccc1':assert len(r['signals'])==1 and (6.7<r['signals'][0]['ppm']<8 if nucleus=='1H' else 120<r['signals'][0]['ppm']<140)
   if s=='CC(=O)C' and nucleus=='13C':assert any(195<a['ppm']<220 for a in r['signals'])
   rec('nmr',s+':'+nucleus,dict(signals=[(a['ppm'],a['count'],a['weak']) for a in r['signals']],missing=len(r['missingAtoms'])))
 for s in ['[Na+].[Cl-]','C[NH3+]','[CH3]']:
  try:c.run(dict(action='predictNMR',graph=graph(s)));raise AssertionError('unsupported prediction accepted')
  except ValueError:rec('nmr-reject',s)
 for s,word in [('Cn1c(=O)c2c(ncn2C)n(C)c1=O','Coffein'),('CC(=O)C','Aceton'),('c1ccccc1','Benzol'),('[Na+].[Cl-]','Natriumchlorid')]:
  r=c.run(dict(action='identify',graph=graph(s),online=False));assert any(word.casefold() in n.casefold() for n in r['commonNames']),(s,r)
  rec('names',s,dict(name=r['name'],common=r['commonNames'],iupac=r.get('iupac')))
try:run()
finally:(OUT/'report.json').write_text(json.dumps(dict(checks=checks),ensure_ascii=False,indent=2),encoding='utf-8')
print('PASSED',len(checks))
