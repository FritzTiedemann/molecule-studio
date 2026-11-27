"""Verified, bounded teaching projections derived from a complete atom graph."""
import math
from i18n import tr
import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, rdMolAlign, rdMolTransforms
from rdkit.Geometry import Point3D

def drawn_identity(core,graph):
    """Verify tetrahedral and declared alkene configuration from the drawing."""
    atoms=[{key:value for key,value in a.items() if key not in ('chiral','cip')}
           if a.get('chiral') in ('CHI_TETRAHEDRAL_CW','CHI_TETRAHEDRAL_CCW') else a for a in graph['atoms']]
    bonds=[{key:value for key,value in b.items() if key not in ('stereo','stereoAtoms')}
           if b.get('stereo') in ('STEREOE','STEREOZ','STEREOCIS','STEREOTRANS') else b for b in graph['bonds']]
    return core.name_identity(core.from_graph(dict(graph,atoms=atoms,bonds=bonds,inferDoubleStereo=True)))

def branch_indices(m,center,neighbor):
    seen={center};stack=[neighbor];branch=[]
    while stack:
        i=stack.pop()
        if i in seen:continue
        seen.add(i);branch.append(i);stack.extend(a.GetIdx() for a in m.GetAtomWithIdx(i).GetNeighbors() if a.GetIdx() not in seen)
    return branch

def carbon_reach(m,start,avoid):
    """How many chain carbons lie beyond `start` (away from `avoid`) on the longest path of acyclic carbons."""
    def depth(i,previous,seen):
        onward=[n.GetIdx() for n in m.GetAtomWithIdx(i).GetNeighbors()
                if n.GetAtomicNum()==6 and not n.IsInRing() and n.GetIdx()!=previous and n.GetIdx() not in seen]
        return max((1+depth(j,i,seen|{j}) for j in onward),default=0)
    return depth(start,avoid,{start,avoid}) if m.GetAtomWithIdx(start).GetAtomicNum()==6 else 0

def bond_locants(m,a,z):
    """Chain positions of the two atoms of a bond, numbered from the chain end that gives the bond the lower locant
    (butane C2–C3, 2,3-dibromobutane C2–C3) – the numbers a reader expects, unlike the internal atom indices."""
    before,after=carbon_reach(m,a,z),carbon_reach(m,z,a)
    return (before+1,before+2) if before<=after else (after+2,after+1)

def fischer_locant(m,top,center):
    """Chain position of a Fischer centre, counted from the top of the projection (the oxidised end is C1, as in
    sugars and amino acids): the top group's carbons come first, a heteroatom on top makes the centre C1."""
    return carbon_reach(m,top,center)+2 if m.GetAtomWithIdx(top).GetAtomicNum()==6 else 1

def fischer_family(top,bottom,rows):
    """D/L of a Fischer projection, as taught: amino acids by the NH2 at C2, sugars and hydroxy acids by the OH at the
    stereocentre farthest from C1 (right = D). A mirror-symmetric chain (meso-tartaric acid) is meso. None where the
    convention does not apply."""
    if not rows or (top not in ('CHO','COOH') and not top.startswith('C(=O)')):return None
    if top==bottom and [r['right'] for r in rows]==[r['right'] for r in reversed(rows)]:return dict(letter='meso')
    def side(row,group):
        return ('D' if row['right']==group else 'L') if {row['left'],row['right']}=={group,'H'} else None
    if top=='COOH' and side(rows[0],'NH2'):return dict(letter=side(rows[0],'NH2'),locant=rows[0]['locant'],group='NH2')
    if side(rows[-1],'OH'):return dict(letter=side(rows[-1],'OH'),locant=rows[-1]['locant'],group='OH')
    return None

def branch_label(m,center,neighbor,extended=False):
    atom=m.GetAtomWithIdx(neighbor)
    if atom.GetAtomicNum()==1:return {2:'D',3:'T'}.get(atom.GetIsotope(),'H')
    branch=branch_indices(m,center,neighbor)
    heavy=[i for i in branch if m.GetAtomWithIdx(i).GetAtomicNum()!=1]
    if len(heavy)==1:
        h=sum(a.GetAtomicNum()==1 for a in atom.GetNeighbors());symbol=atom.GetSymbol()
        if not any(m.GetAtomWithIdx(i).GetAtomicNum()==1 and m.GetAtomWithIdx(i).GetIsotope() for i in branch):
            isotope=str(atom.GetIsotope()).translate(str.maketrans('0123456789','⁰¹²³⁴⁵⁶⁷⁸⁹')) if atom.GetIsotope() else ''
            charge=atom.GetFormalCharge();suffix=((str(abs(charge)) if abs(charge)>1 else '')+('+' if charge>0 else '-')).translate(str.maketrans('0123456789+-','⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻')) if charge else ''
            return isotope+symbol+('H'+(str(h) if h>1 else '') if h else '')+suffix
    # Keep the attachment explicit when recognizing common side groups.
    rw=Chem.RWMol(m);edge=m.GetBondBetweenAtoms(center,neighbor);rw.RemoveBond(center,neighbor)
    j=rw.AddAtom(Chem.Atom(0));rw.AddBond(j,neighbor,edge.GetBondType());out=rw.GetMol();keep=set(branch+[j])
    for i in reversed(range(out.GetNumAtoms())):
        if i not in keep:rw.RemoveAtom(i)
    part=rw.GetMol();Chem.SanitizeMol(part);smiles=Chem.MolToSmiles(Chem.RemoveHs(part))
    names={'*CC':'Et','*C(C)(C)C':'tBu','*c1ccccc1':'Ph','*C(C)=O':'Ac','*C(=O)O':'COOH','*C=O':'CHO','*CO':'CH2OH'}
    if not extended:return names.get(smiles,tr('Rest ','Residue ')+str(neighbor+1))
    names.update({'*CC':'CH2CH3','*C(C)(C)C':'C(CH3)3','*c1ccccc1':'C6H5','*C(C)=O':'C(=O)CH3'})
    if smiles in names:return names[smiles]
    part=Chem.RemoveHs(part)
    root=next(a.GetIdx() for a in part.GetAtoms() if a.GetAtomicNum()==0)
    return Chem.MolToSmiles(part,rootedAtAtom=root,canonical=False).removeprefix('*')

