"""Independent validation and drawing adapters for explicit mechanism steps."""
import collections
from i18n import tr
from rdkit import Chem
from mechanisms import inventory
from electron_steps import visible_part

def frame(core,before,after,moves,label,index=0):
 if inventory(before)!=inventory(after) or Chem.GetFormalCharge(before)!=Chem.GetFormalCharge(after):raise ValueError(tr('Zwischenstufe verletzt Atom- oder Ladungsbilanz.','The intermediate violates the atom or charge balance.'))
 from electron_steps import validate
 electron_check=validate(before,after,moves)
 before=Chem.Mol(before);after=Chem.Mol(after)
 # Keep participating hydrogens visible but contract all others.
 participating={n for move in moves for ref in move[:2] for n in ref[1:]}
 for molecule in (before,after):
  for a in molecule.GetAtoms():
   if a.GetAtomicNum()==1 and a.GetAtomMapNum() not in participating:a.SetAtomMapNum(0)
 sources=[visible_part(core,m,{},f's{index}_{i}',participating) for i,m in enumerate(Chem.GetMolFrags(before,asMols=True))]
 products=[visible_part(core,m,{},f'p{index}_{i}',participating) for i,m in enumerate(Chem.GetMolFrags(after,asMols=True))]
 import partial_charges
 for row in sources+products:
  try:
   row['graph'].setdefault('presentation',{})['partialCharges']=partial_charges.drawing_policy(core,row['graph'])
  except ValueError:pass
 for role,rows in [('reactant',sources),('product',products)]:
  for row in rows:row.update(role=role,roleMode='manual',name=row['formula'])
 def ref(value):
  kind,*numbers=value
  result={'bond':'b_'+'_'.join(sorted('a'+str(n) for n in numbers))} if kind=='bond' else {'atom':'a'+str(numbers[0])}
  if kind=='electron':result['electron']=True
  owners=[r['id'] for r in sources if any(a['id']==result.get('atom') for a in r['graph']['atoms']) or any(b['id']==result.get('bond') for b in r['graph']['bonds'])]
  if len(owners)!=1:raise ValueError(tr('Elektronenpfeil hat keinen eindeutigen Anker in der Ausgangsstufe.','The electron arrow has no clear anchor in the starting stage.'))
  owner=next(r for r in sources if r['id']==owners[0])
  if result.get('atom') and any(a['id']==result['atom'] and a.get('radicals') for a in owner['graph']['atoms']):result['radical']=True;result.pop('electron',None)
  return dict(result,objectId=owners[0])
 flows=[dict(start=ref(a),end=ref(b),electrons=e) for a,b,e in moves]
 # Two fishhooks for radical recombination meet at the forming bond rather
 # than pointing through the partner's element label.
 for flow in flows:
  a,b=flow['start'],flow['end']
  if flow['electrons']==1 and a.get('radical') and b.get('radical') and a.get('atom') and b.get('atom'):
   if any(any({edge['a'],edge['b']}=={a['atom'],b['atom']} for edge in row['graph']['bonds']) for row in products):
    flow['end']=dict(objectId=b['objectId'],clearance=8,between=[dict(objectId=a['objectId'],atom=a['atom'],radical=True),dict(objectId=b['objectId'],atom=b['atom'],radical=True)])
 if not core.check_reaction(sources+products)['balanced']:raise ValueError(tr('Unabhängige Zwischenstufenbilanz fehlgeschlagen.','Independent balance of the intermediate failed.'))
 return dict(label=label,sources=sources,products=products,flows=flows,index=index,valid=True,balanced=True,electronValidation=electron_check)

def preview(frames,label,kind,notes,conditions=''):
 return dict(kind=kind,label=label,mode='mechanism',steps=frames,sources=frames[0]['sources'],products=frames[-1]['products'],flows=frames[0]['flows'],reactiveMaps=[],valid=True,balanced=True,local=True,proposal=True,notes=notes,conditions=conditions,catalogVersion=3,electronVerified=all(f.get('electronValidation',{}).get('valid') for f in frames))
