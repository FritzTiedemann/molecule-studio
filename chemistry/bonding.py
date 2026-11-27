"""Typed coordination and noncovalent contacts; no ligand-field inference."""
from rdkit import Chem
from i18n import tr

TYPES={'covalent':None,'coordinate':Chem.BondType.DATIVE,'ionic':Chem.BondType.ZERO,'hydrogen':Chem.BondType.HYDROGEN}
CONTACTS=(Chem.BondType.ZERO,Chem.BondType.HYDROGEN)

def molecular(m):
    """Identity, components and names exclude graphical noncovalent contacts."""
    if not any(b.GetBondType() in CONTACTS for b in m.GetBonds()):return m
    r=Chem.RWMol(m)
    for b in reversed(list(m.GetBonds())):
        if b.GetBondType() in CONTACTS:r.RemoveBond(b.GetBeginAtomIdx(),b.GetEndAtomIdx())
    n=r.GetMol();Chem.SanitizeMol(n);return n

def kind(b):
    return {Chem.BondType.DATIVE:'coordinate',Chem.BondType.ZERO:'ionic',Chem.BondType.HYDROGEN:'hydrogen'}.get(b.GetBondType(),'covalent')

def issues(core,g,m):
    rows=[];by_id={a['id']:a for a in g['atoms']};coord=[b for b in g['bonds'] if b.get('kind')=='coordinate']
    if coord:
        rows.append(dict(severity='info',code='coordination',message=tr('Koordinative Bindungen: Donor → Akzeptor im Datenmodell; die Linie stellt die Koordination dar. Oxidationszustand, Spin und räumliche Konfiguration werden daraus nicht automatisch bestimmt.','Coordinate bonds: donor → acceptor in the data model; the line shows the coordination. Oxidation state, spin and spatial configuration are not determined from it automatically.'),atoms=[],bonds=[]))
        for b in coord:
            donor=by_id[b['a']]
            if donor['element'] in ('C','H') and donor.get('charge',0)>=0 and not donor.get('radicals'):
                rows.append(dict(severity='warning',code='unusualDonor',message=tr('Ungewöhnlicher Donor. Donorrichtung, formale Ladung und Ligand prüfen; Carben- und Mehrzentrenbindungen benötigen eine gesonderte Beschreibung.','Unusual donor. Check the donor direction, formal charge and ligand; carbene and multicentre bonds need a separate description.'),atoms=[b['a'],b['b']],bonds=[b['id']]))
    for b in g['bonds']:
        if b.get('kind')=='ionic':
            a,z=by_id[b['a']],by_id[b['b']]
            if not a.get('charge') or not z.get('charge') or a['charge']*z['charge']>=0:
                rows.append(dict(severity='warning',code='ionicContact',message=tr('Ein ionischer Kontakt setzt entgegengesetzte Ionenladungen voraus. Ladungen prüfen; es wird keine kovalente Bindung und keine Kristallstruktur angenommen.','An ionic contact requires opposite ionic charges. Check the charges; no covalent bond and no crystal structure is assumed.'),atoms=[b['a'],b['b']],bonds=[b['id']]))
        if b.get('kind')=='hydrogen' and not any(by_id[i]['element']=='H' for i in (b['a'],b['b'])):
            rows.append(dict(severity='warning',code='hydrogenContact',message=tr('Für eine eindeutige Wasserstoffbrücke den beteiligten H-Kern explizit zeichnen und den Kontakt H···Akzeptor setzen.','For an unambiguous hydrogen bond, draw the H nucleus involved explicitly and set the H···acceptor contact.'),atoms=[b['a'],b['b']],bonds=[b['id']]))
    return rows

