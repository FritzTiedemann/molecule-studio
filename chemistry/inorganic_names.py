"""Bounded inorganic composition nomenclature; never an organic-name guess.

IUPAC Red Book / Brief Guide: charged entities, Stock names and hydrate
composition. Coordination geometry is never discarded to force a match.
"""
import collections
from rdkit import Chem
from rdkit.Chem import rdMolDescriptors
from rdkit.Chem.MolStandardize import rdMolStandardize

METALS={3,4,11,12,13,19,20,*range(21,32),37,38,*range(39,51),55,56,*range(57,85)}
ELEMENTS={
 'Li':('Lithium','lithium',False),'Na':('Natrium','sodium',False),'K':('Kalium','potassium',False),
 'Rb':('Rubidium','rubidium',False),'Cs':('Cäsium','caesium',False),'Mg':('Magnesium','magnesium',False),
 'Ca':('Calcium','calcium',False),'Sr':('Strontium','strontium',False),'Ba':('Barium','barium',False),
 'Al':('Aluminium','aluminium',False),'Zn':('Zink','zinc',False),'Cd':('Cadmium','cadmium',False),
 'Ag':('Silber','silver',False),'Fe':('Eisen','iron',True),'Cu':('Kupfer','copper',True),
 'Co':('Cobalt','cobalt',True),'Ni':('Nickel','nickel',True),'Cr':('Chrom','chromium',True),
 'Mn':('Mangan','manganese',True),'Sn':('Zinn','tin',True),'Pb':('Blei','lead',True),
 'Pd':('Palladium','palladium',True),
 'Hg':('Quecksilber','mercury',True),'Au':('Gold','gold',True),'Pt':('Platin','platinum',True),
}
REFERENCE=[
 ('O=S(=O)(Cl)Cl','Sulfurylchlorid','sulfuryl dichloride'),('O=S(Cl)Cl','Thionylchlorid','thionyl dichloride'),
 ('O=S=O','Schwefeldioxid','sulfur dioxide'),('O=S(=O)=O','Schwefeltrioxid','sulfur trioxide'),
 ('OS(=O)(=O)O','Schwefelsäure','sulfuric acid'),('OS(=O)O','Schweflige Säure','sulfurous acid'),
 ('OP(=O)(O)O','Phosphorsäure','phosphoric acid'),('O=[N+]([O-])O','Salpetersäure','nitric acid'),
 ('O=N[O]','Stickstoffdioxid','nitrogen dioxide'),('[N]=O','Stickstoffmonoxid','nitrogen monoxide'),
 ('N#N','Stickstoff','dinitrogen'),('O=O','Sauerstoff','dioxygen'),('O','Wasser','water'),
 ('OO','Wasserstoffperoxid','hydrogen peroxide'),('N','Ammoniak','ammonia'),
 ('Cl','Chlorwasserstoff','hydrogen chloride'),('Br','Bromwasserstoff','hydrogen bromide'),
 ('ClCl','Chlor','dichlorine'),('BrBr','Brom','dibromine'),('II','Iod','diiodine'),
 ('O=C=O','Kohlenstoffdioxid','carbon dioxide'),('[C-]#[O+]','Kohlenstoffmonoxid','carbon monoxide'),
 ('P(Cl)(Cl)Cl','Phosphortrichlorid','phosphorus trichloride'),('P(Cl)(Cl)(Cl)(Cl)Cl','Phosphorpentachlorid','phosphorus pentachloride'),
 ('O=P(Cl)(Cl)Cl','Phosphorylchlorid','phosphoryl trichloride'),('S1SSSSSSS1','Cyclooctaschwefel','octasulfur'),
]
ANIONS=[
 ('[F-]','fluorid','fluoride'),('[Cl-]','chlorid','chloride'),('[Br-]','bromid','bromide'),('[I-]','iodid','iodide'),
 ('[O-2]','oxid','oxide'),('[S-2]','sulfid','sulfide'),('[OH-]','hydroxid','hydroxide'),('[H-]','hydrid','hydride'),
 ('[O-][O-]','peroxid','peroxide'),('[O-]S(=O)(=O)[O-]','sulfat','sulfate'),('[O-]S(=O)[O-]','sulfit','sulfite'),
 ('OS(=O)(=O)[O-]','hydrogensulfat','hydrogen sulfate'),('[O-][N+](=O)[O-]','nitrat','nitrate'),('[O-]N=O','nitrit','nitrite'),
 ('[O-]C(=O)[O-]','carbonat','carbonate'),('OC(=O)[O-]','hydrogencarbonat','hydrogen carbonate'),
 ('[O-]P(=O)([O-])[O-]','phosphat','phosphate'),('OP(=O)([O-])[O-]','hydrogenphosphat','hydrogen phosphate'),
 ('OP(=O)(O)[O-]','dihydrogenphosphat','dihydrogen phosphate'),('[C-]#N','cyanid','cyanide'),
 ('[O-][Mn](=O)(=O)=O','permanganat','permanganate'),('[O-][Cr](=O)(=O)[O-]','chromat','chromate'),
 ('CC(=O)[O-]','acetat','acetate'),
]


