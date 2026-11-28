"""Local, bounded reaction recipes with independently checked intermediate graphs."""
import collections,copy,itertools,json
import i18n
from i18n import tr
from rdkit import Chem
from reaction_catalog import RULES,VERSION

LEGACY={
 'sn2':dict(label='SN2-Substitution',family='Substitution / Eliminierung',roles=['Alkylhalogenid','Anionisches Nukleophil'],example=['CBr','[OH-]'],aliases=['Williamson','Finkelstein','Gabriel mit N-Anion']),
 'e2':dict(label='E2-Eliminierung',family='Substitution / Eliminierung',roles=['Alkylhalogenid','Anionische Base'],example=['CC(C)Br','[OH-]']),
 'proton':dict(label='Protonenübertragung',family='Säure / Base',roles=['H-Donor','Base'],example=['Cl','[OH-]']),
 'addition':dict(label='Nukleophile Carbonyladdition',family='Carbonyle',roles=['Aldehyd / Keton','Anionisches Nukleophil'],example=['CC=O','[C-]#N']),
}
NOTICE='Lokaler formaler Vorschlag unter den gewählten Annahmen. Keine Vorhersage von Ausbeute, Geschwindigkeit, Gleichgewicht oder bevorzugten Konkurrenzreaktionen.'
EXAMPLE_NAMES={'O':'Wasser','CO':'Methanol','CCO':'Ethanol','CC=O':'Ethanal','CC(C)=O':'Aceton','CC(=O)O':'Essigsäure','CC(=O)Cl':'Acetylchlorid','CC(=O)OC':'Essigsäuremethylester','CC(=O)N':'Acetamid','CC(=O)OC(C)=O':'Essigsäureanhydrid','CBr':'Brommethan','CC(C)Br':'2-Brompropan','CC(C)(C)Br':'2-Brom-2-methylpropan','CN':'Methylamin','CNC':'Dimethylamin','CCN(CC)CC':'Triethylamin','N':'Ammoniak','NN':'Hydrazin','c1ccccc1':'Benzol','Brc1ccccc1':'Brombenzol','C=C':'Ethen','C=CC':'Propen','C=CC=C':'Buta-1,3-dien','CC#C':'Propin','Br':'Bromwasserstoff','Cl':'Chlorwasserstoff','I':'Iodwasserstoff','BrBr':'Brom','OO':'Wasserstoffperoxid','[OH-]':'Hydroxid','[C-]#N':'Cyanid','[NH2-]':'Amidion','[H+]':'Proton (H⁺)','[H-]':'Hydridäquivalent','[H][H]':'Wasserstoff','[H][H].[H][H]':'Zwei Wasserstoffäquivalente','[H][H].[H][H].[H][H]':'Drei Wasserstoffäquivalente','Br.Br':'Zwei Äquivalente Bromwasserstoff','CSC':'Dimethylsulfid','[O-][O+]=O':'Ozon','[CH3-].[Li+]':'Methyllithium (ionisches Modell)','C[O-]':'Methoxid','CC[O-]':'Ethoxid','CC(=O)OO':'Peressigsäure','O=[N+]=O':'Nitroniumion','CC(=O)CC(=O)O':'Acetessigsäure'}

def catalog(core,req):
 rows=[]
 for key,rule in {**LEGACY,**RULES}.items():
  rows.append(dict(id=key,label=rule['label'],family=rule['family'],roles=rule['roles'],example=rule['example'],exampleNames=[EXAMPLE_NAMES.get(s,'') for s in rule['example']],aliases=rule.get('aliases',[]),mode=rule.get('mode','mechanism'),steps=len(rule.get('steps',[None])),note=rule.get('note',''),conditions=rule.get('conditions','')))
 return dict(version=VERSION,entries=rows,local=True)

def input_matches(core,req):
 key=req.get('kind');rule=RULES.get(key)
 patterns=rule['patterns'] if rule else {
  'sn2':['[C;X4]-[Cl,Br,I]','[C,N,O,S,F,Cl,Br,I;-1]'],
  'e2':['[C;X4]([Cl,Br,I])-[C;X4]-[H]','[C,N,O,S;-1]'],
  'proton':['[N,O,S,Cl,Br,I]-[H]','[N,O,S;+0,-1]'],
  'addition':['[C;X3]=[O]','[C,N,O,S;-1]']}.get(key,[])
 molecules=[]
 for item in req.get('items',[])[:100]:
  try:m=Chem.AddHs(core.from_graph(item.get('graph')))
  except Exception:m=None
  molecules.append(m)
 return dict(matches=[[i for i,m in enumerate(molecules) if m is not None and m.HasSubstructMatch(Chem.MolFromSmarts(pattern))] for pattern in patterns],local=True)

