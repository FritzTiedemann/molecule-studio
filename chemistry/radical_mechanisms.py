"""Product-conditioned radical halogenation with explicit one-electron moves."""
import collections
from i18n import tr
from rdkit import Chem
from mechanism_frames import frame,preview

def identity(m):
 m=Chem.Mol(m)
 for a in m.GetAtoms():a.SetAtomMapNum(0)
 return Chem.MolToSmiles(Chem.RemoveHs(m),isomericSmiles=True)

def _diatomic_candidates(core,left,right):
 target=collections.Counter(identity(core.from_graph(r['graph'])) for r in right);out=[]
 for halogen in left:
  x=core.from_graph(halogen['graph'])
  if x.GetNumAtoms()!=2 or x.GetNumBonds()!=1:continue
  if any(a.GetAtomicNum() not in (17,35) or a.GetFormalCharge() for a in x.GetAtoms()) or x.GetAtomWithIdx(0).GetAtomicNum()!=x.GetAtomWithIdx(1).GetAtomicNum():continue
  for substrate in left:
   if substrate is halogen:continue
   rh=Chem.AddHs(core.from_graph(substrate['graph']))
   if any(a.GetNumRadicalElectrons() for a in rh.GetAtoms()):continue
   # This scoped chain rule deliberately excludes allylic resonance and fixed stereocenters.
   seen=set()
   for c in rh.GetAtoms():
    if c.GetAtomicNum()!=6 or c.GetHybridization()!=Chem.HybridizationType.SP3 or c.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED:continue
    hs=[a for a in c.GetNeighbors() if a.GetAtomicNum()==1 and not a.GetIsotope()]
    if not hs:continue
    original=Chem.Mol(rh);hal=Chem.Mol(x);next_map=1
    for molecule in (original,hal):
     for a in molecule.GetAtoms():a.SetAtomMapNum(next_map);next_map+=1
    ci=c.GetIdx();hi=hs[0].GetIdx();cm=original.GetAtomWithIdx(ci).GetAtomMapNum();hm=original.GetAtomWithIdx(hi).GetAtomMapNum();xm=hal.GetAtomWithIdx(0).GetAtomMapNum();ym=hal.GetAtomWithIdx(1).GetAtomMapNum()
    # Overall graph is checked against the user's actual target, including coproducts.
    full=Chem.CombineMols(original,hal);rw=Chem.RWMol(full);n=original.GetNumAtoms();rw.RemoveBond(ci,hi);rw.RemoveBond(n,n+1);rw.AddBond(ci,n,Chem.BondType.SINGLE);rw.AddBond(hi,n+1,Chem.BondType.SINGLE);final=rw.GetMol();Chem.SanitizeMol(final)
    pred=collections.Counter(identity(p) for p in Chem.GetMolFrags(final,asMols=True))
    if target-pred or not target:continue
    signature=tuple(sorted(pred.items()))
    if signature in seen:continue
    seen.add(signature)
    # Initiation is shown as its own elementary equation; radicals are chain carriers.
    rw=Chem.RWMol(hal);rw.RemoveBond(0,1)
    for a in rw.GetAtoms():a.SetNumRadicalElectrons(1);a.SetNoImplicit(True)
    radicals=rw.GetMol();Chem.SanitizeMol(radicals)
    f1=frame(core,Chem.Mol(hal),Chem.Mol(radicals),[(('bond',xm,ym),('atom',xm),1),(('bond',xm,ym),('atom',ym),1)],tr('Initiierung · homolytische X–X-Spaltung','Initiation · homolytic X–X cleavage'),0)
    carrier=Chem.Mol(Chem.GetMolFrags(radicals,asMols=True)[0]);before=Chem.CombineMols(original,carrier);rw=Chem.RWMol(before);rw.RemoveBond(ci,hi);rw.AddBond(hi,n,Chem.BondType.SINGLE);rw.GetAtomWithIdx(ci).SetNumRadicalElectrons(1);rw.GetAtomWithIdx(n).SetNumRadicalElectrons(0);after=rw.GetMol();Chem.SanitizeMol(after)
    f2=frame(core,Chem.Mol(before),Chem.Mol(after),[(('atom',xm),('atom',hm),1),(('bond',cm,hm),('atom',hm),1),(('bond',cm,hm),('atom',cm),1)],tr('Kettenfortpflanzung 1 · H-Abstraktion','Chain propagation 1 · H abstraction'),1)
    carbon=next(m for m in Chem.GetMolFrags(after,asMols=True) if any(a.GetAtomMapNum()==cm for a in m.GetAtoms()));before3=Chem.CombineMols(carbon,hal);rw=Chem.RWMol(before3);maps={a.GetAtomMapNum():a.GetIdx() for a in rw.GetAtoms()};rw.RemoveBond(maps[xm],maps[ym]);rw.AddBond(maps[cm],maps[xm],Chem.BondType.SINGLE);rw.GetAtomWithIdx(maps[cm]).SetNumRadicalElectrons(0);rw.GetAtomWithIdx(maps[ym]).SetNumRadicalElectrons(1);after3=rw.GetMol();Chem.SanitizeMol(after3)
    f3=frame(core,Chem.Mol(before3),Chem.Mol(after3),[(('atom',cm),('atom',xm),1),(('bond',xm,ym),('atom',xm),1),(('bond',xm,ym),('atom',ym),1)],tr('Kettenfortpflanzung 2 · Halogenübertragung','Chain propagation 2 · halogen transfer'),2)
    f4=frame(core,Chem.Mol(radicals),Chem.Mol(hal),[(('atom',xm),('atom',ym),1),(('atom',ym),('atom',xm),1)],tr('Möglicher Kettenabbruch · Rekombination','Possible chain termination · recombination'),3)
    frames=[f1,f2,f3,f4];label=tr('Radikalische ','Radical ')+(tr('Chlorierung','chlorination') if x.GetAtomWithIdx(0).GetAtomicNum()==17 else tr('Bromierung','bromination'))
    data=preview(frames,label,'radical-halogenation',[tr('Formaler Kettenmechanismus unter Licht/Wärme. Initiierung und möglicher Abbruch sind eigene Teilgleichungen; die beiden Fortpflanzungsschritte bilden den wiederholten Zyklus.','Formal chain mechanism under light/heat. Initiation and possible termination are separate partial equations; the two propagation steps form the repeated cycle.'),tr('Einspitzige Pfeile bewegen je ein Elektron. Der Halogenradikal-Kettenträger wird regeneriert. Keine Vorhersage der Regioselektivität, Mehrfachhalogenierung oder Produktverteilung.','Single-headed arrows each move one electron. The halogen radical chain carrier is regenerated. No prediction of regioselectivity, multiple halogenation or product distribution.')],tr('hν / Wärme · radikalische Bedingungen','hν / heat · radical conditions'))
    missing=pred-target;missing_rows=[]
    for smi,count in missing.items():missing_rows.append(dict(count=count,**core.information(Chem.MolFromSmiles(smi))))
    out.append(dict(id='radical-'+str(len(out)),label=label,mode='mechanism',exact=not missing and len(left)==2,missingReactants=[],missingProducts=missing_rows,unusedInputs=[r.get('name',tr('Edukt','Starting material')) for r in left if r is not substrate and r is not halogen],inputIds=[substrate['id'],halogen['id']],preview=data,conditions=data['conditions'],score=100,source=tr('Geprüftes radikalisches Kettenmodell','Checked radical chain model')))
 return out[:6]


