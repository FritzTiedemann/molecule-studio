import sys,json,pathlib,copy,time
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
import chemistry as core
from rdkit import Chem
out=ROOT/'.test-data/electrons411';out.mkdir(parents=True,exist_ok=True)
rows=[];fixtures=[]
cases=[('Coffein','Cn1c(=O)c2c(ncn2C)n(C)c1=O',8),('Theobromin','Cn1cnc2c1c(=O)[nH]c(=O)n2C',8),('Theophyllin','Cn1c(=O)c2[nH]cnc2n(C)c1=O',8),('Xanthin','O=c1[nH]c(=O)c2[nH]cnc2[nH]1',8),('Wasser','O',2),('Ammoniak','N',1),('Aceton','CC(=O)C',2),('Essigsäure','CC(=O)O',4),('Acetat','CC(=O)[O-]',5),('Pyridin','c1ccncc1',1),('Pyrrol','c1cc[nH]c1',1),('Pyridinium','c1cc[nH+]cc1',0),('Ammonium','[NH4+]',0),('Chlorid','[Cl-]',4),('Methylradikal','[CH3]',0),('Cyanid','[C-]#N',2),('Schwefelsäure','OS(=O)(=O)O',8),('Ammin-Wasser-Kupfer','N->[Cu+2]<-O',1),('Ammin-Boran','N->B',0)]
for name,smi,total in cases:
 g=core.run(dict(action='import',text=smi))['graph'];g['presentation']=dict(nonbonding=True)
 r=core.run(dict(action='nonbondingElectrons',graph=g));pairs=sum(q.get('pairs',0) for q in r['atoms'].values());assert pairs==total,(name,r)
 if name in ['Coffein','Theobromin','Theophyllin','Xanthin']:
  for a in g['atoms']:
   if a['element'] in ['N','O']:assert r['atoms'][a['id']]['pairs']==(1 if a['element']=='N' else 2)
 # Explicit drawing of hydrogens must not change the occupancy of heavy atoms.
 m=Chem.AddHs(core.from_graph(g));expanded=core.to_graph(m);rr=core.run(dict(action='nonbondingElectrons',graph=expanded))
 assert [q.get('pairs') for q in r['atoms'].values()]==[rr['atoms'][a['id']].get('pairs') for a in expanded['atoms'][:len(g['atoms'])]],name
 fixtures.append(dict(name=name,graph=g,counts=r['atoms']));rows.append(dict(name=name,pairs=pairs,explicitHydrogensPreserved=True))
for kind,smi in [('ionic','[Na+].[Cl-]'),('hydrogen','O.O')]:
 g=core.run(dict(action='import',text=smi))['graph'];before=core.run(dict(action='nonbondingElectrons',graph=g))['atoms'];g['bonds'].append(dict(id='contact',a=g['atoms'][0]['id'],b=g['atoms'][1]['id'],order=1,kind=kind));after=core.run(dict(action='nonbondingElectrons',graph=g))['atoms'];assert before==after;rows.append(dict(name=kind,contactDoesNotConsumeElectrons=True))
g=core.run(dict(action='import',text='C(F)(F)(F)F'))['graph'];g['atoms'].append(dict(id='extra',element='F',x=100,y=100));g['bonds'].append(dict(id='invalid',a=g['atoms'][0]['id'],b='extra',order=1));assert not core.validate_graph(g)['valid']
(out/'fixtures.json').write_text(json.dumps(fixtures,ensure_ascii=False),encoding='utf-8');(out/'report.json').write_text(json.dumps(dict(success=True,checks=rows),ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(dict(success=True,checks=len(rows))))