def prepare(core,req):
 rule=RULES.get(req.get('kind'))
 if not rule:raise ValueError(tr('Unbekannte Reaktionsvorlage.','Unknown reaction template.'))
 items=req.get('items',[])
 if len(items)!=len(rule['roles']) or any(not isinstance(i,dict) or not i.get('graph') for i in items):raise ValueError(tr('Alle benötigten Ausgangsstoffe auswählen: ','Choose all required starting materials: ')+', '.join(rule['roles'])+'.')
 molecules=[];original={};number=1
 for i,item in enumerate(items):
  g=item['graph'];check=core.validate_graph(g)
  if not check.get('valid') or check.get('empty'):raise ValueError(i18n.localize(rule['roles'][i])+tr(': Die Struktur ist unvollständig oder formal ungültig. Valenzen und implizite H prüfen.',': the structure is incomplete or formally invalid. Check valences and implicit H.'))
  m=core.from_graph(g)
  if m.GetNumHeavyAtoms()>80 or m.GetNumAtoms()>180:raise ValueError(tr('Die Vorlage unterstützt höchstens 80 schwere Atome pro Ausgangsstoff.','The template supports at most 80 heavy atoms per starting material.'))
  if any(a.GetNumRadicalElectrons() for a in m.GetAtoms()):raise ValueError(tr('Diese Vorlage unterstützt keine offenen Schalen.','This template does not support open shells.'))
  for index,a in enumerate(m.GetAtoms()):
   a.SetAtomMapNum(number);original[number]=dict(side=i,atom=g['atoms'][index]);number+=1
  molecules.append(Chem.AddHs(m,addCoords=True))
 for m in molecules:
  for a in m.GetAtoms():
   if not a.GetAtomMapNum():a.SetAtomMapNum(number);number+=1
 return rule,items,molecules,original

def matches(rule,molecules):
 lists=[];offset=0;combined=None
 for pattern,m in zip(rule['patterns'],molecules):
  q=Chem.MolFromSmarts(pattern)
  if q is None:raise ValueError(tr('Ungültiges internes Vorlagenmuster.','Invalid internal template pattern.'))
  rows=[]
  for match in m.GetSubstructMatches(q,uniquify=False,maxMatches=256):
   rows.append({a.GetAtomMapNum():offset+match[a.GetIdx()] for a in q.GetAtoms() if a.GetAtomMapNum()})
  lists.append(rows);offset+=m.GetNumAtoms();combined=Chem.CombineMols(combined,m) if combined is not None else Chem.Mol(m)
 if any(not rows for rows in lists):return []
 Chem.GetSymmSSSR(combined)
 kekule=Chem.Mol(combined);Chem.Kekulize(kekule,clearAromaticFlags=True)
 # Atom-map labels must not make equivalent H or equivalent ring sites unique.
 rank_m=Chem.Mol(combined)
 for a in rank_m.GetAtoms():a.SetAtomMapNum(0)
 ranks=Chem.CanonicalRankAtoms(rank_m,breakTies=False,includeChirality=True,includeIsotopes=True)
 out=[];seen=set()
 for combination in itertools.product(*lists):
  site={k:v for row in combination for k,v in row.items()}
  if len(set(site.values()))!=len(site):continue
  if rule.get('requiresDouble'):
   a,b=rule['requiresDouble'];edge=kekule.GetBondBetweenAtoms(site[a],site[b])
   if not edge or edge.GetBondType()!=Chem.BondType.DOUBLE:continue
  if rule.get('sameElements'):
   a,b=rule['sameElements']
   if combined.GetAtomWithIdx(site[a]).GetAtomicNum()!=combined.GetAtomWithIdx(site[b]).GetAtomicNum():continue
  if rule.get('rejectDoubleStereo'):
   participating=set(site.values())
   if any(b.GetBondType()==Chem.BondType.DOUBLE and b.GetStereo()!=Chem.BondStereo.STEREONONE and {b.GetBeginAtomIdx(),b.GetEndAtomIdx()}<=participating for b in combined.GetBonds()):continue
  if rule.get('gate')=='sn1':
   if sum(a.GetAtomicNum()==6 for a in combined.GetAtomWithIdx(site[1]).GetNeighbors())<2:continue
   if combined.GetBondBetweenAtoms(site[1],site.get(3,site[2])).IsInRing():continue
  if rule.get('gate')=='sn2' and sum(a.GetAtomicNum()!=1 and a.GetIdx()!=site[2] for a in combined.GetAtomWithIdx(site[1]).GetNeighbors())>2:continue
  if rule.get('gate')=='diene' and any(combined.GetBondBetweenAtoms(site[a],site[b]).IsInRing() for a,b in [(1,2),(2,3),(3,4)]):continue
  if rule.get('gate')=='snar':
   nitro=Chem.MolFromSmarts('[c]-[N+](=O)[O-]');activated=False
   rings=[set(r) for r in combined.GetRingInfo().AtomRings() if len(r)==6 and site[1] in r and all(combined.GetAtomWithIdx(i).GetAtomicNum()==6 for i in r)]
   for hit in combined.GetSubstructMatches(nitro):
    if any(hit[0] in r for r in rings) and len(Chem.GetShortestPath(combined,site[1],hit[0]))-1 in (1,3):activated=True
   if not activated:continue
  key=tuple((k,ranks[v]) for k,v in sorted(site.items()))
  if key in seen:continue
  seen.add(key)
  ident=json.dumps(site,sort_keys=True,separators=(',',':'))
  labels=[f'{combined.GetAtomWithIdx(v).GetSymbol()} {combined.GetAtomWithIdx(v).GetAtomMapNum()}' for k,v in sorted(site.items()) if k in (1,2,3,4,10,11,20)]
  score=0
  if rule.get('rank')=='carbocation':score=sum(1+int(a.GetIsAromatic()) for a in combined.GetAtomWithIdx(site[2]).GetNeighbors() if a.GetAtomicNum()==6)
  if rule.get('rank')=='lessSubstituted':score=-sum(a.GetAtomicNum()==6 for a in combined.GetAtomWithIdx(site[1]).GetNeighbors())
  out.append(dict(id=ident,site=site,label=' · '.join(labels),score=score))
  if len(out)>=64:break
 return sorted(out,key=lambda q:-q['score'])

