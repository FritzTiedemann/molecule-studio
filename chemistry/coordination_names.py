"""Additive names for a bounded, fully identified mononuclear ligand inventory.

IUPAC Brief Guide / Red Book IR-7 and IR-9. Does not infer geometry from 2D.
Unknown donor connectivity, bridging, hapticity or stereochemistry is rejected.
"""
from collections import Counter
from i18n import tr
from functools import lru_cache
from itertools import permutations
from rdkit import Chem

PREFIX={1:'',2:'di',3:'tri',4:'tetra',5:'penta',6:'hexa',7:'hepta',8:'octa',9:'nona',10:'deca',11:'undeca',12:'dodeca'}
COMPLEX_PREFIX={1:'',2:'bis',3:'tris',4:'tetrakis',5:'pentakis',6:'hexakis'}
# pattern, German, English, required donor atoms, organic/compound multiplier
LIGANDS=[('N','ammin','ammine',('N',),False),('O','aqua','aqua',('O',),False),
 ('[OH-]','hydroxido','hydroxido',('O',),False),('[F-]','fluorido','fluorido',('F',),False),
 ('[Cl-]','chlorido','chlorido',('Cl',),False),('[Br-]','bromido','bromido',('Br',),False),('[I-]','iodido','iodido',('I',),False),
 ('[C-]#N','cyanido','cyanido',('C',),False),('[C-]#[O+]','carbonyl','carbonyl',('C',),False),
 ('NCCN','ethan-1,2-diamin','ethane-1,2-diamine',('N','N'),True),
 ('[O-]C(=O)C(=O)[O-]','oxalato','oxalato',('O-','O-'),True),
 ('n1ccccc1','pyridin','pyridine',('N',),True)]
ANION_METALS={'Fe':('ferrat','ferrate'),'Cu':('cuprat','cuprate'),'Ag':('argentat','argentate'),
 'Au':('aurat','aurate'),'Sn':('stannat','stannate'),'Pb':('plumbat','plumbate'),
 'Zn':('zincat','zincate'),'Pt':('platinat','platinate'),'Pd':('palladat','palladate'),
 'Co':('cobaltat','cobaltate'),'Ni':('nickelat','nickelate'),'Cr':('chromat','chromate'),
 'Mn':('manganat','manganate'),'Cd':('cadmat','cadmate'),'Hg':('mercurat','mercurate')}

def _identity(m):
 n=Chem.Mol(m)
 for a in n.GetAtoms():a.SetAtomMapNum(0)
 return Chem.MolToSmiles(Chem.RemoveHs(n),isomericSmiles=True)

@lru_cache(maxsize=1)
def _ligands():
 return {_identity(Chem.MolFromSmiles(s)):(de,en,donors,compound) for s,de,en,donors,compound in LIGANDS}

@lru_cache(maxsize=1)
def _stereo_examples():
 import chemistry as core,bonding
 examples=[]
 for row in bonding.templates(core):
  prefix=row['name'].split('-')[0]
  if prefix in ('cis','trans','fac','mer'):
   m=core.from_graph(row['graph'])
   # RDKit emits symmetry-equivalent SP/OH permutation strings. Enumerate the
   # small reference ligand permutations; never use substructure chirality
   # matching, which does not distinguish these configurations in this runtime.
   for order in permutations(range(1,m.GetNumAtoms())):examples.append((_identity(Chem.RenumberAtoms(m,[0,*order])),prefix))
 result={}
 for key,prefix in examples:
  if key in result and result[key]!=prefix:raise ValueError(tr('Die Koordinationskonfiguration ist nicht eindeutig.','The coordination configuration is not unambiguous.'))
  result[key]=prefix
 return result

