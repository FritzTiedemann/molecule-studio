"""Mixture-aware proposals and bounded generic electron-step candidates.

The model never bypasses these executable checks. Formal consistency is not a
claim about activation barriers, selectivity or experimental feasibility.
"""
import collections,copy,json,hashlib,itertools,time
from i18n import tr
from rdkit import Chem,DataStructs
from rdkit.Chem import rdFingerprintGenerator
import electron_protocol as ep
import reaction_planner
import assistant_knowledge
from mechanism_frames import frame

CONDITION_MOLECULES={'O':'Wasser als Medium/Protonenshuttle','O=S(=O)(O)O':'Schwefelsäure als saures Medium','O=P(O)(O)O':'Phosphorsäure als saures Medium'}

def _identity(m):return ep.identity(m)
def _parse(text):
 parser=Chem.SmilesParserParams();parser.removeHs=False
 m=Chem.MolFromSmiles(text,parser)
 if m is None:raise ValueError(tr('Ungültiger Zwischenzustand.','Invalid intermediate state.'))
 return m


def step_description(f):
 cert=f.get('electronValidation')
 if not cert:return dict(label=f['label'],before='',after='')
 before,after=[_parse(cert['states'][s]) for s in ('before','after')]
 old={a.GetAtomMapNum():a for a in before.GetAtoms()};new={a.GetAtomMapNum():a for a in after.GetAtoms()}
 def bonds(m):return {tuple(sorted((b.GetBeginAtom().GetAtomMapNum(),b.GetEndAtom().GetAtomMapNum()))):b.GetBondTypeAsDouble() for b in m.GetBonds()}
 left,right=bonds(before),bonds(after);changes=[]
 for a,b in sorted(left.keys()|right.keys()):
  previous,current=left.get((a,b),0),right.get((a,b),0)
  if previous!=current:changes.append(dict(atoms=[old[a].GetSymbol()+str(a),old[b].GetSymbol()+str(b)],action='forming' if previous==0 else 'breaking' if current==0 else 'order-change',before=previous,after=current))
 import partial_charges
 active={n for op in cert['operations'] for site in (op['source'],op['sink']) for n in site[1:]}
 polarity={str(n):q for n,q in partial_charges.mapped(before).items() if n in active}
 return dict(polarityBefore=polarity,label=f['label'],before=_identity(before),after=_identity(after),bondChanges=changes,electronMovements=cert['operations'],arrowKinds=['fishhook' if op['electrons']==1 else 'electron-pair' for op in cert['operations']],chargeChanges=[dict(atom=old[n].GetSymbol()+str(n),before=old[n].GetFormalCharge(),after=new[n].GetFormalCharge()) for n in old if old[n].GetFormalCharge()!=new[n].GetFormalCharge()])