def templates(core):
    # Explicit ligand H and ionic bookkeeping. Square-planar permutations are
    # specified relative to the fixed bond insertion order and checked by SMILES.
    def complex_graph(metal,charge,ligands,points,styles=None,permutation=0):
        center=dict(id=core.identifier(),element=metal,x=0,y=0,charge=charge,noImplicit=True,explicitHs=0,radicals=0,isotope=0)
        atoms=[center];bonds=[]
        if permutation:center.update(chiral='CHI_SQUAREPLANAR',chiralPermutation=permutation)
        for i,((element,q,h),(x,y)) in enumerate(zip(ligands,points)):
            atom=dict(id=core.identifier(),element=element,x=x,y=y,charge=q,noImplicit=True,explicitHs=h,displayHs=h,radicals=0,isotope=0);atoms.append(atom)
            bonds.append(dict(id=core.identifier(),a=atom['id'],b=center['id'],kind='coordinate',order=1,style=(styles or ['plain']*len(ligands))[i]))
        return dict(atoms=atoms,bonds=bonds,presentation=dict(coordinationBrackets=True))
    nh3=('N',0,3);chlorido=('Cl',-1,0)
    specs=[
      ('cis-Diammindichloridoplatin(II)',tr('Quadratisch-planar · cis; SP1','Square planar · cis; SP1'),complex_graph('Pt',2,[nh3,nh3,chlorido,chlorido],[(-64,0),(0,-64),(64,0),(0,64)],permutation=1)),
      ('trans-Diammindichloridoplatin(II)',tr('Quadratisch-planar · trans; SP2','Square planar · trans; SP2'),complex_graph('Pt',2,[nh3,nh3,chlorido,chlorido],[(-64,0),(64,0),(0,-64),(0,64)],permutation=2)),
      ('Tetraamminkupfer(II)-Ion',tr('Quadratisch-planare Koordination; 2+','Square planar coordination; 2+'),complex_graph('Cu',2,[nh3]*4,[(-64,0),(0,-64),(64,0),(0,64)])),
      ('Tetrachloridozincat(II)-Ion',tr('Tetraedrische Zeichenprojektion; 2−','Tetrahedral drawing projection; 2−'),complex_graph('Zn',2,[chlorido]*4,[(-56,-42),(56,-42),(-48,48),(48,48)],['plain','plain','wedge','hash'])),
      ('Hexaammincobalt(III)-Ion',tr('Oktaedrische Zeichenprojektion; 3+','Octahedral drawing projection; 3+'),complex_graph('Co',3,[nh3]*6,[(0,-78),(0,78),(-64,-28),(64,28),(-64,28),(64,-28)],['plain','plain','plain','plain','wedge','hash']))
    ]
    for label,positions in [('fac',{0,2,4}),('mer',{0,1,2})]:
        # Opposite pairs in this octahedral projection are 0/1, 2/3 and 4/5.
        # OH permutation 28 was independently assigned from those six 3D vectors.
        g=complex_graph('Co',3,[nh3 if i in positions else chlorido for i in range(6)],[(0,-78),(0,78),(-64,-28),(64,28),(-64,28),(64,-28)],['plain','plain','plain','plain','wedge','hash'])
        g['atoms'][0].update(chiral='CHI_OCTAHEDRAL',chiralPermutation=28)
        specs.append((label+'-Triammintrichloridocobalt(III)',tr('Oktaedrisch · ','Octahedral · ')+(tr('drei gleiche Liganden auf einer Fläche','three identical ligands on one face') if label=='fac' else tr('zwei gleiche Liganden gegenüber','two identical ligands opposite each other')),g))
    # The interface shows nameEn in English (src/App.tsx); category is a key, not a label.
    english={'cis-Diammindichloridoplatin(II)':'cis-Diamminedichloridoplatinum(II)','trans-Diammindichloridoplatin(II)':'trans-Diamminedichloridoplatinum(II)',
             'Tetraamminkupfer(II)-Ion':'Tetraamminecopper(II) ion','Tetrachloridozincat(II)-Ion':'Tetrachloridozincate(II) ion',
             'Hexaammincobalt(III)-Ion':'Hexaamminecobalt(III) ion','fac-Triammintrichloridocobalt(III)':'fac-Triamminetrichloridocobalt(III)',
             'mer-Triammintrichloridocobalt(III)':'mer-Triamminetrichloridocobalt(III)'}
    return [dict(name=n,nameEn=english.get(n,n),description=d,category='Komplexe',graph=g,formula=core.information(core.from_graph(g))['formula']) for n,d,g in specs]

def ensure_ctab_stereo(m):
    if any(a.GetChiralTag() in (Chem.ChiralType.CHI_SQUAREPLANAR,Chem.ChiralType.CHI_TRIGONALBIPYRAMIDAL,Chem.ChiralType.CHI_OCTAHEDRAL) for a in m.GetAtoms()):
        raise ValueError(tr('MOL, SDF und RXN übertragen diese nicht-tetraedrische Konfiguration mit der vorhandenen Laufzeit nicht verlustfrei. Für den vollständigen Strukturdatensatz SMILES oder die Projektdatei verwenden; für die Zeichnung SVG, PDF oder PNG.','MOL, SDF and RXN do not transfer this non-tetrahedral configuration losslessly with the current runtime. For the complete structure record use SMILES or the project file; for the drawing SVG, PDF or PNG.'))
