"""Local experimental environment statistics. Original RDKit lookup, no LLM.
Radius-1/2 signatures intentionally do not claim full stereospecific HOSE matching.
"""
import pathlib,json,collections,math,re
from i18n import tr
from rdkit import Chem
def predict(core,req):
 g=req['graph'];m=core.from_graph(g)
 if len(Chem.GetMolFrags(m))!=1 or m.GetNumHeavyAtoms()>100:raise ValueError(tr('NMR-Vorhersage für ein zusammenhängendes Molekül bis 100 schwere Atome.','NMR prediction for one connected molecule with up to 100 heavy atoms.'))
 if any(a.GetFormalCharge() or a.GetNumRadicalElectrons() or a.GetIsotope() for a in m.GetAtoms()) or any(b.get('kind','covalent')!='covalent' for b in g['bonds']):raise ValueError(tr('Die lokale Referenzvorhersage ist für ungeladene kovalente Moleküle ohne Radikale oder Isotopenmarkierung vorgesehen.','The local reference prediction is intended for uncharged covalent molecules without radicals or isotope labels.'))
 nucleus=req.get('nucleus','1H')
 if nucleus not in ('1H','13C'):raise ValueError(tr('¹H oder ¹³C wählen.','Choose ¹H or ¹³C.'))
 db=json.loads((pathlib.Path(__file__).parent/'nmr-data/reference.json').read_text(encoding='utf-8'));table=db['entries']
 def coarse(key):
  p=key.find('(')
  # Keep heteroatom H counts: an alcohol and an ether are different environments.
  return key[:p]+re.sub(r'(?<!a)Ch[0-9]+','Ch*',key[p:]) if p>=0 else key
 pooled=collections.defaultdict(list)
 for key,value in table.items():
  if value['nucleus']==nucleus and value['sphere']<=2:pooled[coarse(key)].append(value)
 def combined(entries):
  total=sum(v['n'] for v in entries);mean=sum(v['mean']*v['n'] for v in entries)/total
  order=sorted(entries,key=lambda v:v['median']);count=0;median=mean
  for v in order:
   count+=v['n']
   if count>=total/2:median=v['median'];break
  return dict(median=median,stdev=math.sqrt(sum(v['n']*(v['stdev']**2+(v['mean']-mean)**2) for v in entries)/total),n=total,sphere=entries[0]['sphere'],min=min(v['min'] for v in entries),max=max(v['max'] for v in entries))
 ids=[a['id'] for a in g['atoms']];ranks=list(Chem.CanonicalRankAtoms(m,breakTies=False,includeChirality=True));signals=[];missing=[];groups={}
 def hyd(a):return a.GetTotalNumHs(includeNeighbors=True)
 def atom(a):return a.GetSymbol()+('a' if a.GetIsAromatic() else '')+'h'+str(hyd(a))
 def signature(center):
  root=center.GetSymbol()+('a' if center.GetIsAromatic() else '')+'q'+str(center.GetFormalCharge())+'h'+str(hyd(center));visited={center.GetIdx()};front=[center];parts=[]
  for _ in range(2):
   nexts={};desc=[]
   for a in front:
    for bond in a.GetBonds():
     b=bond.GetOtherAtom(a);j=b.GetIdx()
     if j in visited or b.GetAtomicNum()==1:continue
     prefix='~' if bond.GetIsAromatic() else str(int(bond.GetBondTypeAsDouble()))
     if j not in nexts:desc.append(prefix+atom(b));nexts[j]=b
   if not desc:break
   visited.update(nexts);front=list(nexts.values());parts.append('('+','.join(sorted(desc))+')')
  return [nucleus+'@'+root+''.join(parts[:i]) for i in range(len(parts),0,-1)]
 for a in m.GetAtoms():
  if a.GetAtomicNum()!=6:continue
  count=hyd(a) if nucleus=='1H' else 1
  if not count:continue
  keys=signature(a);match=None;weakened=False
  for key in keys:
   exact=table.get(key)
   if exact:match=exact;break
   entries=pooled.get(coarse(key),[])
   if entries:match=combined(entries);weakened=True;break
  if not match or not math.isfinite(match['median']):missing.append(ids[a.GetIdx()]);continue
  if ranks[a.GetIdx()] in groups:groups[ranks[a.GetIdx()]]['atoms'].append(ids[a.GetIdx()]);groups[ranks[a.GetIdx()]]['count']+=count;continue
  row=dict(atoms=[ids[a.GetIdx()]],count=count,ppm=float(match['median']),spread=float(match['stdev']),observations=int(match['n']),radius=match['sphere'],minimum=match['min'],maximum=match['max'],weak=weakened or match['sphere']==1 or match['stdev']>(1 if nucleus=='1H' else 10))
  groups[ranks[a.GetIdx()]]=row;signals.append(row)
 signals.sort(key=lambda r:-r['ppm'])
 exchange=sum(hyd(a) for a in m.GetAtoms() if a.GetAtomicNum() in (7,8,16))
 warnings=[tr('Lokale Umgebungsschätzung aus experimentellen Statistiken; Lösungsmittel, Konzentration und Temperatur sind nicht kontrolliert. Die Streuung der Referenzdaten ist kein Konfidenzintervall.','Local environment estimate from experimental statistics; solvent, concentration and temperature are not controlled. The spread of the reference data is not a confidence interval.'),tr('Stäbchenspektrum ohne erfundene Kopplungskonstanten oder Multipletaufspaltung.','Stick spectrum without invented coupling constants or multiplet splitting.')]
 if nucleus=='1H':
  if exchange:warnings.append(str(exchange)+tr(' austauschbare H an N/O/S werden wegen starker Bedingungsabhängigkeit nicht vorhergesagt.',' exchangeable H on N/O/S are not predicted because they depend strongly on conditions.'))
  if any(hyd(a)==2 for a in m.GetAtoms() if a.GetAtomicNum()==6):warnings.append(tr('Diastereotope CH₂-Protonen können unterschiedliche Signale liefern. Die lokale Umgebungsschätzung fasst H an einem C zusammen.','Diastereotopic CH₂ protons can give different signals. The local environment estimate combines the H on one C.'))
 if missing:warnings.append(str(len(missing))+tr(' Atomstellen ohne passende Referenz bleiben ausdrücklich offen.',' atom sites without a matching reference stay explicitly open.'))
 return dict(nucleus=nucleus,signals=signals,missingAtoms=missing,warnings=warnings,method=tr('NMRShiftDB2 · lokale Umgebungsklassen, Radius 1–2 (bei Bedarf gepoolte Nachbarschaft)','NMRShiftDB2 · local environment classes, radius 1–2 (pooled neighbourhood where needed)'),reference=db['provenance'],sourceAtoms=[dict(id=a['id'],element=a['element'],number=i+1) for i,a in enumerate(g['atoms'])])
