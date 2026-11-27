"""Convert only losslessly representable Octet templates; retain audit of exclusions."""
import sys,json,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'chemistry'))
import chemistry as core
from rdkit import Chem
from rdkit.Chem import rdMolDescriptors
source=root/'research/octet/Octet-Draw-934719abf213e0a8c9725256338bcbc0f305cab6/src/library.json'
categories={'Amino acids':'Aminosäuren','Sugars':'Zucker','Hexoses':'Hexosen','Nucleobases':'Nucleobasen','Stereocentres':'Stereozentren','Conformers':'Konformationen','Cycloalkanes':'Cycloalkane','Aromatics':'Aromaten','Bicyclics':'Bicyclen','Heterocycles':'Heterocyclen','Functional groups':'Funktionelle Gruppen','Ligands':'Liganden'}
accepted=[];excluded=[]
for group in json.loads(source.read_text(encoding='utf8')):
 if group['name']=='Lab':continue
 for item in group['items']:
  try:
   if 'mol' in item:raise ValueError('Erweiterte Perspektiv-, Gruppen- oder Metallnotation benötigt separaten Datenabgleich.')
   if any(len(a)>4 and a[4] for a in item['atoms']):raise ValueError('Carben-Spinzustand benötigt explizite Modellierung.')
   graph=dict(atoms=[dict(id='a'+str(i),element=a[0],x=a[1]*40,y=-a[2]*40,charge=a[3] if len(a)>3 else 0,noImplicit=False) for i,a in enumerate(item['atoms'])],bonds=[dict(id='b'+str(i),a='a'+str(b[0]),b='a'+str(b[1]),order=b[2],style={1:'wedge',6:'hash'}.get(b[3] if len(b)>3 else 0,'plain')) for i,b in enumerate(item['bonds'])])
   mol=core.from_graph(graph)
   smiles=Chem.MolToSmiles(mol)
   if any(a.GetNumRadicalElectrons() for a in mol.GetAtoms()):raise ValueError('Offene Valenz im Quellbaustein benötigt eine explizite Ansatzregel.')
   # Preserve source wedges and positions; store verified CIP labels for display.
   for a,atom in zip(graph['atoms'],mol.GetAtoms()):
    a['displayHs']=atom.GetTotalNumHs()
    if atom.HasProp('_CIPCode'):a['cip']=atom.GetProp('_CIPCode')
   assert Chem.MolToSmiles(core.from_graph(graph))==smiles
   accepted.append(dict(name=item['name'],category=categories.get(group['name'],group['name']),also=item.get('also',''),source='Octet Draw',smiles=smiles,formula=rdMolDescriptors.CalcMolFormula(mol),graph=graph))
  except Exception as e:excluded.append(dict(name=item['name'],category=group['name'],reason=str(e)))
(root/'chemistry/data').mkdir(exist_ok=True)
(root/'chemistry/data/octet-templates.json').write_text(json.dumps(accepted,ensure_ascii=False,separators=(',',':')),encoding='utf8')
(root/'research/octet/template-audit.json').write_text(json.dumps(dict(accepted=len(accepted),excluded=excluded),ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(dict(accepted=len(accepted),excluded=len(excluded))))