def identity(m):
 m=Chem.Mol(m)
 for a in m.GetAtoms():a.SetAtomMapNum(0)
 return Chem.MolToSmiles(Chem.RemoveHs(m),isomericSmiles=True)


def _simple_metal_halide(m):
 atoms=list(m.GetAtoms())
 if not (atoms and any(a.GetAtomicNum() in METALS for a in atoms) and all(a.GetAtomicNum() in METALS|{9,17,35,53} and a.GetChiralTag()==Chem.ChiralType.CHI_UNSPECIFIED for a in atoms) and all(b.GetBondType()==Chem.BondType.SINGLE for b in m.GetBonds())):return False
 for p in Chem.GetMolFrags(m,asMols=True):
  if p.GetNumBonds() and (Chem.GetFormalCharge(p)!=0 or sum(a.GetAtomicNum() in METALS for a in p.GetAtoms())!=1 or any(a.GetAtomicNum() in (9,17,35,53) and a.GetDegree()!=1 for a in p.GetAtoms())):return False
 return True


def normalized(m):
 m=Chem.Mol(m)
 for a in m.GetAtoms():a.SetAtomMapNum(0)
 m=rdMolStandardize.Normalize(m)
 if _simple_metal_halide(m):m=rdMolStandardize.MetalDisconnector().Disconnect(m)
 Chem.SanitizeMol(m)
 return m


def equivalent(a,b):
 """Full identity or a narrow valence/ionic representation equivalence.

 No neutralization, fragment removal, tautomerization or general metal
 disconnection. In particular this cannot turn cis into trans complexes.
 """
 if Chem.GetFormalCharge(a)!=Chem.GetFormalCharge(b):return False
 def inventory(m):return collections.Counter((x.GetAtomicNum(),x.GetIsotope()) for x in Chem.AddHs(m).GetAtoms())
 if inventory(a)!=inventory(b):return False
 if identity(a)==identity(b):return True
 return identity(normalized(a))==identity(normalized(b))


def _key(s):return identity(normalized(Chem.MolFromSmiles(s)))
REFERENCE_MAP={_key(s):(de,en) for s,de,en in REFERENCE}
ANION_MAP={_key(s):(de,en) for s,de,en in ANIONS}


def inorganic(m):
 atoms=list(m.GetAtoms())
 parts=Chem.GetMolFrags(normalized(m),asMols=True)
 ionic=all(identity(p) in ANION_MAP or identity(p)=='[NH4+]' or identity(p)=='O' for p in parts) and any(Chem.GetFormalCharge(p) for p in parts)
 return not any(a.GetAtomicNum()==6 for a in atoms) or any(a.GetAtomicNum() in METALS for a in atoms) or identity(normalized(m)) in REFERENCE_MAP or identity(normalized(m)) in ANION_MAP or ionic


def defined_assembly(m):
 parts=Chem.GetMolFrags(m,asMols=True)
 charged=[p for p in parts if Chem.GetFormalCharge(p)]
 neutral=[p for p in parts if not Chem.GetFormalCharge(p)]
 return bool(charged) and Chem.GetFormalCharge(m)==0 and all(identity(p)=='O' for p in neutral)


