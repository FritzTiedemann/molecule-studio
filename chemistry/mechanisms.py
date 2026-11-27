"""Bounded local teaching transformations, not a prediction of reaction rates or feasibility.
Every electron-pair move and product is derived from the same explicit bond edit.
"""
import collections,copy,json,math
from i18n import tr
from rdkit import Chem
from rdkit.Chem import AllChem,rdMolTransforms

KINDS={'sn2':'SN2-Substitution','proton':'Protonenübertragung','addition':'Nukleophile Carbonyladdition','e2':'E2-Eliminierung'}

def prepare(core,req):
 kind=req.get('kind','sn2')
 if kind not in KINDS:raise ValueError(tr('Unbekannter Reaktionstyp.','Unknown reaction type.'))
 items=req.get('items',[])
 if len(items)!=2:raise ValueError(tr('Zwei Ausgangsstoffe wählen: Substrat/Säure und Nukleophil/Base.','Choose two starting materials: substrate/acid and nucleophile/base.'))
 molecules=[];number=1;original={}
 for side,item in enumerate(items):
  g=item.get('graph');check=core.validate_graph(g)
  if not check.get('valid') or check.get('empty'):raise ValueError(tr('Beide Ausgangsstrukturen müssen vollständig und formal gültig sein.','Both starting structures must be complete and formally valid.'))
  m=core.from_graph(g)
  if m.GetNumHeavyAtoms()>60 or any(a.GetNumRadicalElectrons() for a in m.GetAtoms()):raise ValueError(tr('Diese Vorlagen unterstützen geschlossene Schalen bis 60 schwere Atome je Ausgangsstoff.','These templates support closed shells up to 60 heavy atoms per starting material.'))
  if any(a.GetAtomicNum() not in (1,3,5,6,7,8,9,11,12,14,15,16,17,19,20,35,53) for a in m.GetAtoms()):raise ValueError(tr('Für diese Elemente ist die Reaktionsvorlage nicht abgesichert.','The reaction template is not safeguarded for these elements.'))
  for i,a in enumerate(m.GetAtoms()):a.SetAtomMapNum(number);original[number]=dict(side=side,atom=g['atoms'][i]);number+=1
  m=Chem.AddHs(m,addCoords=True);molecules.append(m)
 for molecule in molecules:
  for atom in molecule.GetAtoms():
   if not atom.GetAtomMapNum():atom.SetAtomMapNum(number);number+=1
 return kind,items,molecules,original,number

def nucleophiles(m,neutral=False,halide=False):
 return [a.GetIdx() for a in m.GetAtoms() if a.GetAtomicNum() in ((6,7,8,16,9,17,35,53) if halide else (6,7,8,16)) and not a.GetIsAromatic() and a.GetChiralTag()==Chem.ChiralType.CHI_UNSPECIFIED and (a.GetFormalCharge()==-1 or neutral and a.GetFormalCharge()==0 and a.GetAtomicNum() in (7,8) and a.GetDegree() in (2,3))]

