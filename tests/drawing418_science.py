import sys,json,pathlib
root=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(root/'chemistry'))
import chemistry as C
from rdkit import Chem
from rdkit.Chem import rdMolDescriptors
checks=[]
for name,smi,count in [('Benzol','c1ccccc1',1),('Pyridin','n1ccccc1',1),('Naphthalin','c1ccc2ccccc2c1',2),('Coffein','Cn1c(=O)c2c(ncn2C)n(C)c1=O',2),('Cyclohexan','C1CCCCC1',0),('Cyclohexanon','O=C1CCCCC1',0),('Cyclopentadienyl','[cH-]1cccc1',1),('Furan','c1ccoc1',1),('Cyclooctatetraen','C1=CC=CC=CC=C1',0)]:
 g=C.to_graph(Chem.MolFromSmiles(smi));before=Chem.MolToSmiles(C.from_graph(g));rings=C.run(dict(action='aromaticRings',graph=g))['rings'];assert len(rings)==count,(name,rings)
 g['presentation']=dict(aromaticDisplay='circles',aromaticCircles=rings)
 assert Chem.MolToSmiles(C.from_graph(g))==before
 checks.append(dict(name=name,rings=count,identityPreserved=True))
templates=json.loads((root/'chemistry/data/octet-templates.json').read_text(encoding='utf8'))
for t in templates:
 m=C.from_graph(t['graph']);assert Chem.MolToSmiles(m)==t['smiles'];assert rdMolDescriptors.CalcMolFormula(m)==t['formula']
 # Re-import through molfile without losing encoded stereochemistry.
 back=Chem.MolFromMolBlock(Chem.MolToMolBlock(m),removeHs=False);assert back is not None
 assert Chem.MolToSmiles(back)==Chem.MolToSmiles(m),t['name']
for name,expected in [('Alanine','S'),('Cysteine','R'),('Valine','S'),('Leucine','S')]:
 t=next(t for t in templates if t['name']==name);m=C.from_graph(t['graph']);assert expected in [a.GetProp('_CIPCode') for a in m.GetAtoms() if a.HasProp('_CIPCode')],name
out=root/'.test-data/science418';out.mkdir(exist_ok=True)
(out/'report.json').write_text(json.dumps(dict(aromaticCases=checks,templateRoundtrips=len(templates),aminoAcidStereoChecks=4),indent=2),encoding='utf8')
print(len(checks),'aromaticity/identity cases,',len(templates),'template stereo/formula roundtrips, 4 L-amino acid configurations passed')