def source_kind(molecule):
 key=identity(molecule)
 if key in ('ClCl','BrBr'):return 'diatomic'
 if key=='O=S(=O)(Cl)Cl':return 'sulfuryl'
 return None


def _sulfuryl_candidates(core,left,right):
 """One literature-supported Cl/SO2Cl radical chain, not a unique pathway.

 RH + SO2Cl2 -> RCl + HCl + SO2. The propagation has THREE steps.
 Atom numbers belong to the separate elementary equations of the chain.
 """
 target=collections.Counter(identity(core.from_graph(r['graph'])) for r in right);out=[]
 for donor in left:
  reagent=core.from_graph(donor['graph'])
  if source_kind(reagent)!='sulfuryl':continue
  for substrate in left:
   if substrate is donor:continue
   rh=Chem.AddHs(core.from_graph(substrate['graph']))
   if any(a.GetNumRadicalElectrons() for a in rh.GetAtoms()):continue
   seen=set()
   for atom in rh.GetAtoms():
    if atom.GetAtomicNum()!=6 or atom.GetHybridization()!=Chem.HybridizationType.SP3 or atom.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED:continue
    hs=[a for a in atom.GetNeighbors() if a.GetAtomicNum()==1 and not a.GetIsotope()]
    if not hs:continue
    original,hal=Chem.Mol(rh),Chem.Mol(reagent);number=1
    for mol in (original,hal):
     for a in mol.GetAtoms():a.SetAtomMapNum(number);number+=1
    si=next(a.GetIdx() for a in hal.GetAtoms() if a.GetAtomicNum()==16)
    xi,yi=[a.GetIdx() for a in hal.GetAtomWithIdx(si).GetNeighbors() if a.GetAtomicNum()==17]
    ci,hi=atom.GetIdx(),hs[0].GetIdx();n=original.GetNumAtoms()
    cm,hm=[original.GetAtomWithIdx(i).GetAtomMapNum() for i in (ci,hi)]
    sm,xm,ym=[hal.GetAtomWithIdx(i).GetAtomMapNum() for i in (si,xi,yi)]
    full=Chem.CombineMols(original,hal);rw=Chem.RWMol(full)
    rw.RemoveBond(ci,hi);rw.RemoveBond(n+si,n+xi);rw.RemoveBond(n+si,n+yi)
    rw.AddBond(ci,n+xi,Chem.BondType.SINGLE);rw.AddBond(hi,n+yi,Chem.BondType.SINGLE)
    overall=rw.GetMol();Chem.SanitizeMol(overall)
    pred=collections.Counter(identity(p) for p in Chem.GetMolFrags(overall,asMols=True))
    if not target or target-pred:continue
    signature=tuple(sorted(pred.items()))
    if signature in seen:continue
    seen.add(signature)
    rw=Chem.RWMol(hal);rw.RemoveBond(si,xi)
    for i in (si,xi):rw.GetAtomWithIdx(i).SetNumRadicalElectrons(1);rw.GetAtomWithIdx(i).SetNoImplicit(True)
    split=rw.GetMol();Chem.SanitizeMol(split)
    f0=frame(core,Chem.Mol(hal),Chem.Mol(split),[(('bond',sm,xm),('atom',sm),1),(('bond',sm,xm),('atom',xm),1)],tr('Initiierung · S–Cl-Homolyse','Initiation · S–Cl homolysis'),0)
    chlorine=next(p for p in Chem.GetMolFrags(split,asMols=True) if p.GetNumAtoms()==1)
    before=Chem.CombineMols(original,chlorine);rw=Chem.RWMol(before)
    rw.RemoveBond(ci,hi);rw.AddBond(hi,n,Chem.BondType.SINGLE)
    rw.GetAtomWithIdx(ci).SetNumRadicalElectrons(1);rw.GetAtomWithIdx(n).SetNumRadicalElectrons(0)
    after=rw.GetMol();Chem.SanitizeMol(after)
    f1=frame(core,Chem.Mol(before),Chem.Mol(after),[(('atom',xm),('atom',hm),1),(('bond',cm,hm),('atom',hm),1),(('bond',cm,hm),('atom',cm),1)],tr('Fortpflanzung 1 · H-Abstraktion','Propagation 1 · H abstraction'),1)
    carbon=next(p for p in Chem.GetMolFrags(after,asMols=True) if any(a.GetAtomMapNum()==cm for a in p.GetAtoms()))
    before=Chem.CombineMols(carbon,hal);rw=Chem.RWMol(before);maps={a.GetAtomMapNum():a.GetIdx() for a in rw.GetAtoms()}
    rw.RemoveBond(maps[sm],maps[xm]);rw.AddBond(maps[cm],maps[xm],Chem.BondType.SINGLE)
    rw.GetAtomWithIdx(maps[cm]).SetNumRadicalElectrons(0);rw.GetAtomWithIdx(maps[sm]).SetNumRadicalElectrons(1)
    after=rw.GetMol();Chem.SanitizeMol(after)
    f2=frame(core,Chem.Mol(before),Chem.Mol(after),[(('atom',cm),('atom',xm),1),(('bond',sm,xm),('atom',xm),1),(('bond',sm,xm),('atom',sm),1)],tr('Fortpflanzung 2 · Chlorübertragung aus SO₂Cl₂','Propagation 2 · chlorine transfer from SO₂Cl₂'),2)
    sulfur_radical=next(p for p in Chem.GetMolFrags(after,asMols=True) if any(a.GetAtomMapNum()==sm for a in p.GetAtoms()))
    rw=Chem.RWMol(sulfur_radical);maps={a.GetAtomMapNum():a.GetIdx() for a in rw.GetAtoms()}
    rw.RemoveBond(maps[sm],maps[ym]);rw.GetAtomWithIdx(maps[sm]).SetNumRadicalElectrons(0);rw.GetAtomWithIdx(maps[ym]).SetNumRadicalElectrons(1)
    fragmented=rw.GetMol();Chem.SanitizeMol(fragmented)
    f3=frame(core,Chem.Mol(sulfur_radical),Chem.Mol(fragmented),[(('bond',sm,ym),('atom',sm),1),(('bond',sm,ym),('atom',ym),1)],tr('Fortpflanzung 3 · SO₂-Abspaltung, Cl· regenerieren','Propagation 3 · loss of SO₂, regenerate Cl·'),3)
    f4=frame(core,Chem.Mol(split),Chem.Mol(hal),[(('atom',sm),('atom',xm),1),(('atom',xm),('atom',sm),1)],tr('Möglicher Abbruch · Radikalrekombination','Possible termination · radical recombination'),4)
    data=preview([f0,f1,f2,f3,f4],tr('Radikalische Chlorierung mit Sulfurylchlorid','Radical chlorination with sulfuryl chloride'),'radical-sulfuryl',[
     tr('Ein plausibler radikalischer Chlor/SO₂Cl-Kettenweg unter Licht oder mit Radikalstarter. Aus den Endprodukten allein ist er nicht eindeutig festgelegt.','A plausible radical chlorine/SO₂Cl chain route under light or with a radical initiator. It is not uniquely determined by the end products alone.'),
     tr('SO₂ und HCl sind echte Nebenprodukte. Sulfurylchlorid wird nicht durch Cl₂ ersetzt. SO₂Cl· kann ebenfalls zur H-Abstraktion beitragen; konkurrierende Wege und Selektivitäten werden nicht berechnet.','SO₂ and HCl are real by-products. Sulfuryl chloride is not replaced by Cl₂. SO₂Cl· can also contribute to H abstraction; competing routes and selectivities are not calculated.'),
     tr('Die drei Fortpflanzungsschritte bilden den Zyklus. Start und möglicher Abbruch sind getrennte Teilgleichungen; Atomnummern sind lokale Zuordnungen je Teilgleichung.','The three propagation steps form the cycle. Initiation and possible termination are separate partial equations; atom numbers are local assignments per partial equation.')
    ],tr('hν / Radikalstarter · radikalische Bedingungen','hν / radical initiator · radical conditions'))
    data['network']=dict(kind='radical-chain',propagation=[1,2,3],initiation=0,termination=4,regeneratedCarrier=tr('Chlorradikal','Chlorine radical'))
    data['references']=['https://doi.org/10.1021/ja01877a048','https://doi.org/10.1021/ja01620a021']
    data['sources']=[dict(substrate,role='reactant'),dict(donor,role='reactant')]
    data['products']=[dict(id='overall'+str(i),kind='molecule',role='product',graph=core.to_graph(p),**core.information(p)) for i,p in enumerate(Chem.GetMolFrags(overall,asMols=True))]
    missing=[dict(count=count,**core.information(Chem.MolFromSmiles(s))) for s,count in (pred-target).items()]
    out.append(dict(id='sulfuryl-'+str(len(out)),label=data['label'],mode='mechanism',exact=not missing and len(left)==2,
                    missingReactants=[],missingProducts=missing,unusedInputs=[r.get('name',tr('Edukt','Starting material')) for r in left if r is not substrate and r is not donor],
                    inputIds=[substrate['id'],donor['id']],preview=data,conditions=data['conditions'],score=100,source=tr('Literaturgestütztes Sulfurylchlorid-Kettenmodell','Literature-based sulfuryl chloride chain model')))
 return out[:6]


def candidates(core,left,right):
 return (_diatomic_candidates(core,left,right)+_sulfuryl_candidates(core,left,right))[:10]