def sites(kind,molecules):
 s,n=molecules;out=[];next_number=max(a.GetAtomMapNum() for m in molecules for a in m.GetAtoms())+1
 def number(m,i):return m.GetAtomWithIdx(i).GetAtomMapNum() or next_number
 def add(indices,label):
  key=json.dumps(indices,separators=(',',':'));out.append(dict(id=key,indices=indices,label=label))
 if kind in ('sn2','e2'):
  for atom in s.GetAtoms():
   if atom.GetAtomicNum()!=6 or atom.GetHybridization()!=Chem.HybridizationType.SP3:continue
   c=atom.GetIdx()
   for group in atom.GetNeighbors():
    lg=group.GetIdx();edge=s.GetBondBetweenAtoms(c,lg)
    if group.GetAtomicNum() not in (17,35,53) or group.GetFormalCharge()!=0 or group.GetDegree()!=1 or edge.GetBondType()!=Chem.BondType.SINGLE:continue
    if kind=='sn2':
     if sum(a.GetAtomicNum()!=1 and a.GetIdx()!=lg for a in atom.GetNeighbors())>2:continue
     for nu in nucleophiles(n,halide=True):add([c,lg,nu],f'C {number(s,c)} – {group.GetSymbol()} {number(s,lg)} · {n.GetAtomWithIdx(nu).GetSymbol()} {number(n,nu)}')
    else:
     for beta in atom.GetNeighbors():
      bi=beta.GetIdx();bond=s.GetBondBetweenAtoms(c,bi)
      if beta.GetAtomicNum()!=6 or beta.GetHybridization()!=Chem.HybridizationType.SP3 or bond.IsInRing() or bond.GetBondType()!=Chem.BondType.SINGLE:continue
      hydrogens=[a for a in beta.GetNeighbors() if a.GetAtomicNum()==1]
      if len(hydrogens)==3 and len({a.GetIsotope() for a in hydrogens})==1:hydrogens=hydrogens[:1]
      for h_index,h in enumerate(hydrogens):
       for nu in nucleophiles(n):add([c,lg,nu,bi,h.GetIdx()],f'C {number(s,c)} / β-C {number(s,bi)} · H {number(s,h.GetIdx())} (Platz {h_index+1}) · Base {n.GetAtomWithIdx(nu).GetSymbol()} {number(n,nu)}')
 elif kind=='proton':
  for donor in s.GetAtoms():
   if donor.GetAtomicNum() not in (7,8,16,17,35,53) or donor.GetFormalCharge()<0:continue
   seen=set()
   for h in donor.GetNeighbors():
    if h.GetAtomicNum()!=1 or h.GetIsotope() in seen:continue
    seen.add(h.GetIsotope())
    for nu in nucleophiles(n,neutral=True):add([donor.GetIdx(),h.GetIdx(),nu],f'{donor.GetSymbol()} {number(s,donor.GetIdx())} – '+('D' if h.GetIsotope()==2 else 'T' if h.GetIsotope()==3 else 'H')+f' {number(s,h.GetIdx())} → {n.GetAtomWithIdx(nu).GetSymbol()} {number(n,nu)}')
 elif kind=='addition':
  for bond in s.GetBonds():
   if bond.GetBondType()!=Chem.BondType.DOUBLE:continue
   ends=[bond.GetBeginAtom(),bond.GetEndAtom()]
   if sorted(a.GetAtomicNum() for a in ends)!=[6,8]:continue
   carbon=next(a for a in ends if a.GetAtomicNum()==6);oxygen=next(a for a in ends if a.GetAtomicNum()==8)
   if carbon.GetFormalCharge() or oxygen.GetFormalCharge() or any(a.GetAtomicNum() not in (1,6,8) or a.GetAtomicNum()==8 and a.GetIdx()!=oxygen.GetIdx() for a in carbon.GetNeighbors()):continue
   for nu in nucleophiles(n):add([carbon.GetIdx(),oxygen.GetIdx(),nu],f'C {number(s,carbon.GetIdx())} = O {number(s,oxygen.GetIdx())} · {n.GetAtomWithIdx(nu).GetSymbol()} {number(n,nu)}')
 return out[:64]

def options(core,req):
 kind,items,molecules,original,number=prepare(core,req);choices=sites(kind,molecules)
 return dict(kind=kind,label=KINDS[kind],candidates=choices,local=True,note=tr('Reaktionsstellen sind formale Vorschläge. Keine Vorhersage von Geschwindigkeit, pKa, Produktverteilung oder Konkurrenzreaktionen. SN2: C–Cl/Br/I an Methyl-, primären oder sekundären Zentren; Addition: Aldehyde/Ketone; E2: frei drehbare acyclische C–C-Achse. Nukleophile/Basen sind hier einfach negativ geladene C/N/O/S-Zentren; SN2 zusätzlich Halogenidionen, Protonenübertragung zusätzlich zu neutralem N/O. Die Anzeige ist auf 64 Reaktionsstellen begrenzt.','Reaction sites are formal suggestions. No prediction of rate, pKa, product distribution or competing reactions. SN2: C–Cl/Br/I at methyl, primary or secondary centres; addition: aldehydes/ketones; E2: freely rotatable acyclic C–C axis. Nucleophiles/bases here are singly negatively charged C/N/O/S centres; SN2 also halide ions, proton transfer also to neutral N/O. The display is limited to 64 reaction sites.'))

def permutation_odd(order,reference):
 p=[reference.index(i) for i in order];return sum(p[i]>p[j] for i in range(len(p)) for j in range(i+1,len(p)))%2

def inventory(m):return collections.Counter((a.GetAtomicNum(),a.GetIsotope()) for a in m.GetAtoms())