def prepared(core,g):
    mol=core.from_graph(g)
    if len(Chem.GetMolFrags(mol))!=1 or mol.GetNumHeavyAtoms()>80 or any(a.GetNumRadicalElectrons() for a in mol.GetAtoms()):raise ValueError(tr('Projektionen benötigen ein zusammenhängendes, geschlossenschaliges Molekül bis 80 schwere Atome.','Projections need a connected, closed-shell molecule with up to 80 heavy atoms.'))
    return mol,Chem.AddHs(mol)

def ligand_choices(m,center,g):
    return [dict(index=a.GetIdx(),number=a.GetIdx()+1,label=branch_label(m,center,a.GetIdx()),element=a.GetSymbol(),
                 atom=g['atoms'][a.GetIdx()]['id'] if a.GetIdx()<len(g['atoms']) else None,implicit=a.GetIdx()>=len(g['atoms'])) for a in m.GetAtomWithIdx(center).GetNeighbors()]

def fischer_defaults(m,center):
    def oxidation_rank(a):
        oxidation=sum(b.GetBondTypeAsDouble() for b in a.GetBonds() if b.GetOtherAtom(a).GetAtomicNum() not in (1,6))-sum(n.GetAtomicNum()==1 for n in a.GetNeighbors())
        return oxidation
    def rank(i):
        a=m.GetAtomWithIdx(i)
        if a.GetAtomicNum()!=6:return (True,0,0,-a.GetAtomicNum(),i)
        end,previous=a,center
        while not end.IsInRing():
            candidates=[n for n in end.GetNeighbors() if n.GetAtomicNum()==6 and n.GetIdx()!=previous]
            if len(candidates)!=1:break
            previous,end=end.GetIdx(),candidates[0]
        return (False,-oxidation_rank(end),-oxidation_rank(a),0,i)
    neighbors=sorted((a.GetIdx() for a in m.GetAtomWithIdx(center).GetNeighbors()),key=rank)
    return neighbors[:2]

def axis_eligible(m,bond):
    return bond.GetBondType()==Chem.BondType.SINGLE and not bond.IsInRing() and all(m.GetAtomWithIdx(i).GetSymbol()=='C' and m.GetAtomWithIdx(i).GetHybridization()==Chem.HybridizationType.SP3 and m.GetAtomWithIdx(i).GetDegree()==4 for i in (bond.GetBeginAtomIdx(),bond.GetEndAtomIdx()))

def options(core,req):
    g=req['graph'];source,m=prepared(core,g);centers=[];axes=[]
    for i,cip in Chem.FindMolChiralCenters(source,includeUnassigned=True,useLegacyImplementation=False):
        a=m.GetAtomWithIdx(i);eligible=cip!='?' and not a.IsInRing() and a.GetDegree()==4 and a.GetChiralTag() in (Chem.ChiralType.CHI_TETRAHEDRAL_CW,Chem.ChiralType.CHI_TETRAHEDRAL_CCW)
        reason=tr('Die R/S-Konfiguration ist noch nicht festgelegt. Zuerst Keil-/Strichbindungen in der Zeichnung setzen.','The R/S configuration is not defined yet. Set wedge/hash bonds in the drawing first.') if cip=='?' else tr('Für diese lokale Fischer-Ansicht ist ein acyclisches tetraedrisches Zentrum erforderlich.','This local Fischer view needs an acyclic tetrahedral centre.')
        top,bottom=fischer_defaults(m,i)
        centers.append(dict(atom=g['atoms'][i]['id'],number=i+1,locant=fischer_locant(m,top,i),element=a.GetSymbol(),cip=cip,eligible=eligible,reason='' if eligible else reason,ligands=ligand_choices(m,i,g),top=top,bottom=bottom))
    indices={a['id']:i for i,a in enumerate(g['atoms'])}
    for edge in g['bonds']:
        a,z=indices[edge['a']],indices[edge['b']];b=m.GetBondBetweenAtoms(a,z)
        if not axis_eligible(m,b):continue
        heavy=sum(m.GetAtomWithIdx(i).GetAtomicNum()!=1 for i in branch_indices(m,a,z))
        frontLocant,backLocant=bond_locants(m,a,z)
        axes.append(dict(bond=edge['id'],a=edge['a'],b=edge['b'],front=a+1,back=z+1,frontLocant=frontLocant,backLocant=backLocant,score=min(heavy,source.GetNumHeavyAtoms()-heavy),
                         frontLigands=[x for x in ligand_choices(m,a,g) if x['index']!=z],backLigands=[x for x in ligand_choices(m,z,g) if x['index']!=a]))
    axes.sort(key=lambda x:(-x['score'],x['front'],x['back']))
    ring_available=projection_ring(source,(6,)) is not None;haworth_available=projection_ring(source,(5,6)) is not None
    return dict(kind='options',centers=centers,bonds=axes,ringAvailable=ring_available,haworthAvailable=haworth_available)

def verify_model(m,model):
    if len(model.get('atoms',[]))!=m.GetNumAtoms() or [a.get('element') for a in model['atoms']]!=[a.GetSymbol() for a in m.GetAtoms()]:raise ValueError(tr('Der Konformer gehört nicht zu den Atomen dieser Struktur.','The conformer does not belong to the atoms of this structure.'))
    xyz=np.asarray([[a[k] for k in ('x','y','z')] for a in model['atoms']],dtype=float)
    if not np.isfinite(xyz).all() or abs(xyz).max()>10000:raise ValueError(tr('Ungültige Konformerkoordinaten.','Invalid conformer coordinates.'))
    trial=Chem.Mol(m);conf=Chem.Conformer(m.GetNumAtoms());conf.Set3D(True)
    for i,a in enumerate(model['atoms']):conf.SetAtomPosition(i,Point3D(a['x'],a['y'],a['z']))
    trial.RemoveAllConformers();trial.AddConformer(conf);Chem.AssignStereochemistryFrom3D(trial,replaceExistingTags=True)
    for a in m.GetAtoms():
        if a.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED and trial.GetAtomWithIdx(a.GetIdx()).GetChiralTag()!=a.GetChiralTag():raise ValueError(tr('Der Konformer besteht die unabhängige 3D-Stereoprüfung nicht.','The conformer fails the independent 3D stereo check.'))
    for b in m.GetBonds():
        if b.GetStereo() in (Chem.BondStereo.STEREOE,Chem.BondStereo.STEREOZ) and trial.GetBondWithIdx(b.GetIdx()).GetStereo()!=b.GetStereo():raise ValueError(tr('Die Doppelbindungsgeometrie des Konformers stimmt nicht mit der Quelle überein.','The double-bond geometry of the conformer does not match the source.'))
    return trial