def plausibility_issues(before,after,moves):
 """Conservative textbook gates, separate from electron conservation.

 These reject common invalid shortcuts; they do not certify all other paths.
 Resonance-stabilized, heteroatom-stabilized and cyclopropylcarbinyl cases are
 excluded from the ordinary-primary-carbocation gate.
 """
 old={a.GetAtomMapNum():a for a in before.GetAtoms()};new={a.GetAtomMapNum():a for a in after.GetAtoms()};issues=[]
 def carbons(a):return sum(n.GetAtomicNum()==6 for n in a.GetNeighbors())
 def stabilized(a):
  for n in a.GetNeighbors():
   if n.GetAtomicNum() in (7,8,14,15,16) or n.GetIsAromatic() or n.IsInRingSize(3):return True
   if any(b.GetBondTypeAsDouble()>1 and b.GetOtherAtom(n).GetAtomMapNum()!=a.GetAtomMapNum() for b in n.GetBonds()):return True
  return False
 paired=all(n==2 for _,_,n in moves)
 for number,a in new.items():
  previous=old[number]
  if paired and a.GetAtomicNum() in (9,17,35,53) and a.GetFormalCharge()>0 and previous.GetFormalCharge()<=0 and any(n.GetAtomicNum()==1 for n in a.GetNeighbors()):
   issues.append(tr('Ein gebundenes Halogen wird zum positiv geladenen protonierten Halogen umgewandelt. Dieser Säure-Base-Umweg ist ohne besondere, hier nicht belegte Bedingungen kein unterstützter Standardmechanismus. Haloniumringe ohne H am Halogen sind davon nicht betroffen.','A bound halogen is converted into a positively charged protonated halogen. Without special conditions that are not documented here, this acid–base detour is not a supported standard mechanism. Halonium rings without H on the halogen are not affected.'))
  if paired and a.GetAtomicNum()==6 and a.GetFormalCharge()<0 and previous.GetFormalCharge()>=0 and not stabilized(a):
   if any(b.GetBondType()==Chem.BondType.DOUBLE and b.GetOtherAtom(previous).GetAtomicNum()==6 for b in previous.GetBonds()):
    issues.append(tr('Ein nicht aktiviertes Alken wird nukleophil angegriffen und dabei ein unstabilisiertes Carbanion erzeugt. Für diesen Weg fehlen eine aktivierende Gruppe oder belegte besondere Bedingungen.','A non-activated alkene is attacked by a nucleophile, creating an unstabilised carbanion. This route lacks an activating group or documented special conditions.'))
  if paired and a.GetAtomicNum()==6 and a.GetFormalCharge()==1 and previous.GetFormalCharge()!=1 and carbons(a)<2 and not stabilized(a):
   double=[b.GetOtherAtom(previous) for b in previous.GetBonds() if b.GetBondType()==Chem.BondType.DOUBLE and b.GetOtherAtom(previous).GetAtomicNum()==6]
   symmetric_alkene=bool(double) and all(carbons(previous)==carbons(n) for n in double)
   if not symmetric_alkene:issues.append(tr('Ein gewöhnliches primäres Carbokation wird als ungünstiger Zwischenzustand erzwungen. Aktivierung, konzertierten Weg oder stabilisierende Umgebung prüfen.','An ordinary primary carbocation is forced as an unfavourable intermediate. Check activation, a concerted route or a stabilising environment.'))
 if paired:
  before_bonds={frozenset((b.GetBeginAtom().GetAtomMapNum(),b.GetEndAtom().GetAtomMapNum())):b for b in before.GetBonds()}
  after_bonds={frozenset((b.GetBeginAtom().GetAtomMapNum(),b.GetEndAtom().GetAtomMapNum())):b for b in after.GetBonds()}
  broken=[tuple(k) for k in before_bonds if k not in after_bonds];formed=[tuple(k) for k in after_bonds if k not in before_bonds]
  for a,b in broken:
   for carbon,leaving in ((a,b),(b,a)):
    c,l=old[carbon],old[leaving]
    if c.GetAtomicNum()==6 and c.GetHybridization()==Chem.HybridizationType.SP2 and any(edge.GetBondType()==Chem.BondType.DOUBLE and edge.GetOtherAtom(c).GetAtomicNum()==8 for edge in c.GetBonds()):
     new_neighbors=[next(iter(set(pair)-{carbon})) for pair in formed if carbon in pair]
     carbonyl_unchanged=any(edge.GetBondType()==Chem.BondType.DOUBLE and edge.GetOtherAtom(c).GetAtomicNum()==8 and after.GetBondBetweenAtoms(new[carbon].GetIdx(),new[edge.GetOtherAtom(c).GetAtomMapNum()].GetIdx()) is not None and after.GetBondBetweenAtoms(new[carbon].GetIdx(),new[edge.GetOtherAtom(c).GetAtomMapNum()].GetIdx()).GetBondType()==Chem.BondType.DOUBLE for edge in c.GetBonds())
     if new_neighbors and carbonyl_unchanged:issues.append(tr('Eine konzertierte Acylsubstitution ohne tetraedrischen Zwischenzustand ist in diesem allgemeinen Lehr-Suchzweig nicht fachlich abgesichert. Den üblichen Additions-Eliminierungsweg oder einen eigens belegten Sonderfall verwenden.','A concerted acyl substitution without a tetrahedral intermediate is not chemically safeguarded in this general teaching search branch. Use the usual addition–elimination route or a separately documented special case.'))
    if c.GetAtomicNum()!=6 or c.GetHybridization()!=Chem.HybridizationType.SP3:continue
    new_neighbors=[next(iter(set(pair)-{carbon})) for pair in formed if carbon in pair]
    if new_neighbors and carbons(c)>=3 and l.GetAtomicNum() in (7,8,16,17,35,53):issues.append(tr('Ein konzertierter SN2-Austausch an einem tertiären Kohlenstoff ist unter den angegebenen Standardbedingungen nicht unterstützt.','A concerted SN2 exchange at a tertiary carbon is not supported under the given standard conditions.'))
    if new_neighbors and l.GetAtomicNum()==8 and l.GetFormalCharge()==0 and l.GetTotalNumHs(includeNeighbors=True)>0 and new[leaving].GetFormalCharge()<0:issues.append(tr('Eine nicht aktivierte Alkohol-OH-Gruppe wird unmittelbar als Hydroxid verdrängt. Vorherige Aktivierung oder andere belegte Bedingungen sind nötig.','A non-activated alcohol OH group is displaced directly as hydroxide. Prior activation or other documented conditions are needed.'))
 return list(dict.fromkeys(issues))

def _drawing_moves(before,moves):
 indices={a.GetAtomMapNum():a.GetIdx() for a in before.GetAtoms()};out=[]
 for a,b,n in moves:
  start=('electron',a[1]) if a[0]=='atom' and n==2 else a;end=b
  if b[0]=='bond' and before.GetBondBetweenAtoms(indices[b[1]],indices[b[2]]) is None:end=('atom',next(x for x in b[1:] if (x!=a[1] if a[0]=='atom' else x in a[1:])))
  out.append((start,end,n))
 return out