def options(core,req):
 rule,items,molecules,original=prepare(core,req);rows=matches(rule,molecules)
 return dict(kind=req['kind'],label=rule['label'],candidates=[{k:v for k,v in q.items() if k!='site'} for q in rows],local=True,mode=rule['mode'],note=rule.get('note','') or tr('Die gewählten Ausgangsstoffe müssen zu den angezeigten Rollen passen.','The chosen starting materials must fit the roles shown.'))

def summary(core,m):
 m=Chem.Mol(m)
 for a in m.GetAtoms():a.SetAtomMapNum(0)
 return core.name_identity(Chem.RemoveHs(m))

def anti_addition(rw,alkene,site,spec):
 """Tetrahedral configuration of an anti addition across a former C=C bond (audit F01: the bromination of
 cyclohexene lost trans). spec=(c1,c2,x,y): x adds to c1 and y to c2 from opposite faces. Known geometry of the
 alkene: a ring of up to 8 atoms (the ring bonds are cis) or E/Z given. False when it is not known.
 A hydrogen that is not drawn as an atom is index -1; RDKit counts it as the last neighbour."""
 from mechanisms import permutation_odd
 c1,c2,x,y=(site[n] for n in spec);bond=alkene.GetBondBetweenAtoms(c1,c2)
 if bond is None:return False
 def others(centre,partner):
  atom=alkene.GetAtomWithIdx(centre)
  return [n.GetIdx() for n in atom.GetNeighbors() if n.GetIdx()!=partner]+[-1]*atom.GetTotalNumHs()
 others1,others2=others(c1,c2),others(c2,c1)
 if len(others1)!=2 or len(others2)!=2:return False
 # A centre with two equal substituents (=CH2, =CMe2 …) is no stereocentre: nothing relative to assign.
 if len(set(others1))<2 or len(set(others2))<2:return True
 # Rings of the combined starting materials (CombineMols keeps no ring information).
 cis=None;rings=[set(r) for r in Chem.GetSymmSSSR(Chem.Mol(alkene)) if c1 in r and c2 in r and len(r)<=8]
 if rings:
  ring=min(rings,key=len)
  p=[n for n in others1 if n in ring];q=[n for n in others2 if n in ring]
  if len(p)==1 and len(q)==1:cis=(p[0],q[0])
 elif bond.GetStereo() in (Chem.BondStereo.STEREOCIS,Chem.BondStereo.STEREOZ,Chem.BondStereo.STEREOTRANS,Chem.BondStereo.STEREOE) and len(bond.GetStereoAtoms())==2:
  s,t=bond.GetStereoAtoms()
  if s in others2:s,t=t,s
  if s in others1 and t in others2:
   same=bond.GetStereo() in (Chem.BondStereo.STEREOCIS,Chem.BondStereo.STEREOZ)
   cis=(s,t if same else next(n for n in others2 if n!=t))
 if not cis:return False
 a1,a2=cis;b1=next(n for n in others1 if n!=a1);b2=next(n for n in others2 if n!=a2)
 # Seen from x (above the former plane), c2→a1→b1 runs counter-clockwise; seen from y (below), c1→a2→b2 does too.
 for centre,wanted,hydrogens in ((c1,[x,c2,a1,b1],others1.count(-1)),(c2,[y,c1,a2,b2],others2.count(-1))):
  atom=rw.GetAtomWithIdx(centre);actual=[b.GetOtherAtomIdx(centre) for b in atom.GetBonds()]+[-1]*hydrogens
  if sorted(actual)!=sorted(wanted):return False
  atom.SetChiralTag(Chem.ChiralType.CHI_TETRAHEDRAL_CW if permutation_odd(actual,wanted) else Chem.ChiralType.CHI_TETRAHEDRAL_CCW)
 return True