def fischer(core,req):
    g=req['graph'];source,m=prepared(core,g);ids=[a['id'] for a in g['atoms']]
    center=ids.index(req.get('atom')) if req.get('atom') in ids else -1
    if center<0:raise ValueError(tr('Für Fischer ein einzelnes festgelegtes tetraedrisches Stereozentrum auswählen.','For Fischer, choose a single defined tetrahedral stereocentre.'))
    atom=m.GetAtomWithIdx(center)
    if atom.GetChiralTag() not in (Chem.ChiralType.CHI_TETRAHEDRAL_CW,Chem.ChiralType.CHI_TETRAHEDRAL_CCW) or atom.GetDegree()!=4 or atom.IsInRing():raise ValueError(tr('Die lokale Fischer-Projektion unterstützt festgelegte acyclische tetraedrische Zentren mit vier Liganden.','The local Fischer projection supports defined acyclic tetrahedral centres with four ligands.'))
    known=dict(Chem.FindMolChiralCenters(source,includeUnassigned=True,useLegacyImplementation=False))
    if known.get(center,'?')=='?':raise ValueError(tr('Die Konfiguration dieses Zentrums ist nicht festgelegt. Zuerst eine eindeutige Keil-/Strichbindung zeichnen.','The configuration of this centre is not defined. Draw a clear wedge/hash bond first.'))
    neighbors=[a.GetIdx() for a in atom.GetNeighbors()];defaults=fischer_defaults(m,center)
    top=req.get('top',defaults[0]);bottom=req.get('bottom',defaults[1])
    if isinstance(top,bool) or isinstance(bottom,bool) or not isinstance(top,int) or not isinstance(bottom,int):raise ValueError(tr('Oben und unten gültige Liganden wählen.','Choose valid ligands for top and bottom.'))
    if top not in neighbors or bottom not in neighbors or top==bottom:raise ValueError(tr('Oben und unten zwei unterschiedliche Liganden wählen.','Choose two different ligands for top and bottom.'))
    def verify(center,top,bottom,left,right):
        trial=Chem.Mol(m);conf=Chem.Conformer(m.GetNumAtoms());conf.Set3D(True)
        for i in range(m.GetNumAtoms()):conf.SetAtomPosition(i,Point3D(i*4.,10.,5.))
        for i,xyz in [(center,(0,0,0)),(top,(0,1,-1)),(bottom,(0,-1,-1)),(left,(-1,0,1)),(right,(1,0,1))]:conf.SetAtomPosition(i,Point3D(*xyz))
        trial.RemoveAllConformers();trial.AddConformer(conf)
        Chem.AssignAtomChiralTagsFromStructure(trial,replaceExistingTags=True)
        return trial.GetAtomWithIdx(center).GetChiralTag()==m.GetAtomWithIdx(center).GetChiralTag()
    def sides(index,above,below):
        left,right=[a.GetIdx() for a in m.GetAtomWithIdx(index).GetNeighbors() if a.GetIdx() not in (above,below)]
        if not verify(index,above,below,left,right):left,right=right,left
        if not verify(index,above,below,left,right):raise ValueError(tr('Die Fischer-Projektion besteht die unabhängige 3D-Paritätsprüfung nicht.','The Fischer projection fails the independent 3D parity check.'))
        return left,right
    left,right=sides(center,top,bottom)
    extended=bool(req.get('extended'))
    labels={key:branch_label(m,center,i,extended) for key,i in [('top',top),('bottom',bottom),('left',left),('right',right)]}
    result=dict(kind='fischer',center=center+1,locant=fischer_locant(m,top,center),element=atom.GetSymbol(),cip=known[center],atom=ids[center],labels=labels,positions=dict(top=top,bottom=bottom,left=left,right=right),ligands=ligand_choices(m,center,g),top=top,bottom=bottom,extended=extended,verified=True,identity=core.name_identity(source),
                note=tr('Horizontale Bindungen zeigen nach vorn, vertikale nach hinten. Jedes gezeichnete Stereozentrum ist unabhängig rückgeprüft.','Horizontal bonds point towards the viewer, vertical ones away. Every drawn stereocentre is checked back independently.'))
    if extended:
        def extend(previous,current):
            path=[]
            while known.get(current,'?')!='?':
                a=m.GetAtomWithIdx(current)
                if a.GetAtomicNum()!=6 or a.IsInRing() or a.GetDegree()!=4:break
                onward=[n.GetIdx() for n in a.GetNeighbors() if n.GetAtomicNum()==6 and n.GetIdx()!=previous]
                if len(onward)!=1:break
                path.append(current)
                previous,current=current,onward[0]
            return path,current
        upper,before=extend(center,top)
        lower,after=extend(center,bottom)
        sequence=[before,*reversed(upper),center,*lower,after]
        if len(set(sequence))!=len(sequence):sequence=[top,center,bottom]
        chain=[]
        for above,index,below in zip(sequence,sequence[1:],sequence[2:]):
            l,r=sides(index,above,below)
            chain.append(dict(number=index+1,locant=fischer_locant(m,sequence[0],sequence[1])+len(chain),cip=known[index],left=branch_label(m,index,l,True),right=branch_label(m,index,r,True)))
        result['chain']=dict(top=branch_label(m,sequence[1],sequence[0],True),bottom=branch_label(m,sequence[-2],sequence[-1],True),rows=chain)
        result['family']=fischer_family(result['chain']['top'],result['chain']['bottom'],chain)
    else:
        row=dict(left=labels['left'],right=labels['right'],locant=result['locant'])
        result['family']=fischer_family(labels['top'],labels['bottom'],[row])
    return result

def signed_degrees(value):
    result=(float(value)+180)%360-180
    return 180. if abs(result+180)<1e-9 else result