def visible(core,m,original,prefix):
 params=Chem.RemoveHsParameters();params.removeMapped=False;params.removeIsotopes=False
 view=Chem.RemoveHs(m,params,sanitize=True);nums=[a.GetAtomMapNum() for a in view.GetAtoms()];clean=Chem.Mol(view)
 for a in clean.GetAtoms():a.SetAtomMapNum(0)
 g=core.to_graph(clean);remap={a['id']:'a'+str(nums[i]) for i,a in enumerate(g['atoms'])}
 for i,a in enumerate(g['atoms']):
  a['id']=remap[a['id']];a['atomMap']=nums[i]
  old=original.get(nums[i],{}).get('atom',{})
  for key in ('highlightColor','explicitLabel'):
   if key in old:a[key]=old[key]
 for b in g['bonds']:
  b['a']=remap[b['a']];b['b']=remap[b['b']];b['stereoAtoms']=[remap[a] for a in b.get('stereoAtoms',[])];b['id']='b_'+'_'.join(sorted((b['a'],b['b'])))
 check=core.validate_graph(g)
 if not check.get('valid'):raise ValueError(tr('Der Produktvorschlag besteht die unabhängige Valenzprüfung nicht.','The product suggestion fails the independent valence check.'))
 # Unknown double-bond stereo may keep an otherwise removable explicit H
 # (notably protonated C=OH+). Compare both drawings with all H explicit so
 # this representation detail cannot masquerade as a chemical mismatch.
 if Chem.MolToSmiles(Chem.AddHs(core.from_graph(g)),isomericSmiles=True)!=Chem.MolToSmiles(Chem.AddHs(clean),isomericSmiles=True):raise ValueError(tr('Die Stereochemie des Vorschlags besteht die unabhängige Zeichnungsprüfung nicht.','The stereochemistry of the suggestion fails the independent drawing check.'))
 return dict(id=prefix,kind='molecule',graph=g,smiles=core.name_identity(clean),formula=check['formula'],stereoUnspecified=any(q.get('code') in ('stereoUndefined','doubleStereoUndefined') for q in check.get('issues',[])))