def add_unchanged(core,data,rows):
 data=copy.deepcopy(data)
 expanded=[]
 for row in rows:
  factor=float(row.get('coefficient',1))
  if not factor.is_integer() or not 1<=factor<=6:raise ValueError(tr('Ganzzahlige Faktoren von 1 bis 6 verwenden.','Use whole-number factors from 1 to 6.'))
  expanded.extend(dict(copy.deepcopy(row),coefficient=1) for _ in range(int(factor)))
 rows=expanded
 for f in data.get('steps',[data]):
  cert=f.get('electronValidation')
  if not cert:raise ValueError(tr('Ein Schritt besitzt keinen ausführbaren Elektronenbeleg.','A step has no executable electron evidence.'))
  before,after=[_parse(cert['states'][s]) for s in ('before','after')]
  next_map=max(a.GetAtomMapNum() for a in before.GetAtoms())+1
  for row in rows:
   extra=Chem.AddHs(core.from_graph(row['graph']))
   for a in extra.GetAtoms():a.SetAtomMapNum(next_map);next_map+=1
   before=Chem.CombineMols(before,extra);after=Chem.CombineMols(after,extra)
  moves=[(tuple(op['source']),tuple(op['sink']),op['electrons']) for op in cert['operations']]
  replacement=frame(core,before,after,_drawing_moves(before,moves),f['label'],f.get('index',0));f.update(replacement)
 # Overall species are independently balanced; the spectators have their own IDs.
 for i,row in enumerate(rows if data.get('steps') else []):
  left=copy.deepcopy(row);left.update(id='unchanged-source-'+str(i),role='reactant');right=copy.deepcopy(row);right.update(id='unchanged-product-'+str(i),role='product')
  data['sources'].append(left);data['products'].append(right)
 data['notes']=data.get('notes',[])+[tr('Als unveränderte Bestandteile der Hypothese mitgeführt: ','Carried along as unchanged components of the hypothesis: ')+', '.join(row.get('name',tr('Begleitstoff','Accompanying substance')) for row in rows)+tr('. Die tatsächliche Rolle und Konkurrenzreaktionen hängen von den Bedingungen ab.','. The actual role and competing reactions depend on the conditions.')]
 if not core.check_reaction(data['sources']+data['products'])['balanced']:raise ValueError(tr('Die vollständige Gemischbilanz stimmt nicht.','The complete mixture balance does not match.'))
 return data