def newman(core,req):
    g=req['graph'];source,m=prepared(core,g);ids=[a['id'] for a in g['atoms']];edge=next((b for b in g['bonds'] if b['id']==req.get('bond')),None)
    if not edge:raise ValueError(tr('Für Newman zuerst eine acyclische C–C-Einfachbindung auswählen.','For Newman, choose an acyclic C–C single bond first.'))
    a,z=ids.index(edge['a']),ids.index(edge['b']);bond=m.GetBondBetweenAtoms(a,z)
    if not axis_eligible(m,bond):raise ValueError(tr('Newman unterstützt hier acyclische C(sp³)–C(sp³)-Einfachbindungen.','Newman supports acyclic C(sp³)–C(sp³) single bonds here.'))
    geometry=req.get('geometry','idealized')
    if geometry not in ('idealized','conformer'):raise ValueError(tr('Eine unterstützte Newman-Geometrie wählen.','Choose a supported Newman geometry.'))
    model=req.get('model')
    if model is None:model=core.conformer(g)
    if model.get('sourceIdentity')!=core.name_identity(source) or model.get('sourceAtomIds')!=ids or not model.get('converged'):raise ValueError(tr('Der Konformer gehört nicht zur aktuellen Struktur oder ist nicht konvergiert.','The conformer does not belong to the current structure or has not converged.'))
    visual=Chem.Mol(m);Chem.Kekulize(visual,clearAromaticFlags=True)
    if sorted((min(b['a'],b['b']),max(b['a'],b['b']),b['order']) for b in model.get('bonds',[]))!=sorted((min(b.GetBeginAtomIdx(),b.GetEndAtomIdx()),max(b.GetBeginAtomIdx(),b.GetEndAtomIdx()),int(b.GetBondTypeAsDouble())) for b in visual.GetBonds()):raise ValueError(tr('Der Bindungsgraph des Konformers stimmt nicht mit der Quelle überein.','The bond graph of the conformer does not match the source.'))
    trial=verify_model(m,model);xyz=np.array([[v[k] for k in ('x','y','z')] for v in model['atoms']])
    if req.get('reverse'):a,z=z,a
    axis=xyz[z]-xyz[a]
    if np.linalg.norm(axis)<.25:raise ValueError(tr('Die Newman-Achse hat keine gültige räumliche Länge.','The Newman axis has no valid spatial length.'))
    axis/=np.linalg.norm(axis);ref=np.array([0.,0.,1.]) if abs(axis[2])<.9 else np.array([0.,1.,0.]);right=np.cross(axis,ref);right/=np.linalg.norm(right);up=np.cross(right,axis)
    def rays(i,other):
        out=[]
        for neighbor in m.GetAtomWithIdx(i).GetNeighbors():
            j=neighbor.GetIdx()
            if j==other:continue
            v=xyz[j]-xyz[i]
            if math.hypot(float(v@up),float(v@right))<.05:raise ValueError(tr('Ein Ligand liegt auf der Blickachse; diese Geometrie kann nicht eindeutig projiziert werden.','A ligand lies on the viewing axis; this geometry cannot be projected unambiguously.'))
            item=next(q for q in ligand_choices(m,i,g) if q['index']==j)
            out.append(dict(item,angle=math.atan2(float(v@up),float(v@right))))
        return out
    front,back=rays(a,z),rays(z,a)
    def reference(rows,key,center):
        index=req.get(key)
        if index is None:index=max(rows,key=lambda r:(sum(m.GetAtomWithIdx(i).GetAtomicNum()!=1 for i in branch_indices(m,center,r['index'])),-r['index']))['index']
        if isinstance(index,bool) or not isinstance(index,int) or not any(r['index']==index for r in rows):raise ValueError(tr('Eine zur gewählten Blickrichtung passende Referenzgruppe wählen.','Choose a reference group that fits the chosen viewing direction.'))
        return next(r for r in rows if r['index']==index)
    fr,br=reference(front,'frontLigand',a),reference(back,'backLigand',z)
    source_angle=rdMolTransforms.GetDihedralDeg(trial.GetConformer(),fr['index'],a,z,br['index'])
    projected_angle=signed_degrees(math.degrees(fr['angle']-br['angle']))
    if abs(signed_degrees(projected_angle-source_angle))>1e-6:raise ValueError(tr('Die Newman-Projektion besteht die unabhängige Torsionswinkelprüfung nicht.','The Newman projection fails the independent torsion angle check.'))
    if geometry=='idealized':
        theta=req.get('torsionDegrees',180.)
        if isinstance(theta,bool) or not isinstance(theta,(int,float)) or not math.isfinite(theta) or abs(theta)>36000:raise ValueError(tr('Einen endlichen Torsionswinkel zwischen −36000° und 36000° eingeben.','Enter a finite torsion angle between −36000° and 36000°.'))
        theta=signed_degrees(theta)
        for rows,anchor,start in [(front,fr,math.pi/2),(back,br,math.pi/2-math.radians(theta))]:
            ordered=sorted(rows,key=lambda r:r['angle']);offset=ordered.index(anchor)
            for j,row in enumerate(ordered):row['angle']=(start+((j-offset)%3)*2*math.pi/3)%(2*math.pi)
    else:
        theta=projected_angle;rotation=math.pi/2-fr['angle']
        for row in front+back:row['angle']=(row['angle']+rotation)%(2*math.pi)
    # Reconstruct ideal tetrahedra from the actual returned screen rays, checking
    # the local handedness instead of merely trusting a cyclic ordering rule.
    if geometry=='idealized':
        check=Chem.Mol(m);conf=Chem.Conformer(m.GetNumAtoms());conf.Set3D(True)
        for i,p in enumerate(xyz):conf.SetAtomPosition(i,Point3D(*p))
        for i,p in [(a,np.zeros(3)),(z,axis*1.54)]:conf.SetAtomPosition(i,Point3D(*p))
        for center,rows,sign in [(a,front,-1),(z,back,1)]:
            origin=np.zeros(3) if center==a else axis*1.54
            for row in rows:
                angle=row['angle'];p=origin+math.sqrt(8/9)*(math.cos(angle)*right+math.sin(angle)*up)+sign*axis/3;conf.SetAtomPosition(row['index'],Point3D(*p))
        check.RemoveAllConformers();check.AddConformer(conf);Chem.AssignAtomChiralTagsFromStructure(check,replaceExistingTags=True)
        for i in (a,z):
            if m.GetAtomWithIdx(i).GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED and check.GetAtomWithIdx(i).GetChiralTag()!=m.GetAtomWithIdx(i).GetChiralTag():raise ValueError(tr('Die idealisierte Newman-Ansicht würde eine festgelegte Konfiguration ändern.','The idealised Newman view would change a defined configuration.'))
    displayed=signed_degrees(math.degrees(fr['angle']-br['angle']))
    if abs(signed_degrees(displayed-theta))>1e-7:raise ValueError(tr('Der gezeichnete Torsionswinkel stimmt nicht mit der Auswahl überein.','The drawn torsion angle does not match the selection.'))
    unknown=[i+1 for i,label in Chem.FindMolChiralCenters(source,includeUnassigned=True,useLegacyImplementation=False) if label=='?']
    note=(tr('Idealisierte Lehrdarstellung: exakt 120° zwischen den projizierten Strahlen je C. Der gewählte Torsionswinkel ist keine Energieoptimierung.','Idealised teaching view: exactly 120° between the projected rays at each C. The chosen torsion angle is not an energy optimisation.') if geometry=='idealized' else tr('Tatsächliche Projektionswinkel eines lokal berechneten Kraftfeld-Konformers. Abweichungen von 120° werden erhalten; kein globales Energieminimum zugesichert.','Actual projection angles of a locally calculated force-field conformer. Deviations from 120° are kept; no global energy minimum is guaranteed.'))
    note+=tr(' θ wird zwischen den beiden gewählten Referenzgruppen gemessen; positives Vorzeichen: vordere Gruppe im Uhrzeigersinn zur hinteren. Rest-Nummern beziehen sich auf die Ausgangsstruktur.',' θ is measured between the two chosen reference groups; positive sign: front group clockwise to the back one. Residue numbers refer to the starting structure.')
    if unknown:note+=tr(' Nicht festgelegte Stereozentren: ',' Undefined stereocentres: ')+', '.join(map(str,unknown))+tr('. Die Ansicht zeigt eine mögliche räumliche Zuordnung, keine Festlegung der Quelle.','. The view shows one possible spatial assignment, not a definition of the source.')
    frontLocant,backLocant=bond_locants(m,a,z)
    return dict(kind='newman',geometry=geometry,bond=edge['id'],front=a+1,back=z+1,frontLocant=frontLocant,backLocant=backLocant,frontAtom=ids[a],backAtom=ids[z],frontRays=front,backRays=back,frontLigand=fr['index'],backLigand=br['index'],torsionDegrees=theta,sourceTorsionDegrees=signed_degrees(source_angle),
                unspecifiedCenters=unknown,identity=core.name_identity(source),method=model['method'] if geometry=='conformer' else tr('Idealisierte Newman-Geometrie','Idealised Newman geometry'),verified=True,note=note)

