"""Regression checks for the audit of 5.6.8 (27.11.2026).

F01: bromination of alkenes is an anti addition: cyclohexene gives trans-1,2-dibromocyclohexane (either enantiomer
     drawn counts, it forms as a racemate), cis is rejected with a reason; trans-2-butene gives meso, cis-2-butene the
     racemate; targets drawn without stereo still match.
F03: the coordination number counts every bond from the metal to a ligand atom (cisplatin: 4, not 2).
"""
import pathlib,sys,os
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
os.environ.update(OMP_NUM_THREADS='4',OPENBLAS_NUM_THREADS='4',PYTHONDONTWRITEBYTECODE='1')
import chemistry as c,reaction_planner as rp
from rdkit import Chem
def rows(spec):return [dict(id=str(i),role=role,name=s,coefficient=1,graph=c.run(dict(action='import',text=s))['graph']) for i,(role,s) in enumerate(spec)]
def centres(g):
 m=c.from_graph(g)
 for a in m.GetAtoms():a.SetAtomMapNum(0)
 return sorted(l for _,l in Chem.FindMolChiralCenters(Chem.RemoveHs(m),useLegacyImplementation=False))
def bromination(alkene,target):
 r=rp.complete(c,dict(items=rows([('reactant',alkene),('reactant','BrBr'),('product',target)]),condition='auto',useRetrosynthesis=False,seconds=20))
 found=[v for v in r.get('candidates',[]) if v.get('kind')=='halogenation']
 return r,(centres(found[0]['preview']['products'][0]['graph']) if found else None)
cases=[
 ('C1=CCCCC1','Br[C@H]1CCCC[C@@H]1Br',['S','S']),          # trans (S,S)
 ('C1=CCCCC1','Br[C@@H]1CCCC[C@H]1Br',['S','S']),          # trans (R,R): the racemate's other enantiomer
 ('C1=CCCCC1','BrC1CCCCC1Br',['S','S']),                   # no stereo drawn
 ('C1=CCCCC1','Br[C@@H]1CCCC[C@@H]1Br',None),              # cis: not from an anti addition
 ('C/C=C/C','C[C@H](Br)[C@@H](C)Br',['R','S']),            # trans-2-butene -> meso
 ('C/C=C/C','C[C@H](Br)[C@H](C)Br',None),
 (r'C/C=C\C','C[C@@H](Br)[C@@H](C)Br',['S','S']),          # cis-2-butene -> racemate
 (r'C/C=C\C','C[C@H](Br)[C@@H](C)Br',None),
 ('C=C','BrCCBr',[]),
]
for alkene,target,expected in cases:
 r,got=bromination(alkene,target)
 assert got==expected,(alkene,target,expected,got,r.get('summary'))
 if expected is None:assert 'Stereochemie' in r['summary'] or 'stereochemistry' in r['summary'],r['summary']
 print('ok',alkene,target,got,flush=True)
for smiles in ['N->[Pt@SP1](<-N)(Cl)Cl','N->[Pt@SP2](<-N)(Cl)Cl','[NH3][Pt]([NH3])(Cl)Cl']:
 g=c.run(dict(action='import',text=smiles))['graph'];r=c.run(dict(action='coordinationAnalysis',graph=g))
 pt=[x for x in r['centres'] if x['element']=='Pt'];assert len(pt)==1 and pt[0]['coordinationNumber']==4 and pt[0]['ligandCount']==4,(smiles,r['centres'])
 print('ok CN 4',smiles,flush=True)
# F11: salts and isotope labels get locally derived names that OPSIN reads back; radicals and 18O in a carboxy group
# say why there is none.
for smiles,expected,shown in [('[Na+].[O-]C(=O)c1ccccc1','sodium benzoate','Natriumbenzoat'),('[Ca+2].[O-]C(=O)c1ccccc1.[O-]C(=O)c1ccccc1','calcium dibenzoate','Calciumdibenzoat'),
                        ('[13CH3]CO','(2-13C)ethanol','(2-13C)ethanol'),('CC[13CH2]O','(1-13C)propan-1-ol','(1-13C)propan-1-ol')]:
 r=c.run(dict(action='identify',graph=c.run(dict(action='import',text=smiles))['graph'],online=False))
 assert r['iupac']==expected and r['name']==shown and r['verified'],(smiles,r.get('name'),r.get('iupac'))
 print('ok name',expected,flush=True)
for smiles,word in [('[CH3]','Radikal'),('CC(=O)[18OH]','Isotopenmarkierung')]:
 try:c.run(dict(action='identify',graph=c.run(dict(action='import',text=smiles))['graph'],online=False));raise AssertionError(smiles+' got a name')
 except ValueError as e:assert word in str(e),str(e)
 print('ok reason',smiles,flush=True)