def roman(n):
 out=''
 for value,text in [(1000,'M'),(900,'CM'),(500,'D'),(400,'CD'),(100,'C'),(90,'XC'),(50,'L'),(40,'XL'),(10,'X'),(9,'IX'),(5,'V'),(4,'IV'),(1,'I')]:
  while n>=value:out+=text;n-=value
 return out


def name(m):
 import coordination_names
 coordination=coordination_names.name(m,__import__(__name__))
 if coordination:return coordination
 original=m;m=normalized(m);key=identity(m)
 if key in REFERENCE_MAP:return _result(original,*REFERENCE_MAP[key],'reference-structure')
 if key in ANION_MAP:
  de,en=ANION_MAP[key];return _result(original,de[0].upper()+de[1:]+'-Ion',en,'ion-composition')
 parts=Chem.GetMolFrags(m,asMols=True);waters=[p for p in parts if identity(p)=='O'];parts=[p for p in parts if identity(p)!='O']
 positives=[p for p in parts if Chem.GetFormalCharge(p)>0];negatives=[p for p in parts if Chem.GetFormalCharge(p)<0]
 if len(parts)==1 and positives:
  p=positives[0]
  if p.GetNumAtoms()==1 and p.GetAtomWithIdx(0).GetSymbol() in ELEMENTS and not p.GetAtomWithIdx(0).GetIsotope():
   charge=Chem.GetFormalCharge(p);de,en,_=ELEMENTS[p.GetAtomWithIdx(0).GetSymbol()]
   return _result(original,de+'('+roman(charge)+')-Ion',en+'('+str(charge)+'+)','ion-composition')
 if not positives or not negatives or len(positives)+len(negatives)!=len(parts) or Chem.GetFormalCharge(m)!=0:return None
 poskeys={identity(p) for p in positives};negkeys={identity(p) for p in negatives}
 if len(poskeys)!=1 or len(negkeys)!=1:return None
 positive=positives[0];atom=positive.GetAtomWithIdx(0);charge=Chem.GetFormalCharge(positive)
 if identity(positive)=='[NH4+]':de,en='Ammonium','ammonium'
 elif positive.GetNumAtoms()==1 and atom.GetSymbol() in ELEMENTS and not atom.GetIsotope():
  de,en,stock=ELEMENTS[atom.GetSymbol()]
  fixed={'Li':1,'Na':1,'K':1,'Rb':1,'Cs':1,'Mg':2,'Ca':2,'Sr':2,'Ba':2,'Al':3,'Zn':2,'Cd':2,'Ag':1}
  if not stock and charge!=fixed[atom.GetSymbol()]:return None
  if stock:de+='('+roman(charge)+')';en+='('+roman(charge)+')'
 else:return None
 if next(iter(negkeys)) not in ANION_MAP:return None
 ade,aen=ANION_MAP[next(iter(negkeys))]
 german=de+('-' if '(' in de else '')+ade
 english=en+' '+aen
 if waters:
  import math
  units=math.gcd(len(positives),len(negatives))
  if len(waters)%units:return None
  water_count=len(waters)//units
  prefixes={1:('Mono','mono'),2:('Di','di'),3:('Tri','tri'),4:('Tetra','tetra'),5:('Penta','penta'),6:('Hexa','hexa'),7:('Hepta','hepta'),8:('Octa','octa'),10:('Deca','deca'),12:('Dodeca','dodeca')}
  if water_count not in prefixes:return None
  a,b=prefixes[water_count];german+='-'+a+'hydrat';english+=' '+b+'hydrate'
 return _result(original,german,english,'ionic-composition',notes=['Name der angegebenen Ionenstöchiometrie'+(' einschließlich Wasseranteilen; keine Kristallstruktur- oder Phasenbestimmung.' if waters else '; keine Aussage über Kristallstruktur oder Stabilität.')])


def _result(m,de,en,method,**extra):
 return dict(name=de,iupac=en,verified=True,local=True,source='Lokale anorganische Nomenklatur · Struktur und Zusammensetzung geprüft',
             verification=dict(method=method,label='Anorganische Zusammensetzung geprüft',fullStructure=method=='reference-structure'),**extra)