def preview(core,req):
 kind,items,molecules,original,number=prepare(core,req);choices=sites(kind,molecules)
 selected=next((q for q in choices if q['id']==req.get('candidate')),None)
 if selected is None:raise ValueError(tr('Eine gültige Reaktionsstelle wählen; gegebenenfalls erneut automatisch zuordnen.','Choose a valid reaction site; if necessary, assign automatically again.'))
 s,n=map(Chem.Mol,molecules);c,partner,nu=selected['indices'][:3];offset=s.GetNumAtoms();nu+=offset;notes=[];geometry=None
 if kind=='e2':
  beta,h=selected['indices'][3:];axis=s.GetBondBetweenAtoms(c,beta)
  if axis.IsInRing():raise ValueError(tr('E2 an Ringbindungen benötigt eine eigens geprüfte Ringkonformation.','E2 at ring bonds needs a separately checked ring conformation.'))
  # An anti-periplanar reactant geometry determines the nascent alkene only
  # when neither of the participating centers is left unspecified by the user.
  unknown={q.centeredOn for q in Chem.FindPotentialStereo(s) if str(q.type).startswith('Atom_') and str(q.specified) in ('Unknown','Unspecified')}
  s.RemoveAllConformers();params=AllChem.ETKDGv3();params.randomSeed=20261026
  if AllChem.EmbedMolecule(s,params)!=0:raise ValueError(tr('Für die E2-Ausrichtung wurde kein zuverlässiger 3D-Konformer gefunden.','No reliable 3D conformer was found for the E2 alignment.'))
  rdMolTransforms.SetDihedralDeg(s.GetConformer(),h,beta,c,partner,180)
  trial=Chem.Mol(s);Chem.AssignStereochemistryFrom3D(trial,replaceExistingTags=True)
  for a in molecules[0].GetAtoms():
   if a.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED and trial.GetAtomWithIdx(a.GetIdx()).GetChiralTag()!=a.GetChiralTag():raise ValueError(tr('Die anti-periplanare Anordnung besteht die unabhängige Stereoprüfung nicht.','The anti-periplanar arrangement fails the independent stereo check.'))
  geometry=dict(method='ETKDG · anti-periplanar',dihedral=round(rdMolTransforms.GetDihedralDeg(s.GetConformer(),h,beta,c,partner),5),stereoDeterminate=not bool({c,beta}&unknown))
  notes.append(tr('E2: H–C–C–Abgangsgruppe lokal auf 180° ausgerichtet. Bei unbestimmten beteiligten Stereozentren bleibt das Produkt-E/Z ausdrücklich offen. Andere H-Stellen können andere Produkte liefern.','E2: H–C–C–leaving group aligned locally to 180°. With undefined stereocentres involved, the product E/Z stays explicitly open. Other H sites can give other products.'))
 if kind in ('e2','proton'):
  h=selected['indices'][4] if kind=='e2' else partner
  if not s.GetAtomWithIdx(h).GetAtomMapNum():s.GetAtomWithIdx(h).SetAtomMapNum(number);number+=1
 combined=Chem.CombineMols(s,n);rw=Chem.RWMol(combined);before=Chem.Mol(combined);flows=[]
 def atomref(index):return dict(atom='a'+str(before.GetAtomWithIdx(index).GetAtomMapNum()))
 def bondref(a,b):return dict(bond='b_'+'_'.join(sorted((atomref(a)['atom'],atomref(b)['atom']))))
 def flow(start,end):flows.append(dict(start=start,end=end))
 def charge(index,delta):a=rw.GetAtomWithIdx(index);a.SetFormalCharge(a.GetFormalCharge()+delta)
 if kind=='sn2':
  old_order=[a.GetIdx() for a in rw.GetAtomWithIdx(c).GetNeighbors()];old_tag=rw.GetAtomWithIdx(c).GetChiralTag()
  rw.RemoveBond(c,partner);rw.AddBond(c,nu,Chem.BondType.SINGLE);charge(nu,1);charge(partner,-1)
  if old_tag!=Chem.ChiralType.CHI_UNSPECIFIED:
   new_order=[partner if a.GetIdx()==nu else a.GetIdx() for a in rw.GetAtomWithIdx(c).GetNeighbors()]
   if not permutation_odd(new_order,old_order):rw.GetAtomWithIdx(c).InvertChirality()
  flow({**atomref(nu),'electron':True},atomref(c));flow(bondref(c,partner),atomref(partner));notes.append(tr('SN2: Rückseitenangriff mit geometrischer Inversion eines festgelegten tetraedrischen Zentrums. R/S-Buchstaben können sich zusätzlich durch neue CIP-Prioritäten ändern. Keine SN1-/E2-Konkurrenzvorhersage.','SN2: backside attack with geometric inversion of a defined tetrahedral centre. R/S letters can also change through new CIP priorities. No prediction of SN1/E2 competition.'))
 elif kind=='addition':
  rw.GetBondBetweenAtoms(c,partner).SetBondType(Chem.BondType.SINGLE);rw.AddBond(c,nu,Chem.BondType.SINGLE);charge(partner,-1);charge(nu,1);rw.GetAtomWithIdx(c).SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
  flow({**atomref(nu),'electron':True},atomref(c));flow(bondref(c,partner),atomref(partner));notes.append(tr('Addition: gezeigt wird der einzelne Additionsschritt zum Alkoxid, ohne automatische Protonierung. Ein neu entstehendes Stereozentrum bleibt unbestimmt; die Zeichnungsseite allein legt keine absolute Konfiguration fest.','Addition: shown is the single addition step to the alkoxide, without automatic protonation. A newly formed stereocentre stays undefined; the side of the drawing alone does not define an absolute configuration.'))
 elif kind=='proton':
  rw.RemoveBond(c,partner);rw.AddBond(nu,partner,Chem.BondType.SINGLE);charge(c,-1);charge(nu,1)
  flow({**atomref(nu),'electron':True},atomref(partner));flow(bondref(c,partner),atomref(c));notes.append(tr('Protonenübertragung: die ausgewählte H-/D-/T-Stelle wird übertragen. Gleichgewichtslage und pKa werden nicht berechnet.','Proton transfer: the selected H/D/T site is transferred. Equilibrium position and pKa are not calculated.'))
 else:
  beta,h=selected['indices'][3:];rw.RemoveBond(beta,h);rw.RemoveBond(c,partner);rw.GetBondBetweenAtoms(c,beta).SetBondType(Chem.BondType.DOUBLE);rw.AddBond(nu,h,Chem.BondType.SINGLE);charge(nu,1);charge(partner,-1)
  for i in (c,beta):rw.GetAtomWithIdx(i).SetChiralTag(Chem.ChiralType.CHI_UNSPECIFIED)
  flow({**atomref(nu),'electron':True},atomref(h));flow(bondref(beta,h),bondref(c,beta));flow(bondref(c,partner),atomref(partner))
 product=rw.GetMol()
 for b in product.GetBonds():b.SetBondDir(Chem.BondDir.NONE)
 Chem.SanitizeMol(product)
 if kind=='e2':
  target=product.GetBondBetweenAtoms(c,beta)
  if geometry['stereoDeterminate']:
   trial=Chem.Mol(product);Chem.AssignStereochemistryFrom3D(trial,replaceExistingTags=True);edge=trial.GetBondBetweenAtoms(c,beta)
   if edge.GetStereo() in (Chem.BondStereo.STEREOE,Chem.BondStereo.STEREOZ):target.SetStereoAtoms(*edge.GetStereoAtoms());target.SetStereo(edge.GetStereo())
  else:target.SetStereo(Chem.BondStereo.STEREOANY)
 Chem.SetDoubleBondNeighborDirections(product)
 Chem.AssignStereochemistry(product,cleanIt=True,force=True)
 if inventory(product)!=inventory(before) or Chem.GetFormalCharge(product)!=Chem.GetFormalCharge(before):raise ValueError(tr('Atom-, Isotopen- oder Ladungsbilanz des Vorschlags stimmt nicht.','The atom, isotope or charge balance of the suggestion does not match.'))
 if any(a.GetNumRadicalElectrons() for a in product.GetAtoms()):raise ValueError(tr('Der Vorschlag würde eine nicht unterstützte offene Schale erzeugen.','The suggestion would create an unsupported open shell.'))
 from electron_steps import visible_part,from_drawings
 electron_check=from_drawings(before,product,flows)
 participating={int(f[end]['atom'][1:]) for f in flows for end in ('start','end') if f[end].get('atom')}
 sources=[visible_part(core,m,original,'input'+str(i),participating) for i,m in enumerate((s,n))]
 for i,m in enumerate(sources):m.update(role='reactant',roleMode='manual',name=items[i].get('name') or items[i].get('label') or tr('Ausgangsstoff ','Starting material ')+str(i+1))
 parts=list(Chem.GetMolFrags(product,asMols=True,sanitizeFrags=True));ions=[m for m in parts if Chem.GetFormalCharge(m)];neutral=[m for m in parts if not Chem.GetFormalCharge(m)]
 if len(ions)>1 and sum(Chem.GetFormalCharge(m) for m in ions)==0:
  salt=ions[0]
  for m in ions[1:]:salt=Chem.CombineMols(salt,m)
  parts=neutral+[salt]
 results=[visible_part(core,m,original,'product'+str(i),participating) for i,m in enumerate(parts)]
 for i,m in enumerate(results):m.update(role='product',roleMode='manual',name=tr('Produkt ','Product ')+str(i+1))
 for f in flows:
  for ref in (f['start'],f['end']):
   matches=[m['id'] for m in sources if any(a['id']==ref.get('atom') for a in m['graph']['atoms']) or any(b['id']==ref.get('bond') for b in m['graph']['bonds'])]
   if len(matches)!=1:raise ValueError(tr('Elektronenpfeil kann keiner eindeutigen Ausgangsstelle zugeordnet werden.','An electron arrow cannot be assigned to a clear starting point.'))
   ref['objectId']=matches[0]
 checks=core.check_reaction(sources+results)
 if not checks['balanced']:raise ValueError(tr('Der Vorschlag besteht die unabhängige Reaktionsbilanz nicht.','The suggestion fails the independent reaction balance.'))
 return dict(kind=kind,label=KINDS[kind],candidate=selected,sources=sources,products=results,flows=flows,geometry=geometry,electronValidation=electron_check,electronVerified=True,valid=True,balanced=True,local=True,proposal=True,notes=notes+[tr('Formales Lehrmodell unter den gewählten Annahmen. Produkte und Elektronenfluss bitte fachlich prüfen; keine Vorhersage von Reaktionsgeschwindigkeit, Ausbeute oder bevorzugtem Konkurrenzweg.','Formal teaching model under the chosen assumptions. Please check products and electron flow chemically; no prediction of reaction rate, yield or preferred competing route.')])
