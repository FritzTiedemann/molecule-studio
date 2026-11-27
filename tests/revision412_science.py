import pathlib,sys,json,copy,random
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
import chemistry as c,bonding
from rdkit import Chem
out=ROOT/'.test-data/revision412-science';out.mkdir(parents=True,exist_ok=True);checks=[];fixtures=[]
def graph(s):return c.run(dict(action='import',text=s))['graph']
for name,s in [('Coffein','Cn1c(=O)c2c(ncn2C)n(C)c1=O'),('Theobromin','Cn1cnc2c1c(=O)[nH]c(=O)n2C'),('Benzol','c1ccccc1'),('Naphthalin','c1ccc2ccccc2c1'),('Cyclohexanon','O=C1CCCCC1')]:fixtures.append(dict(name=name,graph=graph(s)))
for s,total,hydrogen in [('[OH-]',1,1),('[NH4+]',4,1),('C[C@H](O)C(=O)O',6,1),('O',2,1),('CCO',6,1),('N',3,1),('CC(=O)O',4,1),('B',3,-1),('[SiH4]',4,-1),('[H][H]',0,None),('[H-]',0,None),('[2H]OC',3,1)]:
 g=graph(s);r=c.run(dict(action='oxidationNumbers',graph=g));values=[v for row in r['atoms'] for v in row['hydrogenValues']];assert len(values)==total,(s,values)
 if hydrogen is not None:assert all(v==hydrogen for v in values),(s,values)
 assert sum(a['value']+sum(a['hydrogenValues']) for a in r['atoms'])==r['charge']
 g['presentation']=dict(oxidation=dict(visible=True,values={a['id']:a['value'] for a in r['atoms']},hydrogens={a['id']:a['hydrogenValues'] for a in r['atoms']}));fixtures.append(dict(name=s,graph=g,oxidation=r));checks.append(dict(feature='oxidation',example=s,hydrogens=values))
for row in bonding.templates(c):
 r=c.run(dict(action='identify',graph=row['graph'],online=False));assert r['name']==row['name'],r;assert r['verification']['method']=='coordination-additive'
 # Name is independent of drawing and atom insertion order; stereochemistry is retained.
 m=c.from_graph(row['graph']);order=list(range(m.GetNumAtoms()));random.Random(12).shuffle(order);reordered=c.to_graph(Chem.RenumberAtoms(m,order));rr=c.run(dict(action='identify',graph=reordered,online=False));assert rr['name']==r['name'],(r,rr)
 checks.append(dict(feature='coordination',example=r['name'],reordered=True));fixtures.append(dict(name=r['name'],graph=row['graph']))
for smi,expected in [('[Fe+2](<-[C-]#N)(<-[C-]#N)(<-[C-]#N)(<-[C-]#N)(<-[C-]#N)<-[C-]#N','Hexacyanidoferrat(II)-Ion'),('[K+].[K+].[K+].[K+].[Fe+2](<-[C-]#N)(<-[C-]#N)(<-[C-]#N)(<-[C-]#N)(<-[C-]#N)<-[C-]#N','Kaliumhexacyanidoferrat(II)'),('[Co+3](<-N)(<-N)(<-N)(<-N)(<-N)<-N.[Cl-].[Cl-].[Cl-]','Hexaammincobalt(III)-chlorid'),('[Cu+2](<-O)(<-O)(<-O)(<-O)(<-O)<-O','Hexaaquakupfer(II)-Ion'),('[NH2]1CC[NH2]->[Cu+2]<-1','(Ethan-1,2-diamin)kupfer(II)-Ion')]:
 g=graph(smi);r=c.run(dict(action='identify',graph=g,online=False));assert r['name']==expected,(expected,r['name']);checks.append(dict(feature='coordination-general',example=expected));fixtures.append(dict(name=expected,graph=g))
for smi in ['P(C)(C)(C)->[Cu+2]','N->[Cu+2]<-N->[Ag+]','[NH2]CCN->[Cu+2]']:
 try:c.run(dict(action='identify',graph=graph(smi),online=False));raise AssertionError('Unsupported coordination name accepted: '+smi)
 except ValueError:checks.append(dict(feature='unsupported',example=smi))
(out/'fixtures.json').write_text(json.dumps(fixtures,ensure_ascii=False),encoding='utf-8');(out/'report.json').write_text(json.dumps(dict(success=True,checks=checks),ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(dict(success=True,checks=len(checks))))
