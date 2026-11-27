"""Coordination inventory without inferring oxidation states, spin or geometry."""
from rdkit import Chem
from i18n import tr
def inspect(core,req):
 g=req['graph'];m=core.from_graph(g);index={a['id']:i for i,a in enumerate(g['atoms'])};typed=[b for b in g['bonds'] if b.get('kind')=='coordinate'];centres=[]
 cut=Chem.RWMol(m)
 for b in typed:cut.RemoveBond(index[b['a']],index[b['b']])
 fragments=Chem.GetMolFrags(cut.GetMol(),sanitizeFrags=False);fragment_of={i:n for n,f in enumerate(fragments) for i in f}
 for atom_id in dict.fromkeys(b['b'] for b in typed):
  a=g['atoms'][index[atom_id]];incoming=[b for b in typed if b['b']==atom_id];donors=[b['a'] for b in incoming];ligands={}
  for donor in donors:ligands.setdefault(fragment_of[index[donor]],[]).append(donor)
  cn=len(donors);tag=str(m.GetAtomWithIdx(index[atom_id]).GetChiralTag());geometry={'CHI_SQUAREPLANAR':tr('Quadratisch-planare Konfiguration angegeben','Square planar configuration given'),'CHI_TRIGONALBIPYRAMIDAL':tr('Trigonal-bipyramidale Konfiguration angegeben','Trigonal bipyramidal configuration given'),'CHI_OCTAHEDRAL':tr('Oktaedrische Konfiguration angegeben','Octahedral configuration given')}.get(tag,tr('Räumliche Geometrie nicht eindeutig angegeben','Spatial geometry not given unambiguously'))
  centres.append(dict(atom=atom_id,element=a['element'],formalCharge=a.get('charge',0),coordinationNumber=cn,donorAtoms=donors,ligandCount=len(ligands),ligands=[dict(atoms=ids,denticity=len(ids)) for ids in ligands.values()],geometry=geometry,configuration=tag,hydrogens=[dict(atom=i,hydrogens=int(m.GetAtomWithIdx(index[i]).GetTotalNumHs())) for i in donors]))
 return dict(centres=centres,totalCharge=Chem.GetFormalCharge(m),note=tr('Koordinationszahl zählt gezeichnete Donoratome, Ligandenzahl zusammenhängende Donorgruppen. Formalladung ist keine automatisch bestimmte Oxidationszahl. Haptische Mehrzentrenbindungen und Spin werden nicht bestimmt.','The coordination number counts drawn donor atoms, the ligand number connected donor groups. Formal charge is not an automatically determined oxidation state. Hapticity, multicentre bonds and spin are not determined.'))