RING_ELEMENTS={'C','N','O','S'}

def projection_ring(source,sizes):
    """The ring a chair, boat or Haworth view can show: the molecule's only ring, saturated (all sp³), of a size in
    `sizes`, made of C with possibly O, N or S (pyranoses, furanoses, piperidine, dioxane). Ring order, or None."""
    info=source.GetRingInfo()
    if info.NumRings()!=1:return None
    ring=list(info.AtomRings()[0])
    atoms=[source.GetAtomWithIdx(i) for i in ring]
    if len(ring) not in sizes or any(a.GetSymbol() not in RING_ELEMENTS or a.GetHybridization()!=Chem.HybridizationType.SP3 for a in atoms):return None
    return ring

def flipped_seed(original,indices,target):
    """Carry substituent geometry to the other chair by proper local rotations."""
    mol=Chem.Mol(original)
    conf=mol.GetConformer()
    old=np.asarray(conf.GetPositions())
    new={i:np.array(tuple(point)) for i,point in target.items()}
    ring=set(indices)
    def local_frame(p,center,q):
        left=p-center;right=q-center
        left/=np.linalg.norm(left);right/=np.linalg.norm(right)
        bisector=left+right;tangent=right-left
        bisector/=np.linalg.norm(bisector);tangent/=np.linalg.norm(tangent)
        return np.array([bisector,tangent,np.cross(bisector,tangent)])
    for k,i in enumerate(indices):
        a,b=indices[k-1],indices[(k+1)%6]
        rotation=local_frame(new[a],new[i],new[b]).T@local_frame(old[a],old[i],old[b])
        for neighbor in mol.GetAtomWithIdx(i).GetNeighbors():
            j=neighbor.GetIdx()
            if j in ring:continue
            for index in branch_indices(mol,i,j):
                conf.SetAtomPosition(index,Point3D(*(new[i]+rotation@(old[index]-old[i]))))
        conf.SetAtomPosition(i,target[i])
    return mol

def fit_ring(original,indices,target,required_faces=None,initial=None):
    failure=tr('Der vorgegebene Ring konnte nicht eingebettet werden.','The given ring could not be embedded.')
    ring_set=set(indices)
    branches=[(i,a.GetIdx()) for i in indices for a in original.GetAtomWithIdx(i).GetNeighbors()
              if a.GetIdx() not in ring_set and (a.GetAtomicNum()!=1 or a.GetIsotope())]
    for seed in ((None,) if initial is not None else ())+(42,57,73,97,123,211):
        m=Chem.Mol(initial if seed is None else original)
        try:
            if seed is not None:
                params=AllChem.ETKDGv3();params.randomSeed=seed;params.enforceChirality=True;params.SetCoordMap(target);params.useRandomCoords=True
                if AllChem.EmbedMolecule(m,params)<0:continue
                # Align the constrained ring before pinning it and optimizing branches.
                coremol=Chem.RWMol()
                for _ in indices:coremol.AddAtom(Chem.Atom('C'))
                c=Chem.Conformer(len(indices));c.Set3D(True)
                for j,i in enumerate(indices):c.SetAtomPosition(j,target[i])
                coremol.AddConformer(c);rdMolAlign.AlignMol(m,coremol,atomMap=[(i,j) for j,i in enumerate(indices)])
            conf=m.GetConformer()
            for i,p in target.items():conf.SetAtomPosition(i,p)
            if AllChem.MMFFHasAllMoleculeParams(m):ff=AllChem.MMFFGetMoleculeForceField(m,AllChem.MMFFGetMoleculeProperties(m))
            elif AllChem.UFFHasAllMoleculeParams(m):ff=AllChem.UFFGetMoleculeForceField(m)
            else:raise ValueError(tr('Für diese Substituenten fehlen lokale Kraftfeldparameter.','Local force-field parameters are missing for these substituents.'))
            for i in indices:ff.AddFixedPoint(i)
            ff.Initialize();status=ff.Minimize(maxIts=1000)
            if status:raise ValueError(tr('Die Substituentenanordnung der Ringprojektion ist nicht konvergiert.','The substituent arrangement of the ring projection has not converged.'))
            trial=Chem.Mol(m);Chem.AssignStereochemistryFrom3D(trial,replaceExistingTags=True)
            for atom in m.GetAtoms():
                if atom.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED and trial.GetAtomWithIdx(atom.GetIdx()).GetChiralTag()!=atom.GetChiralTag():raise ValueError(tr('Die Ringprojektion würde ein festgelegtes Stereozentrum verändern.','The ring projection would change a defined stereocentre.'))
            faces=tuple(math.copysign(1,conf.GetAtomPosition(j).z-conf.GetAtomPosition(i).z) for i,j in branches)
            if required_faces is not None and faces!=required_faces:
                failure=tr('Die Substituenten lagen nach dem Ringflip auf einer anderen Ringseite.','After the ring flip the substituents were on the other side of the ring.')
                continue
            return m,float(ff.CalcEnergy()),faces
        except ValueError as error:failure=str(error)
    raise ValueError(tr('Keine konfigurationsgetreue Ringansicht gefunden: ','No ring view true to the configuration found: ')+failure)

