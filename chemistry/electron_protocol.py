"""Execute bounded, schema-validated electron operations for the reaction assistant.

No reaction names or family templates are used by the executor. Formal
validity does not establish chemical plausibility or experimental proof.
"""
import collections
from i18n import tr
import json
from jsonschema import Draft202012Validator
from rdkit import Chem
from electron_steps import _state, validate
from mechanism_frames import frame, preview


SCHEMA={
 'type':'object','additionalProperties':False,
 'properties':{
  'status':{'type':'string','enum':['proposal','needs_conditions','unsupported']},
  'notes':{'type':'array','maxItems':6,'items':{'type':'string'}},
  'steps':{'type':'array','maxItems':12,'items':{
   'type':'object','additionalProperties':False,
   'properties':{
    'label':{'type':'string'},
    'moves':{'type':'array','minItems':1,'maxItems':12,'items':{
     'type':'object','additionalProperties':False,
     'properties':{
      'source':{'description':'Origin: [id] for nonbonding electrons, [id,id] for bond electrons.','type':'array','minItems':1,'maxItems':2,'items':{'type':'integer','minimum':1}},
      'sink':{'type':'array','minItems':1,'maxItems':2,'items':{'type':'integer','minimum':1}},
      'electrons':{'description':'1 = single-barbed fishhook, 2 = electron-pair arrow. Must match the actual electron process.','type':'integer','enum':[1,2]}},
     'required':['source','sink','electrons']}}},
   'required':['label','moves']}}},
 'required':['status','notes','steps']}


CONTEXT='''You propose elementary organic electron-pushing steps. Return only the requested JSON, no code or drawing coordinates. This is a candidate, not a proven experimental mechanism.
Atoms have stable IDs including every H. A site is [atomID] for NONBONDING electrons or [atomID,atomID] for a bond. All moves within one step are simultaneous. Use electrons=2 for electron pairs or 1 for fishhooks. Sink must be the actual electron-holding site, e.g. a FORMING bond, not merely the label of the attacked atom. Never create atoms, delete atoms, renumber atoms, or change isotope identities. Keep unused components in the state. No extra undeclared reagents.
General context:
- Proton transfer: base lone pair to a new base-H bond; acid-H bond electrons to the conjugate base atom.
- A primary alcohol becomes a useful SN2 substrate after OH protonation. Neutral OH is a poor leaving group. Ordinary primary carbocations are unfavorable.
- SN2 bond formation and leaving-bond cleavage are simultaneous in ONE step. Tertiary centers do not undergo ordinary SN2. Preserve a declared stereochemical requirement or decline it.
- Acidic and radical HX addition are distinct. Ordinary ionic addition favors the more stabilized carbocation; anti-Markovnikov HBr usually requires radical initiation. Do not invent a primary-carbocation pathway solely to force the target.
- A tetrahedral intermediate precedes elimination in standard acyl substitution. Do not exceed carbon's octet.
- Homolysis under light uses two single-electron arrows. A radical H abstraction or radical halogen transfer needs all coupled fishhooks, not a two-electron substitution arrow.
- A strong acid present in a mixture is not automatically a stoichiometrically consumed substrate. Preserve it unless explicit steps change and regenerate it. Sulfuric acid can also cause oxidation/dehydration side reactions; conditions matter.
- A balanced path is not proof of feasibility, selectivity, spin or kinetics. If information is missing, return needs_conditions instead of fabricating.
Do not return a step containing only a zero change. Labels and notes must be brief. The final state must contain each specified target species, with only balanced remaining species. Prefer the shortest plausible elementary path. Respect the specified conditions.'''


def initial(smiles):
 m=Chem.MolFromSmiles(smiles)
 if m is None:raise ValueError('Invalid input')
 m=Chem.AddHs(m)
 for i,a in enumerate(m.GetAtoms()):a.SetAtomMapNum(i+1)
 return m


def site(value,atoms):
 if not isinstance(value,list) or len(value) not in (1,2) or any(type(n) is not int or n not in atoms for n in value) or len(set(value))!=len(value):
  raise ValueError('Unknown or malformed atom ID')
 return ('atom',value[0]) if len(value)==1 else ('bond',*sorted(value))


def execute(before,moves):
 if not isinstance(moves,list) or not 1<=len(moves)<=12:raise ValueError('Invalid move count')
 base,atoms,old=_state(before)
 new=old.copy();outgoing=collections.Counter();decoded=[]
 for move in moves:
  if set(move)!= {'source','sink','electrons'}:raise ValueError('Unexpected operation fields')
  donor,sink=site(move['source'],atoms),site(move['sink'],atoms);amount=move['electrons']
  if type(amount) is not int or amount not in (1,2) or donor==sink:raise ValueError('Invalid electron move')
  outgoing[donor]+=amount
  if outgoing[donor]>old[donor]:raise ValueError('Not enough electrons at the source')
  new[donor]-=amount;new[sink]+=amount;decoded.append((donor,sink,amount))
 if any(v<0 for v in new.values()) or new==old:raise ValueError('Negative or unchanged electron state')
 rw=Chem.RWMol(base);indices={a.GetAtomMapNum():a.GetIdx() for a in rw.GetAtoms()}
 touched={n for op in decoded for ref in op[:2] for n in ref[1:]}
 # Explicit stereochemical handling is a separate future module; never pretend
 # that retaining the old tag alone implements SN2 inversion or E/Z selection.
 if any(a.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED for a in rw.GetAtoms()) or any(b.GetStereo()!=Chem.BondStereo.STEREONONE for b in rw.GetBonds()):
  raise ValueError(tr('Für festgelegte Stereochemie stehen in diesem Suchzweig keine geprüften Umwandlungsregeln zur Verfügung. Die Struktur wird nicht stillschweigend geändert.','No checked conversion rules are available for defined stereochemistry in this search branch. The structure is not changed silently.'))
 for b in list(rw.GetBonds()):rw.RemoveBond(b.GetBeginAtomIdx(),b.GetEndAtomIdx())
 orders={2:Chem.BondType.SINGLE,4:Chem.BondType.DOUBLE,6:Chem.BondType.TRIPLE}
 valence=collections.Counter()
 for ref,value in new.items():
  if ref[0]!='bond' or value==0:continue
  if value not in orders:raise ValueError('Fractional or unsupported bond occupancy')
  _,a,b=ref;rw.AddBond(indices[a],indices[b],orders[value]);valence[a]+=value//2;valence[b]+=value//2
 table=Chem.GetPeriodicTable()
 for a in rw.GetAtoms():
  n=a.GetAtomMapNum();nb=new[('atom',n)]
  a.SetFormalCharge(table.GetNOuterElecs(a.GetAtomicNum())-valence[n]-nb)
  a.SetNumRadicalElectrons(nb%2);a.SetNoImplicit(True);a.SetIsAromatic(False)
 after=rw.GetMol();Chem.SanitizeMol(after)
 certificate=validate(Chem.Mol(before),Chem.Mol(after),decoded)
 return after,decoded,certificate