def preview(core,req):
 from mechanisms import visible,inventory,permutation_odd
 rule,items,molecules,original=prepare(core,req);choices=matches(rule,molecules)
 choice=next((q for q in choices if q['id']==req.get('candidate')),None)
 if choice is None:raise ValueError(tr('Die Reaktionsstelle passt nicht mehr zu den gewählten Strukturen. Neu berechnen oder eine gültige Stelle wählen.','The reaction site no longer fits the chosen structures. Recalculate or choose a valid site.'))
 site=choice['site'];combined=Chem.Mol(molecules[0])
 for m in molecules[1:]:combined=Chem.CombineMols(combined,m)
 Chem.Kekulize(combined,clearAromaticFlags=True)
 used=set()
 for step in rule['steps']:
  for op in step['edits']:used.update(site[n] for n in (op[1:3] if op[0]=='bond' else op[1:2]))
  for flow in step['flows']:
   for ref in flow:used.update(site[n] for n in ref[1:])
 from electron_steps import visible_part,from_drawings
 participating={combined.GetAtomWithIdx(i).GetAtomMapNum() for i in used}
 def visible(core,molecule,original,prefix):return visible_part(core,molecule,original,prefix,participating)
 # Use the same visible participating H on every frame. No atoms are created.
 offsets=[];offset=0
 for m in molecules:
  offsets.append(offset)
  for a in m.GetAtoms():a.SetAtomMapNum(combined.GetAtomWithIdx(offset+a.GetIdx()).GetAtomMapNum())
  offset+=m.GetNumAtoms()
 def reference(ref,before):
  atoms=[before.GetAtomWithIdx(site[n]) for n in ref[1:]]
  if ref[0]=='bond':return dict(bond='b_'+'_'.join(sorted('a'+str(a.GetAtomMapNum()) for a in atoms)))
  return dict(atom='a'+str(atoms[0].GetAtomMapNum()),**({'electron':True} if ref[0]=='electron' else {}))
 def drawings(m,prefix):
  parts=Chem.GetMolFrags(m,asMols=True,sanitizeFrags=True)
  result=[visible(core,p,original,prefix+str(i)) for i,p in enumerate(parts)]
  return sorted(result,key=lambda p:-sum(a['element']!='H' for a in p['graph']['atoms']))
 anti_note='';frames=[];current=combined;initial_inventory=inventory(combined);initial_charge=Chem.GetFormalCharge(combined)
 for index,step in enumerate(rule['steps']):
  before=Chem.Mol(current);rw=Chem.RWMol(current);flows=[dict(start=reference(a,before),end=reference(b,before)) for a,b in step['flows']]
  stereo={a.GetIdx():([n.GetIdx() for n in a.GetNeighbors()],a.GetChiralTag()) for a in before.GetAtoms() if a.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED}
  for op in step['edits']:
   if op[0]=='bond':
    a,b=site[op[1]],site[op[2]];edge=rw.GetBondBetweenAtoms(a,b);order=op[3]
    if not order:
     if not edge:raise ValueError(tr('Die Vorlage versucht eine nicht vorhandene Bindung zu lösen.','The template tries to break a bond that does not exist.'))
     rw.RemoveBond(a,b)
    else:
     typ={1:Chem.BondType.SINGLE,2:Chem.BondType.DOUBLE,3:Chem.BondType.TRIPLE}[order]
     if edge:edge.SetIsAromatic(False);edge.SetBondType(typ);edge.SetStereo(Chem.BondStereo.STEREONONE);edge.SetBondDir(Chem.BondDir.NONE)
     else:rw.AddBond(a,b,typ)
     if order>1:
      for n in (a,b):rw.GetAtomWithIdx(n).SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
   elif op[0]=='charge':
    atom=rw.GetAtomWithIdx(site[op[1]]);atom.SetFormalCharge(atom.GetFormalCharge()+op[2])
  for atom in rw.GetAtoms():
   if atom.GetChiralTag()==Chem.ChiralType.CHI_UNSPECIFIED:continue
   old,tag=stereo.get(atom.GetIdx(),([],None));new=[n.GetIdx() for n in atom.GetNeighbors()]
   if len(new)!=4:atom.SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED);continue
   if set(old)!=set(new):
    removed=list(set(old)-set(new));added=list(set(new)-set(old))
    if len(removed)==len(added)==1 and atom.GetIdx()==site.get(rule.get('invert')):
     order=[removed[0] if n==added[0] else n for n in new]
     if not permutation_odd(order,old):atom.InvertChirality()
    else:atom.SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
  if rule.get('anti') and index==len(rule['steps'])-1 and not anti_addition(rw,combined,site,rule['anti']):
   anti_note=tr('Die Geometrie des Alkens ist nicht festgelegt; die relative Konfiguration bleibt offen.','The geometry of the alkene is not given; the relative configuration stays open.')
  current=rw.GetMol()
  # The old wedge is a drawing instruction for the old neighbour set. Keeping
  # it after inversion makes WedgeMolBonds retain a physically wrong picture.
  for bond in current.GetBonds():bond.SetBondDir(Chem.BondDir.NONE)
  current.UpdatePropertyCache(strict=True);Chem.SanitizeMol(current);Chem.SetDoubleBondNeighborDirections(current);Chem.AssignStereochemistry(current,cleanIt=True,force=True)
  if inventory(current)!=initial_inventory or Chem.GetFormalCharge(current)!=initial_charge:raise ValueError(tr('Die Zwischenstufe verletzt die Atom-, Isotopen- oder Ladungsbilanz.','The intermediate violates the atom, isotope or charge balance.'))
  if any(a.GetNumRadicalElectrons() for a in current.GetAtoms()):raise ValueError(tr('Die Zwischenstufe würde eine nicht unterstützte offene Schale erzeugen.','The intermediate would create an unsupported open shell.'))
  if index==0:
   sources=[visible(core,m,original,'step0input'+str(i)) for i,m in enumerate(molecules)]
   for i,m in enumerate(sources):m['name']=items[i].get('name') or rule['roles'][i]
  else:sources=drawings(before,'step'+str(index)+'input')
  products=drawings(current,'step'+str(index)+'product')
  for role,rows in [('reactant',sources),('product',products)]:
   for m in rows:m.update(role=role,roleMode='manual');m.setdefault('name',m['formula'])
  for f in flows:
   for ref in f.values():
    owners=[m['id'] for m in sources if any(a['id']==ref.get('atom') for a in m['graph']['atoms']) or any(b['id']==ref.get('bond') for b in m['graph']['bonds'])]
    if len(owners)!=1:raise ValueError(tr('Elektronenfluss besitzt keinen eindeutigen Ursprung in der Zwischenstufe.','The electron flow has no clear origin in the intermediate.'))
    ref['objectId']=owners[0]
  if not core.check_reaction(sources+products)['balanced']:raise ValueError(tr('Die unabhängige Bilanzprüfung hat die Zwischenstufe zurückgewiesen.','The independent balance check rejected the intermediate.'))
  certificate=from_drawings(before,current,flows) if rule['mode']=='mechanism' else None
  frames.append(dict(label=step['label'],sources=sources,products=products,flows=flows,index=index,valid=True,balanced=True,electronValidation=certificate))
 notes=[rule.get('note',''),anti_note,NOTICE]
 return dict(kind=req['kind'],label=rule['label'],candidate={k:v for k,v in choice.items() if k!='site'},mode=rule['mode'],steps=frames,sources=frames[0]['sources'],products=frames[-1]['products'],flows=frames[0]['flows'],reactiveMaps=sorted(combined.GetAtomWithIdx(i).GetAtomMapNum() for i in used if combined.GetAtomWithIdx(i).GetAtomMapNum()),geometry=None,conditions=rule.get('conditions',''),valid=True,balanced=True,local=True,proposal=True,notes=[n for n in notes if n],catalogVersion=VERSION,electronVerified=rule['mode']=='mechanism')
