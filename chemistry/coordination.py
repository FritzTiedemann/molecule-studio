"""Coordination inventory without inferring oxidation states, spin or geometry."""
from rdkit import Chem
from i18n import tr
# Elements that are not metals; every other element with bonds counts as a coordination centre.
NONMETALS={'H','He','B','C','N','O','F','Ne','Si','P','S','Cl','Ar','As','Se','Br','Kr','Te','I','Xe','At','Rn'}
def inspect(core,req):
 # Centres: atoms that receive a dative bond and metal atoms with bonds. The coordination number counts every bond
 # from the centre to a ligand atom, dative or drawn as an ordinary bond (audit F03: Cl-Pt bonds of cisplatin were
 # not counted, so cis-[PtCl2(NH3)2] had 2 instead of 4).
 g=req['graph'];m=core.from_graph(g);index={a['id']:i for i,a in enumerate(g['atoms'])};typed=[b for b in g['bonds'] if b.get('kind')=='coordinate'];centres=[]
 centre_ids=list(dict.fromkeys([b['b'] for b in typed]+[a['id'] for a in g['atoms'] if a.get('element') not in NONMETALS and any(index[a['id']] in (index[b['a']],index[b['b']]) for b in g['bonds'])]))
 linked=[b for b in g['bonds'] if b['a'] in centre_ids or b['b'] in centre_ids]
 cut=Chem.RWMol(m)
 for b in linked:cut.RemoveBond(index[b['a']],index[b['b']])
 fragments=Chem.GetMolFrags(cut.GetMol(),sanitizeFrags=False);fragment_of={i:n for n,f in enumerate(fragments) for i in f}
 for atom_id in centre_ids:
  a=g['atoms'][index[atom_id]];donors=list(dict.fromkeys(b['a'] if b['b']==atom_id else b['b'] for b in linked if atom_id in (b['a'],b['b'])));ligands={}
  if not donors:continue
  for donor in donors:ligands.setdefault(fragment_of[index[donor]],[]).append(donor)
  cn=len(donors);tag=str(m.GetAtomWithIdx(index[atom_id]).GetChiralTag());geometry={'CHI_SQUAREPLANAR':tr('Quadratisch-planare Konfiguration angegeben','Square planar configuration given'),'CHI_TRIGONALBIPYRAMIDAL':tr('Trigonal-bipyramidale Konfiguration angegeben','Trigonal bipyramidal configuration given'),'CHI_OCTAHEDRAL':tr('Oktaedrische Konfiguration angegeben','Octahedral configuration given')}.get(tag,tr('Räumliche Geometrie nicht eindeutig angegeben','Spatial geometry not given unambiguously'))
  centres.append(dict(atom=atom_id,element=a['element'],formalCharge=a.get('charge',0),coordinationNumber=cn,donorAtoms=donors,ligandCount=len(ligands),ligands=[dict(atoms=ids,denticity=len(ids)) for ids in ligands.values()],geometry=geometry,configuration=tag,hydrogens=[dict(atom=i,hydrogens=int(m.GetAtomWithIdx(index[i]).GetTotalNumHs())) for i in donors]))
 return dict(centres=centres,totalCharge=Chem.GetFormalCharge(m),note=tr('Koordinationszahl zählt alle gezeichneten Bindungen vom Zentrum zu Ligandatomen (Donorpfeile und gewöhnliche Bindungen), Ligandenzahl zusammenhängende Donorgruppen. Formalladung ist keine automatisch bestimmte Oxidationszahl. Haptische Mehrzentrenbindungen und Spin werden nicht bestimmt.','The coordination number counts all drawn bonds from the centre to ligand atoms (dative arrows and ordinary bonds), the ligand number connected donor groups. Formal charge is not an automatically determined oxidation state. Hapticity, multicentre bonds and spin are not determined.'))