def prepare(core,req):
 rows=copy.deepcopy(req.get('items',[]));original=copy.deepcopy(rows)
 for row in rows:
  if row.get('role')=='catalyst':row.update(role='reagent',catalyst=True,catalystLoading=row.get('coefficient',1),coefficient=1)
 base=reaction_planner.complete(core,dict(req,useRetrosynthesis=req.get('useRetrosynthesis',True)))
 if base.get('issues') or not any(r.get('role')=='product' for r in rows):
  knowledge=assistant_knowledge.packet(core,rows)
  return dict(base,inputItems=original,problem=dict(state=None,targets=[],description=None),knowledge=knowledge,context=ep.CONTEXT+'\n'+knowledge['context'],proposalSchema=ep.SCHEMA)
 base['moleculeContext']=[dict(id=row.get('id'),name=row.get('name',''),role=row.get('role'),coefficient=row.get('coefficient',1),catalystLoading=row.get('coefficient',1) if row.get('role')=='catalyst' else None,structure=model_structure(core,row['graph'])) for row in original]
 if base.get('scaledBy',1)>1:
  for row in rows:
   if row.get('role')!='reagent':row['coefficient']=int(float(row.get('coefficient',1))/base['scaledBy'])
 movable=[r for r in rows if r.get('role')=='reactant' and _identity(core.from_graph(r['graph'])) in CONDITION_MOLECULES and int(r.get('coefficient',1))==1]
 variants=[]
 if movable:
  # A small bounded role-hypothesis search; organic fixed substrates stay mandatory.
  for count in range(1,min(2,len(movable))+1):
   for subset in itertools.combinations(movable,count):
    variant=copy.deepcopy(rows);ids={r['id'] for r in subset}
    for row in variant:
     if row['id'] in ids:row['role']='reagent'
    value=reaction_planner.complete(core,dict(req,items=variant,useRetrosynthesis=False,seconds=8))
    for c in value['candidates']:
     if c.get('preview') and c['checks'].get('electrons'):
      c=copy.deepcopy(c);present=collections.Counter(_identity(core.from_graph(r['graph'])) for r in c['preview']['sources']);carried=[]
      for row in subset:
       key=_identity(core.from_graph(row['graph']))
       if present[key]:present[key]-=1
       else:carried.append(row)
      # A component already used by the recipe cannot also be duplicated as a
      # spectator (notably the water consumed during alkene hydration).
      if carried:
       c['preview']=add_unchanged(core,c['preview'],carried);c['conditions']+=tr(' Unverändert mitgeführte Gemischbestandteile: ',' Mixture components carried along unchanged: ')+', '.join(r.get('name',tr('Stoff','Substance')) for r in carried)+'.'
      c['mixtureRoles']=[dict(id=r['id'],name=r.get('name',tr('Stoff','Substance')),reason=CONDITION_MOLECULES[_identity(core.from_graph(r['graph']))]) for r in carried]
      c['preparedItems']+= [dict(copy.deepcopy(r),role='reagent') for r in carried];variants.append(c)
    if len(variants)>=4:break
   if len(variants)>=4:break
 signatures=set();candidates=[]
 for c in base['candidates']+variants:
  if c.get('preview') and c['checks'].get('electrons'):
   invalid=[]
   for f in c['preview'].get('steps',[c['preview']]):
    cert=f.get('electronValidation')
    if cert:
     before,after=[_parse(cert['states'][s]) for s in ('before','after')]
     moves=[(tuple(o['source']),tuple(o['sink']),o['electrons']) for o in cert['operations']]
     invalid.extend(plausibility_issues(before,after,moves))
   if invalid:continue
  if c.get('preview') and c['checks'].get('electrons'):
   represented=collections.Counter(_identity(core.from_graph(r['graph'])) for r in c['preview']['sources'])
   remaining=[]
   components=[dict(copy.deepcopy(r),coefficient=1) for r in reaction_planner.reaction_analysis.split_components(rows) for _ in range(int(r.get('coefficient',1)))]
   for row in components:
    if row.get('role')=='product':continue
    key=_identity(core.from_graph(row['graph']))
    if represented[key]:represented[key]-=1
    elif row.get('role')=='reagent' or key in CONDITION_MOLECULES or key in reaction_planner.SPECTATORS:remaining.append(row)
   if remaining:c=copy.deepcopy(c);c['preview']=add_unchanged(core,c['preview'],remaining)
  key=(c['kind'],tuple(sorted(_identity(core.from_graph(r['graph'])) for r in c['preparedItems'] if r.get('role')!='product')))
  if key in signatures:continue
  signatures.add(key);c['id']='candidate-'+str(len(candidates));c['checks']['plausibility']='pending';candidates.append(c)
 base['candidates']=candidates[:6];base['inputItems']=original;base['engineVersion']=5
 if candidates:base.update(summary=tr('Formale Vorschläge werden mit dem gewählten Assistenten bewertet.','Formal suggestions are assessed with the chosen assistant.'),status='matched' if len(candidates)==1 else 'ambiguous')
 initial=initial_problem(core,original,req.get('conditionsText',''),base.get('scaledBy',1))
 knowledge=assistant_knowledge.packet(core,rows,[c['kind'] for c in base['candidates']])
 import reaction_safety
 base['safety']=reaction_safety.inspect(core,req)
 base['problem']=initial;base['knowledge']=knowledge;base['context']=ep.CONTEXT+'\n\nSelected teaching notes (context, not experimental evidence):\n'+knowledge['context'];base['context']+='\nIndependent input notices: '+json.dumps(base['safety'],ensure_ascii=False);base['proposalSchema']=ep.SCHEMA
 # "Alle Suchen": the routes of the local reaction model (FlowER) are assessed together with the rule routes, so the
 # assistant can choose the most likely one among all of them. A failing model run only leaves a note.
 if req.get('includeModel'):
  import model_analysis
  try:
   found=model_analysis.explore(core,dict(items=original,thorough=bool(req.get('thorough'))))
   added=[]
   for i,m in enumerate(c for c in found['candidates'] if c.get('preview',{}).get('electronVerified')):
    if i>=3:break
    m.update(id='model-'+str(i),kind=m.get('kind','flower'),preparedItems=copy.deepcopy(original),missingReactants=[],checks=dict(mandatory=True,target=True,balance=True,electrons=True,stereo=False,forward='model',plausibility='pending'),evidence=tr('Weg des lokalen Reaktionsmodells; Pfeile formal geprüft','Route of the local reaction model; arrows formally checked'))
    added.append(m)
   base['candidates']+=added
   base['modelSearch']=dict(summary=found.get('summary',''),seconds=found.get('seconds'),device=found.get('device'),routes=len(added))
   if added and base.get('status') not in ('matched','ambiguous'):base['status']='ambiguous'
  except Exception as e:
   base['modelSearch']=dict(summary=tr('Reaktionsmodell nicht verfügbar: ','Reaction model not available: ')+str(e)[:400],routes=0)
 for c in base['candidates']:
  d=c.get('preview');summaries=[]
  if d:
   for f in d.get('steps',[d]):
    summaries.append(step_description(f))
  inventory=collections.Counter(initial['targets'])
  if d:
   import acid_catalyst
   d,replaced=acid_catalyst.bind(core,d,original)
   if replaced:
    c['preview']=d;c['conditions']=d.get('conditions',c['conditions']);c['missingReactants']=[r for r in c['missingReactants'] if _identity(core.from_graph(r['graph']))!='[H+]'];c['preparedItems']=[r for r in c['preparedItems'] if r.get('role')=='product' or _identity(core.from_graph(r['graph']))!='[H+]'];summaries=[step_description(f) for f in d['steps']]
   import partial_charges
   for step in d.get('steps',[d]):
    for row in step['sources']+step['products']:
     try:
      row['graph'].setdefault('presentation',{})['partialCharges']=partial_charges.drawing_policy(core,row['graph'])
     except ValueError:pass
   d['displayNet']=net_equation(core,d)
  produced=collections.Counter(_identity(core.from_graph(r['graph'])) for r in d['products']) if d else collections.Counter()
  consumed=collections.Counter(_identity(core.from_graph(r['graph'])) for r in d['sources']) if d else collections.Counter()
  c['catalystChecks']=catalyst_report(core,d,original) if d else []
  if d:d['catalystChecks']=c['catalystChecks']
  c['assessmentInput']=dict(catalysts=c['catalystChecks'],id=c['id'],mechanismName=c['label'],conditions=c['conditions'],steps=summaries,network=d.get('network') if d else None,notes=d.get('notes',[]) if d else [],missing=[r.get('smiles') for r in c['missingReactants']],targetChecked=c['checks'].get('target',False),materialBalance=dict(requiredProducts=dict(inventory),actualProducts=dict(produced),initialSpecies=dict(consumed),regeneratedSpecies=dict(consumed&produced),allRequiredContained=not bool(inventory-produced),explicitWater=inventory.get('O',0),note='regeneratedSpecies occur equally before and after; this IS catalyst regeneration, not an extra net product. Water already present in requiredProducts is supplied, not missing. Repeated products represent required multiplicity.'),note=c.get('evidence',''))
 return base


