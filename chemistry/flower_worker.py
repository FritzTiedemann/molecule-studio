"""Small-batch local FlowER inference; no server and no structure upload.

Uses the published MIT checkpoint with a fixed architecture. Only tensor weights
are loaded. Atom/bond and electron changes must survive independent validation.
"""
import pathlib,sys,os,json,time,types,collections
from i18n import tr
ROOT=pathlib.Path(__file__).resolve().parent
RUNTIME=pathlib.Path(os.environ.get('MOLECULE_STUDIO_RUNTIME_ROOT',str(ROOT.parent/'runtime')))
_ML=os.environ.get('MOLECULE_STUDIO_ML_ROOT');ML_RUNTIME=pathlib.Path(_ML) if _ML and pathlib.Path(_ML).is_dir() else RUNTIME
sys.path.insert(0,str(ML_RUNTIME/'prediction'))
sys.path.insert(0,str(ROOT/'flower'))
import numpy as np
import torch
from rdkit import Chem,RDLogger,DataStructs
from rdkit.Chem import AllChem
from electron_steps import validate as validate_electrons
from model_analysis import electron_moves
from torchdiffeq import odeint
from model.attn_encoder import AttnEncoderXL
from model.flow_matching import ConditionalFlowMatcher
from utils.data_utils import get_BE_matrix,smi2vocabid,BEmatrix_to_mol,ps
from utils.rounding import saferound_tensor
RDLogger.DisableLog('rdApp.*')

def clean(m):
 m=Chem.Mol(m)
 for a in m.GetAtoms():a.SetAtomMapNum(0)
 return Chem.MolToSmiles(Chem.RemoveHs(m),isomericSmiles=True)