def _entity(m,base):
 atoms=list(m.GetAtoms());centres=[a for a in atoms if a.GetAtomicNum() in base.METALS]
 if len(centres)!=1:return None
 centre=centres[0];symbol=centre.GetSymbol();idx=centre.GetIdx()
 if symbol not in base.ELEMENTS:return None
 incoming=list(centre.GetBonds())
 if not incoming or any(b.GetBondType()!=Chem.BondType.DATIVE or b.GetEndAtomIdx()!=idx for b in incoming):return None
 if any(b.GetBondType()==Chem.BondType.DATIVE and b.GetEndAtomIdx()!=idx for b in m.GetBonds()):return None
 if any(a.GetIsotope() or a.GetNumRadicalElectrons() for a in atoms):return None
 donors={b.GetBeginAtomIdx() for b in incoming}
 original=Chem.Mol(m)
 for a in original.GetAtoms():a.SetIntProp('_coordOrig',a.GetIdx())
 cut=Chem.RWMol(original);cut.RemoveAtom(idx);ligand_mol=cut.GetMol()
 try:Chem.SanitizeMol(ligand_mol);fragments=Chem.GetMolFrags(ligand_mol,asMols=True,sanitizeFrags=True)
 except Exception:return None
 groups=Counter();definitions={};ligand_charge=0
 for ligand in fragments:
  key=_identity(ligand);definition=_ligands().get(key)
  if not definition:return None
  de,en,required,compound=definition
  actual=[]
  for a in ligand.GetAtoms():
   if a.GetIntProp('_coordOrig') in donors:actual.append(a.GetSymbol()+('-' if a.GetSymbol()+'-' in required and a.GetFormalCharge()<0 else ''))
  # A neutral N/O pattern must match the exact donor element, not its charge suffix.
  expected=Counter(required);actual=Counter(actual)
  if actual!=expected:return None
  groups[key]+=1;definitions[key]=definition;ligand_charge+=Chem.GetFormalCharge(ligand)
 charge=Chem.GetFormalCharge(m);oxidation=charge-ligand_charge
 if not -4<=oxidation<=8:return None
 stereo=''
 if centre.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED:
  # Known square-planar / octahedral permutations, compared by full isomeric graph.
  normalized=Chem.Mol(m);c=normalized.GetAtomWithIdx(idx)
  if centre.GetChiralTag()==Chem.ChiralType.CHI_SQUAREPLANAR:c.SetAtomicNum(78);c.SetFormalCharge(2)
  elif centre.GetChiralTag()==Chem.ChiralType.CHI_OCTAHEDRAL:c.SetAtomicNum(27);c.SetFormalCharge(3)
  else:return None
  stereo=_stereo_examples().get(_identity(normalized))
  if not stereo:return None
 def lig_name(key,lang):
  de,en,_,compound=definitions[key];name=(de,en)[lang];count=groups[key]
  if compound:
   if count not in COMPLEX_PREFIX:return None
   return (COMPLEX_PREFIX[count]+'('+name+')') if count>1 else '('+name+')'
  if count not in PREFIX:return None
  return PREFIX[count]+name
 def make(lang):
  order=sorted(groups,key=lambda key:definitions[key][lang]);parts=[lig_name(key,lang) for key in order]
  if any(p is None for p in parts):return None
  if charge<0:
   if symbol not in ANION_METALS:return None
   metal=ANION_METALS[symbol][lang]
  else:metal=base.ELEMENTS[symbol][lang].lower()
  state=('−' if oxidation<0 else '')+base.roman(abs(oxidation)) if oxidation else '0'
  return (stereo+'-' if stereo else '')+''.join(parts)+metal+'('+state+')'
 de,en=make(0),make(1)
 if not de or not en:return None
 body=de[len(stereo)+1:] if stereo else de
 first=next((i for i,x in enumerate(body) if x.isalpha()),0);body=body[:first]+body[first].upper()+body[first+1:];de=(stereo+'-' if stereo else '')+body
 return dict(de=de,en=en,charge=charge,oxidation=oxidation,stereo=stereo,ligands=sum(groups.values()),coordinationNumber=len(donors))

def name(m,base):
 if not any(b.GetBondType()==Chem.BondType.DATIVE for b in m.GetBonds()):return None
 parts=Chem.GetMolFrags(m,asMols=True,sanitizeFrags=True);entities=[];others=[]
 for p in parts:
  if any(b.GetBondType()==Chem.BondType.DATIVE for b in p.GetBonds()):
   value=_entity(p,base)
   if not value:return None
   entities.append(value)
  else:others.append(p)
 if not entities:return None
 entity=entities[0]
 if any(e!=entity for e in entities):return None
 de,en=entity['de'],entity['en']
 if not others:
  if len(entities)!=1:return None
  if entity['charge']:de+='-Ion'
 else:
  if Chem.GetFormalCharge(m)!=0 or not entity['charge']:return None
  keys={_identity(p) for p in others}
  if len(keys)!=1:return None
  key=next(iter(keys))
  if entity['charge']>0:
   if key not in base.ANION_MAP:return None
   ade,aen=base.ANION_MAP[key];de+='-'+ade;en+=' '+aen
  else:
   cation=others[0]
   if cation.GetNumAtoms()!=1:return None
   a=cation.GetAtomWithIdx(0);symbol=a.GetSymbol()
   fixed={'Li':1,'Na':1,'K':1,'Rb':1,'Cs':1,'Mg':2,'Ca':2,'Sr':2,'Ba':2}
   if symbol not in fixed or a.GetFormalCharge()!=fixed[symbol] or a.GetIsotope():return None
   cde,cen,_=base.ELEMENTS[symbol];de=cde+de[0].lower()+de[1:];en=cen+' '+en
 notes=[tr('Additiver Name aus vollständiger Ligandenidentität, gezeichneter Donorbindung und Ladungsbilanz.','Additive name from the complete ligand identity, drawn donor bond and charge balance.')]
 if not entity['stereo']:notes.append(tr('Keine räumliche cis/trans-, fac/mer- oder Δ/Λ-Konfiguration aus der Zeichenlage abgeleitet.','No spatial cis/trans, fac/mer or Δ/Λ configuration derived from the drawing.'))
 return dict(name=de,iupac=en,verified=True,local=True,source=tr('Lokale additive Koordinationsnomenklatur · Liganden und Ladungsbilanz geprüft','Local additive coordination nomenclature · ligands and charge balance checked'),
  verification=dict(method='coordination-additive',label=tr('Liganden, Donorstellen und Ladungsbilanz geprüft','Ligands, donor sites and charge balance checked'),fullStructure=True),notes=notes,coordination=entity)