def identity(m):
 m=Chem.Mol(m)
 for a in m.GetAtoms():a.SetAtomMapNum(0)
 return Chem.MolToSmiles(Chem.RemoveHs(m),isomericSmiles=True)


def compile_proposal(core,before,proposal,targets):
 errors=list(Draft202012Validator(SCHEMA).iter_errors(proposal))
 if errors:raise ValueError(tr('Die Modellantwort verletzt das Elektronenformat: ','The model answer violates the electron format: ')+errors[0].message[:220])
 if any(len(n)>1500 for n in proposal['notes']):raise ValueError(tr('Modellhinweise sind zu lang.','Model notes are too long.'))
 if proposal['status']!='proposal':
  if proposal['steps']:raise ValueError('A non-proposal cannot contain executable steps')
  return dict(status=proposal['status'],notes=proposal['notes'],accepted=False)
 if not 1<=len(proposal['steps'])<=12:raise ValueError('Invalid proposal length')
 current=Chem.Mol(before);frames=[]
 for i,step in enumerate(proposal['steps']):
  after,moves,cert=execute(current,step['moves'])
  # The existing renderer anchors to OLD atoms/bonds. A newly forming bond
  # is an explicit electron sink in the protocol but has no old drawing ID.
  # Translate only its drawing anchor; frame() revalidates the arrow semantics.
  indices={a.GetAtomMapNum():a.GetIdx() for a in current.GetAtoms()};drawing=[]
  for donor,sink,amount in moves:
   start=('electron',donor[1]) if donor[0]=='atom' and amount==2 else donor
   end=sink
   if sink[0]=='bond' and current.GetBondBetweenAtoms(indices[sink[1]],indices[sink[2]]) is None:
    end=('atom',next(n for n in sink[1:] if (n!=donor[1] if donor[0]=='atom' else n in donor[1:])))
   drawing.append((start,end,amount))
  frames.append(frame(core,current,after,drawing,step['label'],i));current=after
 final=collections.Counter(identity(m) for m in Chem.GetMolFrags(current,asMols=True))
 required=collections.Counter(identity(Chem.MolFromSmiles(s)) for s in targets)
 if required-final:raise ValueError('The executable path does not reach the complete target')
 data=preview(frames,tr('KI-Vorschlag mit geprüften Elektronenoperationen','AI suggestion with checked electron operations'),'ai-electron-path',proposal['notes']+['Formal validity only; no energy, spin or experimental proof.'])
 data['sources']=frames[0]['sources'];data['products']=frames[-1]['products']
 return dict(status='formal-only',accepted=True,steps=len(frames),products=dict(final),preview=data)


def problem(m,targets,conditions):
 _,_,values=_state(m)
 import partial_charges
 partial=partial_charges.mapped(m)
 target_graphs=[]
 for number,text in enumerate(targets):
  target=Chem.MolFromSmiles(text)
  if target is None:raise ValueError('Target could not be parsed')
  target_graphs.append(dict(canonicalSmiles=identity(target),
   atoms=[dict(targetLocalId=a.GetIdx(),element=a.GetSymbol(),charge=a.GetFormalCharge(),hydrogens=a.GetTotalNumHs()) for a in target.GetAtoms()],
   bonds=[dict(atoms=[b.GetBeginAtomIdx(),b.GetEndAtomIdx()],order=b.GetBondTypeAsDouble()) for b in target.GetBonds()]))
 return dict(fragments=[dict(machineParsedSmiles=identity(p),atomIds=[a.GetAtomMapNum() for a in p.GetAtoms()],charge=Chem.GetFormalCharge(p)) for p in Chem.GetMolFrags(m,asMols=True)],
             atoms=[dict(id=a.GetAtomMapNum(),element=a.GetSymbol(),charge=a.GetFormalCharge(),partialCharge=partial.get(a.GetAtomMapNum()),nonbonding=values[('atom',a.GetAtomMapNum())]) for a in m.GetAtoms()],
             bonds=[dict(atoms=[b.GetBeginAtom().GetAtomMapNum(),b.GetEndAtom().GetAtomMapNum()],order=int(b.GetBondTypeAsDouble())) for b in m.GetBonds()],
             targets=targets,targetGraphs=target_graphs,
             targetNotation='Target connectivity is fully specified and machine parsed. Target-local IDs are not initial-state IDs. Use only initial-state IDs in electron moves.',conditions=conditions)