def catalyst_report(core,data,rows):
 result=[]
 for row in rows:
  if row.get('role')!='catalyst' and not row.get('catalyst'):continue
  if not data:
   result.append(dict(id=row.get('id'),name=row.get('name',tr('Katalysator','Catalyst')),status='missing',participationSteps=[],atomMaps=[]));continue
  species=collections.Counter(_identity(m) for m in Chem.GetMolFrags(core.from_graph(row['graph']),asMols=True))
  steps=data.get('steps',[]);initial=_parse(steps[0]['electronValidation']['states']['before']) if steps and steps[0].get('electronValidation') else None
  final=_parse(steps[-1]['electronValidation']['states']['after']) if steps and steps[-1].get('electronValidation') else None
  initial_parts=Chem.GetMolFrags(initial,asMols=True) if initial is not None else []
  carriers=[m for m in initial_parts if _identity(m) in species]
  # Follow the original heavy-atom carrier. Acidic H may exchange legitimately.
  tracked=set(a.GetAtomMapNum() for m in carriers for a in m.GetAtoms() if a.GetAtomicNum()>1)
  if not tracked:tracked=set(a.GetAtomMapNum() for m in carriers for a in m.GetAtoms())
  regenerated=False
  if final is not None and tracked:
   end=[m for m in Chem.GetMolFrags(final,asMols=True) if tracked.intersection(a.GetAtomMapNum() for a in m.GetAtoms())]
   regenerated=not(species-collections.Counter(_identity(m) for m in carriers)) and not(species-collections.Counter(_identity(m) for m in end))
  participation=[];trace=[]
  for i,step in enumerate(steps):
   cert=step.get('electronValidation')
   if not cert:continue
   active={n for op in cert['operations'] for site in (op['source'],op['sink']) for n in site[1:]}
   if tracked & active:participation.append(i)
   state=_parse(cert['states']['after'])
   fragments=[m for m in Chem.GetMolFrags(state,asMols=True) if tracked.intersection(a.GetAtomMapNum() for a in m.GetAtoms())]
   trace.append(dict(step=i,label=step['label'],species=[_identity(m) for m in fragments],participates=bool(tracked & active)))
  result.append(dict(id=row.get('id'),name=row.get('name',tr('Katalysator','Catalyst')),species=dict(species),status='regenerated' if regenerated and participation else 'unchanged' if regenerated else 'missing',atomMaps=sorted(tracked),participationSteps=participation,trace=trace,note=tr('Identität des ursprünglichen Katalysatorträgers und seine Elektronenoperationen werden schrittweise verfolgt. Austauschbare Protonen dürfen wechseln; unveränderte Anwesenheit allein belegt keine Katalyse.','The identity of the original catalyst carrier and its electron operations are followed step by step. Exchangeable protons may change; unchanged presence alone does not prove catalysis.')))
 return result