def ring_drawing_positions(heavy,indices,kind,phase,projected,conformer):
    if kind=='chair':
        # Match the editable Sessel tool's five successive strokes.
        angles=np.radians([-60,15,-15,120,195])
        outline=np.vstack(([0.,0.],np.cumsum(np.column_stack((np.cos(angles),phase*np.sin(angles))),axis=0)))
    else:
        outline=np.array([[-1.15,.46],[-.50,-.34],[.50,-.34],[1.15,.46],[.46,.04],[-.46,.04]])
    outline-=outline.mean(axis=0)
    actual=np.array([projected[i] for i in indices])
    actual-=actual.mean(axis=0)
    actual/=max(np.linalg.norm(actual),.001)
    shifts=range(6) if kind=='chair' else (0,3)
    candidates=[np.roll(shape,k,axis=0)*[sx,1] for shape in (outline,outline[(-np.arange(6))%6]) for k in shifts for sx in (1,-1)]
    shape=min(candidates,key=lambda q:np.linalg.norm(q/np.linalg.norm(q)-actual))
    positions={i:shape[j] for j,i in enumerate(indices)}
    stack=list(indices)
    while stack:
        i=stack.pop()
        ai=heavy.GetAtomWithIdx(i)
        for child in ai.GetNeighbors():
            j=child.GetIdx()
            if j in positions:continue
            vector=projected[j]-projected[i]
            length=np.linalg.norm(vector)
            vector=vector/max(length,.001)
            if i in indices:
                pi,pj=conformer.GetAtomPosition(i),conformer.GetAtomPosition(j)
                d=pj-pi
                outward=positions[i]/max(.001,np.linalg.norm(positions[i]))
                if kind=='chair' and abs(d.z)/d.Length()>.75:vector=np.array([0.,math.copysign(1.,d.z)])
                elif length<.075 or vector@outward<.15:vector=outward
            if np.linalg.norm(vector)<.1:
                avoid=[positions[n.GetIdx()]-positions[i] for n in ai.GetNeighbors() if n.GetIdx() in positions]
                angles=np.arange(12)*math.pi/6
                options=np.column_stack((np.cos(angles),np.sin(angles)))
                vector=min(options,key=lambda p:max((p@q/np.linalg.norm(q) for q in avoid if np.linalg.norm(q)>.001),default=-1))
            positions[j]=positions[i]+vector
            stack.append(j)
    return positions

