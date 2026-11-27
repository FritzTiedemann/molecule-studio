"""Derived orthographic illustrations; the source graph remains the chemical authority."""
import math
from i18n import tr
import numpy as np
from rdkit import Chem
from rdkit.Geometry import Point3D

def project(engine, req):
    source=req['graph']; mol=engine.from_graph(source)
    if mol.GetNumHeavyAtoms()>160: raise ValueError(tr('Die räumliche Zeichnung ist auf 160 schwere Atome begrenzt.','The spatial drawing is limited to 160 heavy atoms.'))
    if len(Chem.GetMolFrags(mol))!=1: raise ValueError(tr('Für eine räumliche Zeichnung zuerst einen zusammenhängenden Bestandteil wählen.','For a spatial drawing, choose one connected part first.'))
    original_identity=engine.name_identity(mol)
    model=req.get('model') or engine.conformer(source)
    m=Chem.AddHs(mol); xyz=np.array([[a[k] for k in ('x','y','z')] for a in model['atoms']],dtype=float);xyz-=xyz.mean(axis=0)
    if req.get('model') is not None:
        if model.get('sourceIdentity')!=original_identity or model.get('sourceAtomIds')!=[a['id'] for a in source['atoms']]:raise ValueError(tr('Das 3D-Modell gehört nicht zur aktuellen Struktur.','The 3D model does not belong to the current structure.'))
        if len(model.get('atoms',[]))!=m.GetNumAtoms() or [a.get('element') for a in model['atoms']]!=[a.GetSymbol() for a in m.GetAtoms()] or not np.isfinite(xyz).all() or np.abs(xyz).max()>10000:raise ValueError(tr('Ungültige 3D-Atomzuordnung.','Invalid 3D atom assignment.'))
        if sorted(tuple(sorted((b.get('a',-1),b.get('b',-1)))) for b in model.get('bonds',[]))!=sorted(tuple(sorted((b.GetBeginAtomIdx(),b.GetEndAtomIdx()))) for b in m.GetBonds()):raise ValueError(tr('Der 3D-Bindungsgraph stimmt nicht mit der Quelle überein.','The 3D bond graph does not match the source.'))
    from projections import drawn_identity, verify_model
    verify_model(m,model)
    edges=[(b.GetBeginAtomIdx(),b.GetEndAtomIdx()) for b in m.GetBonds()]
    if not edges:raise ValueError(tr('Die Kameraansicht benötigt mindestens eine Bindung.','The camera view needs at least one bond.'))
    def rotation(yaw,pitch,roll):
        y,p,r=np.radians([yaw,pitch,roll]);cy,sy,cp,sp,cr,sr=np.cos(y),np.sin(y),np.cos(p),np.sin(p),np.cos(r),np.sin(r)
        return np.array([[cr,-sr,0],[sr,cr,0],[0,0,1]])@np.array([[1,0,0],[0,cp,-sp],[0,sp,cp]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])
    basis=req.get('cameraBasis');camera_rotation=None
    if basis is not None:
        camera_rotation=np.asarray(basis,dtype=float)
        if camera_rotation.shape!=(3,3) or not np.isfinite(camera_rotation).all() or not np.allclose(camera_rotation@camera_rotation.T,np.eye(3),atol=1e-4) or not np.isclose(np.linalg.det(camera_rotation),1,atol=1e-4):raise ValueError(tr('Ungültige oder gespiegelte Kamerabasis.','Invalid or mirrored camera basis.'))
    chosen=req.get('orientation')
    if chosen is not None:
        if not isinstance(chosen,dict) or any(not isinstance(chosen.get(k),(float,int)) or not math.isfinite(chosen[k]) or abs(chosen[k])>3600 for k in ('yaw','pitch','roll')):raise ValueError(tr('Ungültiger Blickwinkel.','Invalid viewing angle.'))
        candidates=[chosen]
    elif camera_rotation is not None:candidates=[dict(yaw=0,pitch=0,roll=0)]
    else:candidates=[dict(yaw=y,pitch=p,roll=0) for y in (15,45,75,105,135) for p in (15,35,55,75)]
    best=None
    for orient in candidates:
        v=xyz@(camera_rotation if camera_rotation is not None else rotation(**orient)).T
        lengths=np.array([np.linalg.norm(v[a,:2]-v[b,:2]) for a,b in edges]);median=float(np.median(lengths))
        if median<.01:continue
        # Avoid collapsed bonds and unrelated atoms covering each other.
        distances=np.linalg.norm(v[:,None,:2]-v[None,:,:2],axis=2);np.fill_diagonal(distances,100)
        penalty=float(np.maximum(0,.48-lengths/median).sum()*20+np.maximum(0,.4-distances/median).sum())
        if best is None or penalty<best[0]:best=(penalty,v,orient,median)
    if best is None:raise ValueError(tr('Keine lesbare räumliche Projektion gefunden.','No readable spatial projection found.'))
    _,v,orient,median=best;v*=(1 if req.get('editable') else 1.9)/median
    source_bonds={frozenset((b['a'],b['b'])):b for b in source['bonds']}
    def flat_graph(flat):
        count=flat.GetNumAtoms()
        conf=Chem.Conformer(count);conf.Set3D(False)
        for i,p in enumerate(v[:count]):conf.SetAtomPosition(i,Point3D(float(p[0]),float(p[1]),0))
        flat.RemoveAllConformers();flat.AddConformer(conf)
        for b in flat.GetBonds():b.SetBondDir(Chem.BondDir.NONE)
        graph=engine.to_graph(flat,layout=False)
        ids={a['id']:source['atoms'][i]['id'] if i<len(source['atoms']) else 'spatialH_'+str(i) for i,a in enumerate(graph['atoms'])}
        for i,a in enumerate(graph['atoms']):
            a['id']=ids[a['id']]
            if i>=len(source['atoms']):
                neighbor=flat.GetAtomWithIdx(i).GetNeighbors()[0].GetIdx()
                a['displayOwner']=source['atoms'][neighbor]['id']
        for b in graph['bonds']:
            b['a']=ids[b['a']];b['b']=ids[b['b']];b['stereoAtoms']=[ids[x] for x in b.get('stereoAtoms',[])]
            key=frozenset((b['a'],b['b']))
            if key in source_bonds:b['id']=source_bonds[key]['id']
            else:b['displayOwner']=b['a'] if not b['a'].startswith('spatialH_') else b['b']
        graph['inferDoubleStereo']=False
        return graph
    view=flat_graph(m)
    unknown={i for i,label in Chem.FindMolChiralCenters(m,includeUnassigned=True,useLegacyImplementation=False) if label=='?'}
    known={i for i,label in Chem.FindMolChiralCenters(m,includeUnassigned=True,useLegacyImplementation=False) if label!='?'}
    # Depth cues at non-stereogenic tetrahedral atoms do not assign configuration.
    # Known stereocenters use RDKit wedges, checked by a complete identity round trip below.
    for atom in m.GetAtoms():
        i=atom.GetIdx()
        if i in unknown or i in known or atom.GetHybridization()!=Chem.HybridizationType.SP3 or atom.GetDegree()!=4:continue
        bonds=[b for b in atom.GetBonds() if b.GetBondType()==Chem.BondType.SINGLE and b.GetOtherAtomIdx(i) not in known|unknown]
        ranked=sorted(bonds,key=lambda b:v[b.GetOtherAtomIdx(i),2]-v[i,2])
        for b in ([ranked[0],ranked[-1]] if len(ranked)>1 else ranked):
            out=view['bonds'][b.GetIdx()];j=b.GetOtherAtomIdx(i)
            if out.get('style') in ('wedge','hash'):continue
            out['a']=view['atoms'][i]['id'];out['b']=view['atoms'][j]['id'];out['style']='wedge' if v[j,2]>v[i,2] else 'hash'
    for i in unknown:
        for b in view['bonds']:
            if b['a']==view['atoms'][i]['id'] and b['style'] in ('wedge','hash'):b['style']='plain'
        edge=next((b for b in view['bonds'] if b['a']==view['atoms'][i]['id'] and b['order']==1 and b['style']=='plain'),None)
        if edge is not None:edge['style']='wavy'
    view['inferDoubleStereo']=False
    if engine.name_identity(engine.from_graph(view))!=original_identity:
        # Extra depth cues may conflict in a compact projection: keep the validated conventional wedges.
        for b in view['bonds']:
            if b['style'] in ('wedge','hash') and b['a'] not in {view['atoms'][i]['id'] for i in known}:b['style']='plain'
        if engine.name_identity(engine.from_graph(view))!=original_identity:raise ValueError(tr('Die räumliche Projektion würde die Stereochemie verändern. Bitte die normale 2D-Zeichnung verwenden.','The spatial projection would change the stereochemistry. Please use the normal 2D drawing.'))
    show_all=bool(req.get('allHydrogens',mol.GetNumHeavyAtoms()<=3))
    for i,a in enumerate(view['atoms']):
        if i>=len(source['atoms']):a['displayHidden']=not show_all and m.GetAtomWithIdx(i).GetNeighbors()[0].GetIdx() not in known|unknown
    for i,a in enumerate(view['atoms']):
        if a['element']!='H':a['displayHs']=sum(1 for n in m.GetAtomWithIdx(i).GetNeighbors() if view['atoms'][n.GetIdx()].get('displayHidden'))
    if req.get('editable'):
        # Reassign visible wedges on the source graph once the generated H atoms are removed.
        reduced=flat_graph(Chem.Mol(mol))
        if drawn_identity(engine,reduced)==original_identity:view=reduced
        elif drawn_identity(engine,view)!=original_identity:
            raise ValueError(tr('Die Kameraposition ergibt keine eindeutige Stereodarstellung. Drehe das Modell leicht und versuche es erneut.','The camera position gives no unique stereo representation. Turn the model slightly and try again.'))
    # Hidden atoms stay in the derived model, not in the rendered chemical verification graph.
    return dict(graph=view,orientation=orient,cameraBasis=camera_rotation.tolist() if camera_rotation is not None else None,allHydrogens=show_all,sourceIdentity=original_identity,method=model['method'],converged=model['converged'],unknownCenters=len(unknown),
                note=tr('Berechneter Konformer als räumliche 2D-Zeichnung. Unbestimmte Stereozentren bleiben unbestimmt (Wellenbindung). Keine experimentelle Geometrie.','Calculated conformer as a spatial 2D drawing. Undefined stereocentres stay undefined (wavy bond). Not an experimental geometry.'),model=model)