def net_equation(core,data):
 """Display-only cancellation; complete certified elementary states stay intact."""
 left=copy.deepcopy(data['sources']);right=copy.deepcopy(data['products']);removed=[]
 for row in left[:]:
  key=_identity(core.from_graph(row['graph']))
  other=next((r for r in right if _identity(core.from_graph(r['graph']))==key),None)
  if other is not None:left.remove(row);right.remove(other);removed.append(row.get('formula') or row.get('name') or key)
 def grouped(rows):
  values={}
  for r in rows:
   key=_identity(core.from_graph(r['graph']))
   if key not in values:values[key]=dict(copy.deepcopy(r),coefficient=0)
   values[key]['coefficient']+=int(r.get('coefficient',1))
  return list(values.values())
 return dict(sources=grouped(left),products=grouped(right),regenerated=removed) if left and right else dict(sources=copy.deepcopy(data['sources']),products=copy.deepcopy(data['products']),regenerated=[])


def model_structure(core,graph):
 d=structure_context(core,dict(graph=graph))['description'];charges=d['partialCharges']
 return dict(smiles=d['smiles'],formula=d['formula'],formalCharge=d['formalCharge'],atoms=[{k:a[k] for k in ('id','element','charge','radicals')} for a in d['atoms']],expandedStructure=d['expandedStructure'],stereo=[dict(id=a['id'],stereo=a['stereo']) for a in d['atoms'] if a['stereo']],partialCharges=dict(method=charges.get('method'),values={a['id']:round(a['value'],6) for a in charges.get('atoms',[])},note=charges.get('reason')),userPartialChargeLabels=d['partialChargeAnnotations'],instruction='expandedStructure includes every H, even when not drawn. Partial charges include these H. They are model-dependent and do not change formal charges; user annotations may need correction.')

def structure_context(core,req):
 graph=copy.deepcopy(req['graph']);validation=core.validate_graph(graph)
 if not validation.get('valid') or validation.get('empty'):raise ValueError(tr('Zuerst die formalen Strukturprobleme beheben; eine KI kann ungültige Valenzen nicht bestätigen.','Fix the formal structure problems first; an AI cannot confirm invalid valences.'))
 m=core.from_graph(graph);expanded=Chem.AddHs(m)
 if expanded.GetNumAtoms()>1536:raise ValueError(tr('Die vollständige Struktur einschließlich H ist für die KI-Zweitmeinung zu groß (höchstens 1536 Atome).','The complete structure including H is too large for the AI second opinion (at most 1536 atoms).'))
 knowledge=assistant_knowledge.packet(core,[dict(graph=graph)],['structure-review'])
 ids=[a['id'] for a in graph['atoms']];expanded_ids=list(ids);owners={};serial=collections.Counter()
 for i in range(m.GetNumAtoms(),expanded.GetNumAtoms()):
  h=expanded.GetAtomWithIdx(i);parent=h.GetNeighbors()[0].GetIdx();serial[parent]+=1
  expanded_ids.append('hydrogen:'+ids[parent]+':'+str(serial[parent]));owners[i]=ids[parent]
 atoms=[]
 for i,a in enumerate(graph['atoms']):
  atom=m.GetAtomWithIdx(i)
  atoms.append(dict(id=a['id'],element=atom.GetSymbol(),charge=atom.GetFormalCharge(),isotope=atom.GetIsotope(),radicals=atom.GetNumRadicalElectrons(),implicitHs=atom.GetNumImplicitHs(),explicitHs=atom.GetNumExplicitHs(),explicitHydrogenNeighbors=sum(n.GetAtomicNum()==1 for n in atom.GetNeighbors()),totalHydrogens=atom.GetTotalNumHs(includeNeighbors=True),implicitHydrogensAllowed=not atom.GetNoImplicit(),stereo=atom.GetProp('_CIPCode') if atom.HasProp('_CIPCode') else None,neighbors=[ids[n.GetIdx()] for n in atom.GetNeighbors()]))
 import partial_charges
 partial=partial_charges.context(core,graph)
 full=dict(atoms=[dict(id=expanded_ids[a.GetIdx()],element=a.GetSymbol(),isotope=a.GetIsotope(),charge=a.GetFormalCharge(),radicals=a.GetNumRadicalElectrons(),original=a.GetIdx()<m.GetNumAtoms(),parentAtom=owners.get(a.GetIdx())) for a in expanded.GetAtoms()],bonds=[dict(begin=expanded_ids[b.GetBeginAtomIdx()],end=expanded_ids[b.GetEndAtomIdx()],order=b.GetBondTypeAsDouble(),kind='coordinate' if b.GetBondType()==Chem.BondType.DATIVE else 'covalent') for b in expanded.GetBonds()],smiles=Chem.MolToSmiles(expanded,allHsExplicit=True),atomCount=expanded.GetNumAtoms(),hydrogenCount=sum(a.GetAtomicNum()==1 for a in expanded.GetAtoms()))
 return dict(validation=validation,knowledge=knowledge,atomIds=ids,description=dict(smiles=core.information(m)['smiles'],formula=validation.get('formula'),formalCharge=Chem.GetFormalCharge(m),partialCharges=partial,partialChargeAnnotations=dict(manual=graph.get('presentation',{}).get('partialCharges',{}).get('manual',{}),note='User-supplied drawing labels; compare them with the independent calculated values.'),atoms=atoms,bonds=[dict(id=b['id'],donor=b['a'] if b.get('kind')=='coordinate' else None,begin=b['a'],end=b['b'],kind=b.get('kind','covalent'),order=b.get('order',1)) for b in graph['bonds']],expandedStructure=full,formalIssues=validation.get('issues',[]),instruction='These independently calculated facts include ALL hydrogens, whether drawn, declared at an atom, or implicit. implicitHs is a NUMBER, not a permission flag. totalHydrogens already includes explicit H neighbors; do not add the counts again. expandedStructure contains every H atom and bond. Report concerns using original atom IDs; refer concerns about generated H to their parentAtom. Do not claim a missing H or invalid valence merely because H is not drawn. Describe chemical ambiguities; do not replace validated facts or invent numeric predictions.'))