def ring(core,req):
    import spatial_projection
    g=req['graph'];source,m=prepared(core,g)
    indices=projection_ring(source,(6,))
    if indices is None:raise ValueError(tr('Sessel/Boot unterstützt hier einen einzelnen gesättigten, nicht fusionierten Sechsring (Kohlenstoff, auch mit O, N oder S im Ring, z. B. Pyranosen).','Chair/boat supports a single saturated, non-fused six-membered ring here (carbon, also with O, N or S in the ring, e.g. pyranoses).'))
    kind=req.get('kind','chair');radius=1.45
    def points(phase):
        return {i:Point3D(radius*math.cos(j*math.pi/3),radius*math.sin(j*math.pi/3),
                          phase*(-1)**j*radius/math.sqrt(32) if kind=='chair' else (.75 if j in (0,3) else 0.))
                for j,i in enumerate(indices)}
    phase=1;target=points(phase)
    first,energy,faces=fit_ring(m,indices,target)
    if kind=='chair' and faces:
        alternate=points(-1)
        other,other_energy,_=fit_ring(m,indices,alternate,faces,flipped_seed(first,indices,alternate))
        choose_other=(other_energy < energy-1e-5)!=bool(req.get('ringFlip'))
        if choose_other:first,target,phase=other,alternate,-1
    elif kind=='chair' and req.get('ringFlip'):
        target=points(-1);first,_,_=fit_ring(m,indices,target);phase=-1
    m=first;conf=m.GetConformer()
    visual=Chem.Mol(m);Chem.Kekulize(visual,clearAromaticFlags=True)
    model=dict(sourceIdentity=core.name_identity(source),sourceAtomIds=[a['id'] for a in g['atoms']],method=tr('Idealisierter ','Idealised ')+(tr('Sessel','chair') if kind=='chair' else tr('Boot','boat'))+tr(' · lokale Substituentenoptimierung',' · local optimisation of substituents'),converged=True,atoms=[dict(element=a.GetSymbol(),x=conf.GetAtomPosition(i).x,y=conf.GetAtomPosition(i).y,z=conf.GetAtomPosition(i).z) for i,a in enumerate(m.GetAtoms())],bonds=[dict(a=b.GetBeginAtomIdx(),b=b.GetEndAtomIdx(),order=int(b.GetBondTypeAsDouble())) for b in visual.GetBonds()])
    projection=dict(graph=g,model=model)
    if kind=='chair':
        # Fit a proper camera rotation to the conventional Octet chair template.
        # The coordinates of the verified conformer are not modified.
        reference=np.array([[-1.216,.433,.043],[-.716,-.433,.746],[.250,-.174,.832],
                            [1.216,-.433,-.043],[.716,.433,-.746],[-.250,.174,-.832]])
        if phase<0:reference[:,1]*=-1
        actual=np.array([[target[i].x,target[i].y,target[i].z] for i in indices])
        u,_,v=np.linalg.svd(actual.T@reference)
        if np.linalg.det(u@v)<0:u[:,-1]*=-1
        camera=(u@v).T
        # The bonds along the ring normal are drawn vertically in a chair view.
        x,y=camera[:2,2];norm=math.hypot(x,y)
        if norm>1e-6:
            side=1 if y>=0 else -1
            camera=np.array([[side*y/norm,-side*x/norm,0],[side*x/norm,side*y/norm,0],[0,0,1]])@camera
        projection['cameraBasis']=camera.tolist()
    else:
        projection['orientation']=dict(yaw=18,pitch=65,roll=-10)
    result=spatial_projection.project(core,projection)
    # The puckered ring outline already communicates the conformation. Retain
    # wedges needed for actual stereocenters, rather than adding decorative
    # solid/hashed wedges to every non-stereogenic ring edge.
    ring_ids={g['atoms'][i]['id'] for i in indices}
    known={g['atoms'][i]['id'] for i,label in Chem.FindMolChiralCenters(source,includeUnassigned=True,useLegacyImplementation=False) if label!='?'}
    original_styles=[b['style'] for b in result['graph']['bonds']]
    for b in result['graph']['bonds']:
        if b['a'] in ring_ids and b['b'] in ring_ids and b['a'] not in known and b['b'] not in known and b['style'] in ('wedge','hash'):b['style']='plain'
    if core.name_identity(core.from_graph(result['graph']))!=core.name_identity(source):
        for b,style in zip(result['graph']['bonds'],original_styles):b['style']=style
    for i,a in enumerate(m.GetAtoms()):
        if i<len(g['atoms']):
            a.SetProp('_drawingId',g['atoms'][i]['id'])
            a.SetIntProp('_ringSourceIndex',i)
    heavy=Chem.RemoveHs(m)
    projected={a['id']:np.array([a['x']/40,-a['y']/40]) for a in result['graph']['atoms']}
    heavy_indices={a.GetIntProp('_ringSourceIndex'):a.GetIdx() for a in heavy.GetAtoms()}
    projected={a.GetIdx():projected[a.GetProp('_drawingId')] for a in heavy.GetAtoms()}
    regular=ring_drawing_positions(heavy,[heavy_indices[i] for i in indices],kind,phase,projected,heavy.GetConformer())
    flat=heavy.GetConformer();flat.Set3D(False)
    for edge in heavy.GetBonds():edge.SetBondDir(Chem.BondDir.NONE)
    def make_drawing(points):
        for i,(x,y) in points.items():flat.SetAtomPosition(i,Point3D(x,y,0))
        drawing=core.to_graph(heavy,layout=False,protect_wedges=False)
        remap={old['id']:a.GetProp('_drawingId') for old,a in zip(drawing['atoms'],heavy.GetAtoms())}
        for a,atom in zip(drawing['atoms'],heavy.GetAtoms()):
            a['id']=remap[a['id']]
            if atom.GetAtomicNum()==6 and atom.GetDegree()==1 and atom.GetTotalNumHs()==3:a['displayAlias']='CH3'
        original={frozenset((b['a'],b['b'])):b['id'] for b in g['bonds']}
        for b in drawing['bonds']:
            b['a']=remap[b['a']];b['b']=remap[b['b']]
            if b.get('stereoAtoms'):b['stereoAtoms']=[remap[v] for v in b['stereoAtoms']]
            b['id']=original.get(frozenset((b['a'],b['b'])),b['id'])
        drawing['depiction']='skeleton'
        return drawing
    drawing=make_drawing(regular)
    if drawn_identity(core,drawing)!=core.name_identity(source):
        drawing=make_drawing(projected)
        if drawn_identity(core,drawing)!=core.name_identity(source):raise ValueError(tr('Die reduzierte Ringdarstellung erhält die vorgegebene Konfiguration nicht.','The reduced ring view does not keep the given configuration.'))
    result['graph']=drawing;model['sourceGraph']=g;model['stereoVerified']=True
    result['ringFlip']=bool(req.get('ringFlip'))
    if kind=='chair':
        result['substituents']=[]
        for i in indices:
            p=conf.GetAtomPosition(i)
            for neighbor in m.GetAtomWithIdx(i).GetNeighbors():
                j=neighbor.GetIdx()
                if j in indices or j>=len(g['atoms']):continue
                d=conf.GetAtomPosition(j)-p
                result['substituents'].append(dict(atom=g['atoms'][j]['id'],ringAtom=g['atoms'][i]['id'],
                    position='axial' if abs(d.z)/d.Length()>.75 else 'equatorial',face='up' if d.z>0 else 'down'))
    result['stereochemistry']=[dict(number=i+1,atom=g['atoms'][i]['id'],cip=label) for i,label in Chem.FindMolChiralCenters(source,includeUnassigned=True,useLegacyImplementation=False)]
    result.update(kind=kind,verified=True,note=tr('Idealisierte Ringkonformation als Veranschaulichung; Ringatome fixiert, übrige Atome lokal optimiert. Kein stabiles Energieminimum behauptet. Konnektivität und festgelegte Stereochemie rückgeprüft.','Idealised ring conformation for illustration; ring atoms fixed, other atoms optimised locally. No stable energy minimum is claimed. Connectivity and defined stereochemistry checked back.'))
    if any(row['cip']=='?' for row in result['stereochemistry']):
        result['note']+=tr(' Für nicht festgelegte Zentren zeigt die Ansicht eine mögliche Anordnung.',' For undefined centres, the view shows one possible arrangement.')
    return result

