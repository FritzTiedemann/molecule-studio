"""Integrates the published FlowER model with independently validated drawings."""
import sys,pathlib,subprocess,os,json,collections,hashlib
from i18n import tr
from rdkit import Chem
from scipy.optimize import linear_sum_assignment
import numpy as np
from runtime_support import RUNTIME, ML_RUNTIME, ML_MISSING
from mechanism_frames import frame,preview

def electron_moves(before,after):
 def sites(m):
  table=Chem.GetPeriodicTable();out={}
  for a in m.GetAtoms():
   n=a.GetAtomMapNum();out[('atom',n)]=table.GetNOuterElecs(a.GetAtomicNum())-a.GetFormalCharge()-sum(b.GetBondTypeAsDouble() for b in a.GetBonds())
  for b in m.GetBonds():out[('bond',*sorted([b.GetBeginAtom().GetAtomMapNum(),b.GetEndAtom().GetAtomMapNum()]))]=2*b.GetBondTypeAsDouble()
  return out
 old,new=sites(before),sites(after);donors=[];sinks=[]
 for site in set(old)|set(new):
  d=new.get(site,0)-old.get(site,0)
  if abs(d-round(d))>1e-5:raise ValueError(tr('Delokalisierte Elektronenbewegung nicht eindeutig in Einzelpfeile zerlegbar.','Delocalised electron movement cannot be split uniquely into single arrows.'))
  (sinks if d>0 else donors).extend([site]*abs(round(d)))
 if len(donors)!=len(sinks) or len(donors)>24:raise ValueError(tr('Elektronenbilanz des Modellschritts ist nicht darstellbar.','The electron balance of the model step cannot be shown.'))
 if not donors:return []
 cost=np.full((len(donors),len(sinks)),1000.)
 for i,a in enumerate(donors):
  for j,b in enumerate(sinks):
   if set(a[1:])&set(b[1:]):cost[i,j]=0 if a[0]!=b[0] else 1
 rows,cols=linear_sum_assignment(cost)
 if any(cost[i,j]>=1000 for i,j in zip(rows,cols)):raise ValueError(tr('Elektronenpfad benötigt zusätzliche Zwischenstufen; keine direkten Pfeile erfunden.','The electron path needs additional intermediates; no direct arrows were invented.'))
 counts=collections.Counter((donors[i],sinks[j]) for i,j in zip(rows,cols));moves=[]
 old_bonds=set(site for site in old if site[0]=='bond')
 for (source,sink),count in counts.items():
  start=('electron',source[1]) if source[0]=='atom' else source
  if sink[0]=='atom':end=sink
  elif sink in old_bonds:end=sink
  elif source[0]=='atom':end=('atom',next(n for n in sink[1:] if n!=source[1]))
  else:end=('atom',next(n for n in sink[1:] if n in source[1:]))
  while count:
   amount=2 if count>=2 else 1;moves.append((start,end,amount));count-=amount
 return moves

def explore(core,req):
 items=req.get('items',[]);left=[r for r in items if r.get('role') in ('reactant','reagent')];right=[r for r in items if r.get('role')=='product']
 if not left or not right:raise ValueError(tr('Edukte und Produkte zuerst mit dem Reaktionspfeil verbinden.','Connect starting materials and products with the reaction arrow first.'))
 def molecules(rows):
  values=[]
  for r in rows:
   check=core.validate_graph(r['graph'])
   if not check.get('valid') or check.get('empty'):raise ValueError(tr('Die Struktur ','Complete the structure ')+r.get('name',tr('Molekül','Molecule'))+tr(' zuerst vervollständigen.',' first.'))
   factor=float(r.get('coefficient',1))
   if not factor.is_integer() or not 1<=factor<=6:raise ValueError(tr('Ganzzahlige Faktoren zwischen 1 und 6 verwenden.','Use whole-number factors between 1 and 6.'))
   m=core.from_graph(r['graph'])
   for a in m.GetAtoms():a.SetAtomMapNum(0)
   values.extend([Chem.MolToSmiles(m,isomericSmiles=True)]*int(factor))
  return values
 source='.'.join(molecules(left));products=[]
 for text in molecules(right):products.extend(text.split('.'))
 request=dict(engineVersion=2,reactants=source,products=products,samples=16,depth=8 if req.get('thorough') else 5,seconds=175 if req.get('thorough') else 85)
 model=ML_RUNTIME/'prediction-model/weights.pt'
 if not model.exists():raise ValueError(ML_MISSING)
 key=hashlib.sha256(json.dumps(request,sort_keys=True).encode()).hexdigest();cache=pathlib.Path(os.environ.get('MOLECULE_STUDIO_CACHE',str(pathlib.Path.home()/'AppData/Local/MoleculeStudio/cache')))/'reaction-model-v2';cache.mkdir(parents=True,exist_ok=True);file=cache/(key+'.json')
 if file.exists():raw=json.loads(file.read_text(encoding='utf-8'))
 else:
  result=subprocess.run([sys.executable,str(pathlib.Path(__file__).with_name('flower_worker.py'))],input=json.dumps(request),text=True,encoding='utf-8',capture_output=True,timeout=230,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  try:payload=json.loads(result.stdout)
  except Exception:raise ValueError(tr('Die lokale Modelllaufzeit lieferte kein Ergebnis: ','The local model runtime returned no result: ')+result.stderr[-1000:])
  if not payload.get('ok'):raise ValueError(payload.get('error',tr('Modellsuche fehlgeschlagen.','Model search failed.')))
  raw=payload['result'];file.write_text(json.dumps(raw),encoding='utf-8')
 candidates=[];rejected=[];parser=Chem.SmilesParserParams();parser.removeHs=False
 for i,path in enumerate(raw['paths']):
  try:
   frames=[]
   for j,step in enumerate(path['steps']):
    before=Chem.MolFromSmiles(step['before'],parser);after=Chem.MolFromSmiles(step['after'],parser)
    moves=electron_moves(before,after)
    frames.append(frame(core,before,after,moves,tr('Modellschritt ','Model step ')+str(j+1),j))
   data=preview(frames,tr('FlowER · Weg ','FlowER · route ')+str(i+1),'flower',[raw['note'],tr('Elektronenpfeile sind eine formale Zerlegung der vorhergesagten Elektronenumverteilung; keine experimentell bestätigte Schrittfolge.','Electron arrows are a formal decomposition of the predicted electron redistribution; not an experimentally confirmed sequence of steps.')])
   candidates.append(dict(id='flower-'+str(i),label=data['label'],mode='mechanism',exact=path['exact'],preview=data,conditions=tr('Bedingungen durch das Modell nicht festgelegt','Conditions not determined by the model'),missingProducts=[dict(formula=core.information(Chem.MolFromSmiles(s))['formula'],smiles=s,count=1) for s in path['missingProducts']],missingReactants=[],unusedInputs=[],source=raw['model']))
  except Exception as e:rejected.append(str(e))
 return dict(candidates=candidates,model=raw['model'],seconds=raw['seconds'],device=raw['device'],outcomes=raw['outcomes'],rejected=rejected,note=raw['note'],summary=tr('Modellwege zum gezeichneten Ziel gefunden.','Model routes to the drawn target found.') if candidates else tr('Die Modellsuche hat keinen vollständig darstellbaren Weg zum gezeichneten Ziel gefunden. Andere Bedingungen oder ergänzende Reagenzien können erforderlich sein.','The model search found no fully displayable route to the drawn target. Other conditions or additional reagents may be needed.'))