def initial_problem(core,rows,conditions,scale=1):
 left=[];targets=[];catalyst_targets=[]
 for row in rows:
  m=core.from_graph(row['graph']);factor=1.0 if row.get('role')=='catalyst' else float(row.get('coefficient',1))/(scale if row.get('role') not in ('reagent','catalyst') else 1)
  if not factor.is_integer() or not 1<=factor<=6:raise ValueError(tr('Ganzzahlige Faktoren von 1 bis 6 verwenden.','Use whole-number factors from 1 to 6.'))
  for _ in range(int(factor)):
   if row.get('role')=='catalyst':catalyst_targets.extend(_identity(p) for p in Chem.GetMolFrags(m,asMols=True))
   if row.get('role')=='product':targets.extend(_identity(p) for p in Chem.GetMolFrags(m,asMols=True))
   elif row.get('role') in ('reactant','reagent','catalyst'):left.append(_identity(m))
 if not targets:raise ValueError(tr('Mindestens ein Zielprodukt vorgeben.','Give at least one target product.'))
 targets=list((collections.Counter(targets)|collections.Counter(catalyst_targets)).elements())
 if not left:return dict(source='',targets=targets,conditions=conditions,state=None,description=None)
 before=ep.initial('.'.join(left))
 available=collections.Counter((a.GetAtomicNum(),a.GetIsotope()) for a in before.GetAtoms());needed=collections.Counter()
 for text in targets:
  for a in Chem.AddHs(Chem.MolFromSmiles(text)).GetAtoms():needed[(a.GetAtomicNum(),a.GetIsotope())]+=1
 deficit=needed-available
 if deficit:
  values=[dict(element=Chem.GetPeriodicTable().GetElementSymbol(z),isotope=isotope,count=count) for (z,isotope),count in sorted(deficit.items())]
  note=tr('Für die allgemeine Suche fehlen im vorgegebenen Eduktinventar: ','For the general search, the given inventory of starting materials lacks: ')+', '.join(str(v['count'])+' × '+(str(v['isotope']) if v['isotope'] else '')+v['element'] for v in values)+tr('. Zusätzliche Reaktionspartner oder Produktfaktoren prüfen. Geprüfte Ergänzungsvorschläge werden weiterhin separat bewertet.','. Check additional reaction partners or product factors. Checked suggestions for additions are still assessed separately.')
  return dict(source='.'.join(left),targets=targets,conditions=conditions,state=None,description=None,inventoryDeficits=values,note=note)
 if before.GetNumAtoms()>100:return dict(source='.'.join(left),targets=targets,conditions=conditions,state=None,description=None,note=tr('Allgemeine Elektronensuche bis 100 Atome einschließlich H; vorhandene Vorlagen werden weiter geprüft.','General electron search up to 100 atoms including H; existing templates continue to be checked.'))
 return dict(source='.'.join(left),targets=targets,conditions=conditions,state=Chem.MolToSmiles(before,allHsExplicit=True),description=dict(ep.problem(before,targets,conditions),declaredCatalysts=[dict(id=r.get('id'),name=r.get('name',''),smiles=_identity(core.from_graph(r['graph'])),mustRegenerate=True) for r in rows if r.get('role')=='catalyst']))