def haworth(core,req):
    """Haworth projection of a five- or six-membered ring (furanoses, pyranoses). The ring lies flat and is seen
    obliquely from the front; the ring O sits at the back right (six-ring) or at the back (five-ring), and the ring
    is numbered clockwise seen from above, so the anomeric C1 is on the right – the textbook orientation in which D
    sugars have their CH2OH up. Each ring atom's substituents point straight up or down. The faces come from an
    embedding with the ring held planar and are checked back against the configuration."""
    g=req['graph'];source,m=prepared(core,g)
    ring=projection_ring(source,(5,6))
    if ring is None:raise ValueError(tr('Haworth unterstützt einen einzelnen gesättigten Fünf- oder Sechsring (Furanosen, Pyranosen; Kohlenstoff, auch mit O, N oder S im Ring).','Haworth supports a single saturated five- or six-membered ring (furanoses, pyranoses; carbon, also with O, N or S in the ring).'))
    size=len(ring);inside=set(ring)
    def outside(i):return [a.GetIdx() for a in m.GetAtomWithIdx(i).GetNeighbors() if a.GetIdx() not in inside]
    def hetero_outside(i):return any(m.GetAtomWithIdx(j).GetAtomicNum() not in (1,6) for j in outside(i))
    # Start at the ring O (else another ring heteroatom); go first towards the neighbour carrying an exocyclic
    # heteroatom, the anomeric carbon.
    starts=[i for i in ring if m.GetAtomWithIdx(i).GetSymbol()=='O'] or [i for i in ring if m.GetAtomWithIdx(i).GetSymbol()!='C'] or ring[:1]
    k=ring.index(starts[0]);forward=ring[k:]+ring[:k];backward=[forward[0]]+forward[:0:-1]
    order=backward if hetero_outside(backward[1]) and not hetero_outside(forward[1]) else forward
    # Top view, x to the right, y to the back, z up; clockwise from above.
    angles=[60,0,-60,-120,180,120] if size==6 else [90,18,-54,-126,162]
    radius=1.45 if size==6 else 1.45/(2*math.sin(math.pi/5))
    target={i:Point3D(radius*math.cos(math.radians(t)),radius*math.sin(math.radians(t)),0.) for i,t in zip(order,angles)}
    embedded,_,_=fit_ring(m,order,target)
    conf=embedded.GetConformer()
    rows=[]
    for i in order:
        up=[];down=[]
        for j in outside(i):
            (up if conf.GetAtomPosition(j).z>conf.GetAtomPosition(i).z else down).append(j)
        if len(up)>1 or len(down)>1:raise ValueError(tr('Ein Ringatom hat zwei Substituenten auf derselben Ringseite; die Haworth-Ansicht ist hier nicht eindeutig.','A ring atom has two substituents on the same side of the ring; the Haworth view is not unambiguous here.'))
        atom=m.GetAtomWithIdx(i)
        rows.append(dict(atom=g['atoms'][i]['id'],element=atom.GetSymbol(),up=up[0] if up else None,down=down[0] if down else None))
    # Independent check: an idealised flat ring with every substituent straight up or down must give back each
    # ring stereocentre's configuration.
    check=Chem.Mol(m);flat=Chem.Conformer(m.GetNumAtoms());flat.Set3D(True)
    for i in range(m.GetNumAtoms()):flat.SetAtomPosition(i,Point3D(50.+i*3.,50.,50.))
    for row,i in zip(rows,order):
        p=target[i];flat.SetAtomPosition(i,p);outward=np.array([p.x,p.y])/radius
        for key,sign in (('up',1),('down',-1)):
            if row[key] is not None:flat.SetAtomPosition(row[key],Point3D(p.x+.5*outward[0],p.y+.5*outward[1],sign*1.1))
    check.RemoveAllConformers();check.AddConformer(flat);Chem.AssignAtomChiralTagsFromStructure(check,replaceExistingTags=True)
    for i in order:
        tag=m.GetAtomWithIdx(i).GetChiralTag()
        if tag in (Chem.ChiralType.CHI_TETRAHEDRAL_CW,Chem.ChiralType.CHI_TETRAHEDRAL_CCW) and check.GetAtomWithIdx(i).GetChiralTag()!=tag:
            raise ValueError(tr('Die Haworth-Projektion besteht die unabhängige Paritätsprüfung nicht.','The Haworth projection fails the independent parity check.'))
    def label(centre,j):return branch_label(m,centre,j) if j is not None else ''
    ring_rows=[dict(atom=row['atom'],element=row['element'],up=label(i,row['up']),down=label(i,row['down'])) for row,i in zip(rows,order)]
    # D/L and α/β as taught: D when the CH2OH (exocyclic carbon) on the last ring carbon points up; α when the
    # anomeric OH is on the other face than that group, β on the same face.
    family=None
    if m.GetAtomWithIdx(order[0]).GetSymbol()=='O':
        last=rows[-1];carbons=[(key,last[key]) for key in ('up','down') if last[key] is not None and m.GetAtomWithIdx(last[key]).GetAtomicNum()==6]
        if len(carbons)==1:
            face=carbons[0][0];first=rows[1]
            anomeric=[key for key in ('up','down') if first[key] is not None and m.GetAtomWithIdx(first[key]).GetSymbol()=='O']
            family=dict(letter='D' if face=='up' else 'L',anomer=(('β' if anomeric[0]==face else 'α') if len(anomeric)==1 else None),
                        ring=tr('Pyranose','Pyranose') if size==6 else tr('Furanose','Furanose'))
    unknown=[i+1 for i,label_ in Chem.FindMolChiralCenters(source,includeUnassigned=True,useLegacyImplementation=False) if label_=='?' and i in inside]
    note=tr('Haworth-Projektion: Ring flach, schräg von vorn gesehen, vordere Bindungen fett; Substituenten zeigen senkrecht nach oben oder unten. Ringsauerstoff hinten','Haworth projection: ring flat, seen obliquely from the front, front bonds bold; substituents point straight up or down. Ring oxygen at the back')+(tr(' rechts',' right') if size==6 else '')+tr(', Nummerierung im Uhrzeigersinn von oben gesehen. Die Ringseiten sind unabhängig rückgeprüft.',', numbering clockwise seen from above. The ring sides are checked back independently.')
    if unknown:note+=tr(' Nicht festgelegte Ringzentren: die Ansicht zeigt eine mögliche Anordnung.',' Undefined ring centres: the view shows one possible arrangement.')
    return dict(kind='haworth',size=size,ring=ring_rows,family=family,verified=True,identity=core.name_identity(source),note=note,
                stereochemistry=[dict(number=i+1,atom=g['atoms'][i]['id'],cip=label_) for i,label_ in Chem.FindMolChiralCenters(source,includeUnassigned=True,useLegacyImplementation=False)])

def run(core,req):
    return {'options':options,'newman':newman,'fischer':fischer,'chair':ring,'boat':ring,'haworth':haworth}[req.get('kind','newman')](core,req)