def predict(req):
 start=time.monotonic();torch.set_num_threads(min(8,os.cpu_count() or 2));torch.manual_seed(42)
 device=torch.device('cpu')
 args=types.SimpleNamespace(device=device,emb_dim=256,enc_num_layers=12,post_processing_layers=1,enc_heads=32,enc_filter_size=2048,dropout=0.,attn_dropout=0.,rel_pos='emb_only',shared_attention_layer=0,rbf_low=0,rbf_high=12.,rbf_gap=.1,sigma=.15)
 model=AttnEncoderXL(args)
 model.load_state_dict(torch.load(ML_RUNTIME/'prediction-model/weights.pt',map_location=device,weights_only=True));model.eval()
 flow=ConditionalFlowMatcher(args)
 source=Chem.AddHs(Chem.MolFromSmiles(req['reactants']))
 if source is None:raise ValueError(tr('Ungültige Modell-Edukte.','Invalid model starting materials.'))
 if source.GetNumAtoms()>100:raise ValueError(tr('Die lokale Modellsuche unterstützt bis zu 100 Atome einschließlich H. Einen einzelnen Reaktionsschritt wählen.','The local model search supports up to 100 atoms including H. Choose a single reaction step.'))
 if any(a.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED or a.GetIsotope() for a in source.GetAtoms()) or any(b.GetStereo()!=Chem.BondStereo.STEREONONE for b in source.GetBonds()):raise ValueError(tr('FlowER wird für festgelegte Stereo-/Isotopenstrukturen nicht als exakter Mechanismus verwendet. Die geprüften lokalen Regeln bleiben verfügbar.','FlowER is not used as an exact mechanism for structures with defined stereochemistry or isotopes. The checked local rules remain available.'))
 for i,a in enumerate(source.GetAtoms()):a.SetAtomMapNum(i+1)
 root=Chem.MolToSmiles(source,allHsExplicit=True)
 target=collections.Counter(req.get('products',[]));visited={clean(source)};frontier=[(root,[],1.)];paths=[];outcomes=[];samples=max(4,min(16,int(req.get('samples',8))));depth=max(1,min(8,int(req.get('depth',4))));budget=max(10,min(180,int(req.get('seconds',90))))
 target_mols=[Chem.MolFromSmiles(s) for s in target];target_mols=[m for m in target_mols if m is not None]
 target_fps=[(AllChem.GetMorganFingerprintAsBitVect(m,2,nBits=2048),max(1,m.GetNumHeavyAtoms())) for m in target_mols]
 def target_distance(product):
  fps=[AllChem.GetMorganFingerprintAsBitVect(m,2,nBits=2048) for m in Chem.GetMolFrags(product,asMols=True)]
  return sum(weight*(1-max(DataStructs.TanimotoSimilarity(fp,q) for q in fps)) for fp,weight in target_fps)/max(1,sum(w for _,w in target_fps))
 initial_charge=Chem.GetFormalCharge(source);initial_elements=collections.Counter((a.GetAtomicNum(),a.GetIsotope()) for a in source.GetAtoms())
 evaluations=0;invalid=0;reasons=collections.Counter()
 for level in range(depth):
  next_front=[]
  for smi,path,prob in frontier[:5]:
   if time.monotonic()-start>budget:break
   m=Chem.MolFromSmiles(smi,ps);x=torch.tensor(get_BE_matrix(smi),dtype=torch.float32)[None];tokens,n=smi2vocabid(smi);y=torch.tensor(tokens,dtype=torch.long)[None].repeat(samples,1);length=torch.tensor([n]*samples);initial=flow.sample_be_matrix(x.repeat(samples,1,1));evaluations+=1
   with torch.inference_mode():
    def velocity(t,v):
     if time.monotonic()-start>budget:raise TimeoutError(tr('Suchbudget erreicht','Search budget reached'))
     return model(y,length,v,t)
    try:trajectory=odeint(velocity,initial,torch.tensor([0.,1.]),atol=1e-4,rtol=1e-4,method='dopri5',options={'max_num_steps':500})[-1]
    except TimeoutError:break
   unique={}
   for raw in trajectory:
    try:
     rounded=saferound_tensor(raw,places=0,strategy='difference').numpy()
     if abs(rounded.sum()-x.numpy().sum())>.01:raise ValueError('electron conservation')
     product=BEmatrix_to_mol(m,rounded).GetMol()
     for a in product.GetAtoms():a.SetNumRadicalElectrons(0)
     product.UpdatePropertyCache(strict=True);Chem.SanitizeMol(product)
     if Chem.GetFormalCharge(product)!=initial_charge or collections.Counter((a.GetAtomicNum(),a.GetIsotope()) for a in product.GetAtoms())!=initial_elements:raise ValueError('mass or charge')
     if any(abs(a.GetFormalCharge())>2 or a.GetNumRadicalElectrons()>1 for a in product.GetAtoms()):raise ValueError('extreme intermediate')
     signature=clean(product)
     if signature==clean(m):continue
     validate_electrons(m,product,electron_moves(m,product))
     if signature not in unique:unique[signature]=[product,rounded,0]
     unique[signature][2]+=1
    except Exception as error:invalid+=1;reasons[str(error)]+=1
   for signature,(product,matrix,count) in sorted(unique.items(),key=lambda p:(target_distance(p[1][0]),-p[1][2]))[:5]:
    step=dict(before=smi,after=Chem.MolToSmiles(product,allHsExplicit=True),beforeMatrix=x[0].tolist(),afterMatrix=matrix.tolist(),sampleCount=count,samples=samples)
    route=path+[step];score=prob*count/samples;parts=collections.Counter(clean(p) for p in Chem.GetMolFrags(product,asMols=True))
    reached=bool(target) and not(target-parts)
    if reached:paths.append(dict(steps=route,score=score,exact=parts==target,missingProducts=list((parts-target).elements())))
    outcomes.append(dict(smiles=signature,depth=level+1,score=score,reachedTarget=reached))
    if signature not in visited and not reached:visited.add(signature);next_front.append((step['after'],route,score,target_distance(product)))
  if paths or time.monotonic()-start>budget:break
  frontier=[p[:3] for p in sorted(next_front,key=lambda p:(p[3],-p[2]))[:5]]
  if not frontier:break
 return dict(paths=sorted(paths,key=lambda p:-p['score'])[:3],outcomes=sorted(outcomes,key=lambda p:(not p['reachedTarget'],-p['score']))[:12],evaluations=evaluations,invalidSamples=invalid,invalidReasons=dict(reasons),seconds=round(time.monotonic()-start,2),device='CPU',model=tr('FlowER · Zielsuche v2 · Modell 2026-05-29','FlowER · target search v2 · model 2026-05-29'),note=tr('Neuronale Hypothesen. Häufigkeiten sind keine kalibrierten Wahrscheinlichkeiten. Keine Vorhersage von Ausbeute, Bedingungen oder gesicherter Stereochemie. Nur Wege zum gezeichneten Ziel werden als Mechanismus angeboten.','Neural hypotheses. Frequencies are not calibrated probabilities. No prediction of yield, conditions or reliable stereochemistry. Only routes to the drawn target are offered as a mechanism.'))

if __name__=='__main__':
 try:print(json.dumps({'ok':True,'result':predict(json.load(sys.stdin))},allow_nan=False))
 except Exception as e:print(json.dumps({'ok':False,'error':str(e)}))