def compile_result(core,req):
 before=_parse(req['state']);compiled=ep.compile_proposal(core,before,req['proposal'],req['targets'])
 if compiled.get('accepted'):
  for f in compiled['preview']['steps']:
   cert=f['electronValidation'];old,new=[_parse(cert['states'][s]) for s in ('before','after')]
   issues=plausibility_issues(old,new,[(tuple(o['source']),tuple(o['sink']),o['electrons']) for o in cert['operations']])
   if issues:raise ValueError(tr('Chemische Plausibilitätsprüfung: ','Chemical plausibility check: ')+' '.join(issues))
  compiled['preview']['displayNet']=net_equation(core,compiled['preview'])
  compiled['catalystChecks']=catalyst_report(core,compiled['preview'],req.get('items',[]))
  compiled['assessmentSteps']=[step_description(f) for f in compiled['preview']['steps']]
 return compiled

def next_moves(core,req):
 before=_parse(req['state']);targets=req['targets'];start=time.monotonic();atoms=list(before.GetAtoms());maps={a.GetIdx():a.GetAtomMapNum() for a in atoms};values=ep._state(before)[2]
 if len(atoms)>100:raise ValueError(tr('Für die allgemeine Suche bis 100 Atome verwenden.','For the general search, use up to 100 atoms.'))
 fp=rdFingerprintGenerator.GetMorganGenerator(radius=2,fpSize=1024);goal=[fp.GetFingerprint(Chem.MolFromSmiles(s)) for s in targets]
 def distance(m):
  fragments=Chem.GetMolFrags(m,asMols=True);fps=[fp.GetFingerprint(Chem.RemoveHs(p)) for p in fragments]
  return sum(1-max(DataStructs.TanimotoSimilarity(g,f) for f in fps) for g in goal)
 original_distance=distance(before);result=[];seen=set();donors=[a for a in atoms if a.GetAtomicNum() in (6,7,8,9,15,16,17,35,53) and values[('atom',a.GetAtomMapNum())]>=2 and a.GetFormalCharge()<=0]
 candidates=[]
 for bond in before.GetBonds():
  a,b=bond.GetBeginAtom(),bond.GetEndAtom();ma,mb=maps[a.GetIdx()],maps[b.GetIdx()]
  for receiver in (ma,mb):candidates.append(('heterolysis',[dict(source=[ma,mb],sink=[receiver],electrons=2)]))
  if req.get('radical') and bond.GetBondType()==Chem.BondType.SINGLE:candidates.append(('homolysis',[dict(source=[ma,mb],sink=[ma],electrons=1),dict(source=[ma,mb],sink=[mb],electrons=1)]))
  for center,leaving in ((a,b),(b,a)):
   if center.GetAtomicNum() not in (1,6,7,15,16):continue
   # Retain heteroatom-bound proton transfer. Carbon-H deprotonation is not
   # exhaustively explored by this bounded operator set.
   if center.GetAtomicNum()==1 and leaving.GetAtomicNum()==6:continue
   for donor in donors:
    if donor.GetIdx() in (center.GetIdx(),leaving.GetIdx()) or before.GetBondBetweenAtoms(center.GetIdx(),donor.GetIdx()):continue
    d,c,l=maps[donor.GetIdx()],maps[center.GetIdx()],maps[leaving.GetIdx()]
    candidates.append(('proton-transfer' if center.GetAtomicNum()==1 else 'coupled-attack',[dict(source=[d],sink=[d,c],electrons=2),dict(source=[c,l],sink=[l],electrons=2)]))
 for kind,moves in candidates:
  if time.monotonic()-start>8:break
  try:
   after,decoded,cert=ep.execute(before,moves)
   if plausibility_issues(before,after,decoded):continue
   if any(abs(a.GetFormalCharge())>2 for a in after.GetAtoms()):continue
   identity=_identity(after)
   if identity in seen:continue
   seen.add(identity);score=distance(after);charge=sum(abs(a.GetFormalCharge()) for a in after.GetAtoms())
   reached=not(collections.Counter(targets)-collections.Counter(_identity(p) for p in Chem.GetMolFrags(after,asMols=True)))
   result.append(dict(id=hashlib.sha256(json.dumps(moves,sort_keys=True).encode()).hexdigest()[:12],kind=kind,moves=moves,after=identity,state=Chem.MolToSmiles(after,allHsExplicit=True),distance=score,charge=charge,reached=reached))
  except Exception:continue
 result.sort(key=lambda r:(not r['reached'],r['distance'],r['charge']))
 selected=result[:8]
 for r in [r for r in result if r['kind']=='proton-transfer'][:8]+[r for r in result if r['kind']=='homolysis'][:4]:
  if r not in selected:selected.append(r)
 return dict(polarity=ep.problem(before,targets,'')['atoms'],candidates=selected[:20],generated=len(result),originalDistance=original_distance,note=tr('Begrenzte allgemeine Operatoren; keine vollständige Suche aller organischen Reaktionen.','Limited general operators; not a complete search of all organic reactions.'))