# F10 and the R cases: the drawn neutral products after workup match (Claisen at the enolate, E1 and Sonogashira with
# Br- and the ammonium ion), a drawn water serves twice (SN1), and the SN1 rearrangement by a 1,2-hydride shift (R17).
for name,spec,kind,mode in [
 ('R07 Claisen',[('reactant','CC(=O)OC'),('reactant','CC(=O)OC'),('reagent','C[O-]'),('product','COC(=O)CC(C)=O'),('product','CO')],'claisen','mechanism'),
 ('R18 E1',[('reactant','CC(C)(C)Br'),('product','C=C(C)C'),('product','Br')],'e1','mechanism'),
 ('R27 Sonogashira',[('reactant','Brc1ccccc1'),('reactant','CC#C'),('reagent','CCN(CC)CC'),('product','CC#Cc1ccccc1'),('product','Br')],'sonogashira','net'),
 ('R09 Michael',[('reactant','CC(C)=O'),('reactant','C=CC(C)=O'),('reagent','[OH-]'),('product','CC(=O)CCCC(C)=O')],'michael','mechanism'),
 ('R17 SN1 rearrangement',[('reactant','CC(C)C(C)Br'),('reactant','O'),('product','CCC(C)(C)O'),('product','Br')],'sn1_hydride_shift','mechanism'),
 ('SN1 one water drawn',[('reactant','CC(C)(C)Br'),('reactant','O'),('product','CC(C)(C)O')],'sn1','mechanism')]:
 r=rp.complete(c,dict(items=rows(spec),condition='auto',useRetrosynthesis=False,seconds=25))
 found=[v for v in r['candidates'] if v['kind']==kind]
 assert found and found[0]['mode']==mode,(name,[(v['kind'],v['mode']) for v in r['candidates']])
 if kind=='claisen':assert found[0].get('workup') and 'Aufarbeitung' in found[0]['conditions'],found[0].get('conditions')
 print('ok',name,flush=True)
# Named reactions added 27.11.2026 (R cases and F12: they had no rule, so the search ran to its time limit). Each
# rule's own example gives its expected products with formally valid electron arrows; the planner finds each one.
import reaction_engine
from reaction_catalog import RULES
def plain(s):
 m=Chem.MolFromSmiles(s);Chem.RemoveStereochemistry(m);return Chem.MolToSmiles(m)
def shown(g):
 m=c.from_graph(g)
 for a in m.GetAtoms():a.SetAtomMapNum(0)
 m=Chem.RemoveHs(m);Chem.RemoveStereochemistry(m);return Chem.MolToSmiles(m)
for key in ['dieckmann','dieckmann6','pinacol','baeyer_villiger','cannizzaro','benzilic_acid','beckmann','heck','robinson','sn1_hydride_shift']:
 rule=RULES[key];items=[dict(id=str(i),role='reactant',graph=c.run(dict(action='import',text=s))['graph']) for i,s in enumerate(rule['example'])]
 options=reaction_engine.options(c,dict(kind=key,items=items))['candidates']
 r=reaction_engine.preview(c,dict(kind=key,items=items,candidate=options[0]['id']))
 got=[shown(p['graph']) for p in r['products']]
 assert all(plain(s) in got for s in rule['expected']),(key,got,rule['expected'])
 assert rule['mode']=='net' or all(s['electronValidation']['valid'] for s in r['steps']),key
 print('ok rule',key,flush=True)
for name,spec,kind in [
 ('Robinson',[('reactant','O=C1CCCCC1'),('reactant','C=CC(C)=O'),('reagent','[OH-]'),('product','O=C1CCC2CCCCC2=C1'),('product','O')],'robinson'),
 ('Benzilsäure',[('reactant','O=C(c1ccccc1)C(=O)c1ccccc1'),('reagent','[OH-]'),('product','OC(=O)C(O)(c1ccccc1)c1ccccc1')],'benzilic_acid'),
 ('Cannizzaro',[('reactant','O=Cc1ccccc1'),('reactant','O=Cc1ccccc1'),('reagent','[OH-]'),('product','OC(=O)c1ccccc1'),('product','OCc1ccccc1')],'cannizzaro'),
 ('Beckmann',[('reactant','CC(C)=NO'),('reagent','[H+]'),('product','CNC(C)=O')],'beckmann'),
 ('Baeyer-Villiger',[('reactant','O=C1CCCCC1'),('reactant','CC(=O)OO'),('product','O=C1CCCCCO1'),('product','CC(=O)O')],'baeyer_villiger'),
 ('Pinakol',[('reactant','CC(C)(O)C(C)(C)O'),('reagent','[H+]'),('product','CC(=O)C(C)(C)C'),('product','O')],'pinacol'),
 ('Dieckmann',[('reactant','CCOC(=O)CCCCC(=O)OCC'),('reagent','CC[O-]'),('product','CCOC(=O)C1CCCC1=O'),('product','CCO')],'dieckmann'),
 ('Heck (E gezeichnet)',[('reactant','Brc1ccccc1'),('reactant','C=CC(=O)OC'),('reagent','CCN(CC)CC'),('product','COC(=O)/C=C/c1ccccc1'),('product','Br')],'heck')]:
 r=rp.complete(c,dict(items=rows(spec),condition='auto',useRetrosynthesis=False,seconds=25))
 assert r['candidates'] and r['candidates'][0]['kind']==kind,(name,[v['kind'] for v in r['candidates']])
 print('ok planner',name,flush=True)

# "Alle Suchen" (5.7.0): the assistant's preparation also asks the reaction model; with or without its weights the
# rule routes stay and the model's part is reported (routes or the reason it is missing).
import assistant_chemistry
base=assistant_chemistry.prepare(c,dict(items=rows([('reactant','CBr'),('reactant','[OH-]'),('product','CO'),('product','[Br-]')]),condition='auto',useRetrosynthesis=False,seconds=25,includeModel=True))
assert any(x['kind']=='sn2' for x in base['candidates']),[x['kind'] for x in base['candidates']]
assert 'modelSearch' in base and isinstance(base['modelSearch'].get('routes'),int),base.get('modelSearch')
assert all('assessmentInput' in x for x in base['candidates'])
print('ok all searches: rules kept, model reported',flush=True)
