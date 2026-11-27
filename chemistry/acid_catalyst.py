"""Bind a real Brønsted catalyst to a certified acid shuttle.
Only explicit proton transfers are adapted; every state and arrow is revalidated.
This is a conditional teaching pathway, not a prediction of rate or selectivity.
"""
import copy
from i18n import tr
from rdkit import Chem
import electron_protocol as ep
from mechanism_frames import frame

def parse(s):
    p=Chem.SmilesParserParams();p.removeHs=False
    return Chem.MolFromSmiles(s,p)

def donor(fragment):
    """Recognized acid sites, not an arbitrary O-H in any named catalyst."""
    patterns=['[O+;H3]','[S](=[O])(=[O])-[O;H1]','[P](=[O])(-[O])-[O;H1]','[Cl,Br,I;H1]']
    for text in patterns:
        for match in fragment.GetSubstructMatches(Chem.MolFromSmarts(text)):
            a=fragment.GetAtomWithIdx(match[-1])
            for h in a.GetNeighbors():
                if h.GetAtomicNum()==1 and h.GetIsotope()==0:return h.GetAtomMapNum(),a.GetAtomMapNum(),a.GetFormalCharge()
    return None

def bind(core,data,rows):
    acids=[r for r in rows if r.get('role')=='catalyst' and 0<float(r.get('coefficient',1))<=6]
    if not data.get('steps') or data.get('network'):return data,False
    initial=parse(data['steps'][0]['electronValidation']['states']['before'])
    fragments=Chem.GetMolFrags(initial,asMols=True)
    options=[]
    for row in acids:
        key=ep.identity(core.from_graph(row['graph']))
        carriers=[m for m in fragments if ep.identity(m)==key]
        if len(carriers)==1 and donor(carriers[0]):options.append((row,carriers[0],donor(carriers[0])))
    # Do not arbitrarily select between several chemically active acid catalysts.
    if len(options)!=1:return data,False
    row,carrier,(removed,site,base_charge)=options[0]
    free=[m.GetAtomWithIdx(0).GetAtomMapNum() for m in fragments if m.GetNumAtoms()==1 and m.GetAtomWithIdx(0).GetAtomicNum()==1 and Chem.GetFormalCharge(m)==1]
    import assistant_chemistry as ac
    frames=[]
    if len(free)==1:
        shuttle=free[0]
        def adapt(m):
            rw=Chem.RWMol(m);ix={a.GetAtomMapNum():a.GetIdx() for a in rw.GetAtoms()}
            if any(n not in ix for n in (removed,site,shuttle)):raise ValueError(tr('Katalysatorzuordnung geht im Schrittmodell verloren.','The catalyst assignment is lost in the step model.'))
            free_ids=[a.GetAtomMapNum() for a in rw.GetAtoms() if a.GetAtomicNum()==1 and a.GetDegree()==0 and a.GetFormalCharge()==1]
            if len(free_ids)>1:raise ValueError(tr('Mehrere freie Protonen sind für diesen Säureshuttle nicht eindeutig.','Several free protons are ambiguous for this acid shuttle.'))
            free_id=free_ids[0] if free_ids else None
            rw.RemoveAtom(ix[removed]);ix={a.GetAtomMapNum():a.GetIdx() for a in rw.GetAtoms()}
            if free_id is not None:
                rw.GetAtomWithIdx(ix[free_id]).SetFormalCharge(0);rw.AddBond(ix[site],ix[free_id],Chem.BondType.SINGLE)
            else:rw.GetAtomWithIdx(ix[site]).SetFormalCharge(base_charge-1)
            n=rw.GetMol();Chem.SanitizeMol(n);return n,free_id
        for i,step in enumerate(data['steps']):
            cert=step['electronValidation'];old,wasfree=adapt(parse(cert['states']['before']));new,isfree=adapt(parse(cert['states']['after']))
            moves=[(tuple(op['source']),tuple(op['sink']),op['electrons']) for op in cert['operations']]
            if wasfree!=isfree:
                if wasfree is not None:moves.append((('bond',*sorted((site,wasfree))),('atom',site),2))
                if isfree is not None:moves.append((('atom',site),('bond',*sorted((site,isfree))),2))
            frames.append(frame(core,old,new,ac._drawing_moves(old,moves),step['label'],i))
    elif not free:
        # A real acid may activate an alcohol while HX supplies the halide and
        # replenishes the acid. Split that explicit first transfer into two
        # certified transfers, rather than carrying the declared catalyst unchanged.
        cert=data['steps'][0]['electronValidation'];ops=cert['operations'];atoms={a.GetAtomMapNum():a for a in initial.GetAtoms()}
        candidates=[]
        for op in ops:
            source,sink=op['source'],op['sink']
            if op['electrons']!=2 or source[0]!='atom' or sink[0]!='bond' or source[1] not in sink[1:]:continue
            acceptor=source[1];h=next((n for n in sink[1:] if n!=acceptor),None)
            if h not in atoms or atoms[h].GetAtomicNum()!=1 or atoms[h].GetIsotope() or atoms[acceptor].GetAtomicNum()!=8:continue
            if atoms[h].GetDegree()!=1:continue
            hx=atoms[h].GetNeighbors()[0]
            if hx.GetAtomicNum() not in (17,35,53) or h==removed:continue
            if len(ops)==2 and any(o['electrons']==2 and set(o['source'][1:])=={h,hx.GetAtomMapNum()} and o['sink']==['atom',hx.GetAtomMapNum()] for o in ops):candidates.append((acceptor,h,hx.GetAtomMapNum()))
        if len(candidates)!=1:return data,False
        acceptor,h,hx=candidates[0]
        transfers=[
            (tr('Aktivierung durch ','Activation by ')+row.get('name',tr('Säurekatalysator','Acid catalyst')),[dict(source=[acceptor],sink=[acceptor,removed],electrons=2),dict(source=[site,removed],sink=[site],electrons=2)]),
            (tr('Halogenid freisetzen und Säure regenerieren','Release the halide and regenerate the acid'),[dict(source=[site],sink=[site,h],electrons=2),dict(source=[hx,h],sink=[hx],electrons=2)])]
        current=initial
        for label,moves in transfers:
            after,decoded,_=ep.execute(current,moves);frames.append(frame(core,current,after,ac._drawing_moves(current,decoded),label,len(frames)));current=after
        def swap(m):
            for a in m.GetAtoms():
                n=a.GetAtomMapNum()
                if n==h:a.SetAtomMapNum(removed)
                elif n==removed:a.SetAtomMapNum(h)
            return m
        expected=swap(parse(cert['states']['after']))
        if Chem.MolToSmiles(current)!=Chem.MolToSmiles(expected):raise ValueError(tr('Säurevermittelte Aktivierung erreicht nicht den geprüften Zwischenzustand.','Acid-mediated activation does not reach the checked intermediate.'))
        mapping={h:removed,removed:h}
        for step in data['steps'][1:]:
            cert=step['electronValidation'];old=swap(parse(cert['states']['before']));new=swap(parse(cert['states']['after']))
            def remap(ref):
                ids=[mapping.get(n,n) for n in ref[1:]]
                return (ref[0],*(sorted(ids) if ref[0]=='bond' else ids))
            moves=[(remap(op['source']),remap(op['sink']),op['electrons']) for op in cert['operations']]
            frames.append(frame(core,old,new,ac._drawing_moves(old,moves),step['label'],len(frames)))
    else:return data,False
    result=copy.deepcopy(data);result.update(steps=frames,sources=frames[0]['sources'],products=frames[-1]['products'],flows=frames[0]['flows'],conditions=row.get('name',tr('Brønsted-Säure','Brønsted acid'))+tr(' · Katalyse',' · catalysis'))
    result['notes']=result.get('notes',[])+[tr('Der angegebene Brønsted-Säurekatalysator ist durch explizite Protonenübertragungen beteiligt und wird als gleiche chemische Spezies zurückgebildet. Austauschbare H können dabei wechseln. Alle Pfeile und Zustände sind formal geprüft; Säuregleichgewichte, Konkurrenzreaktionen und Umsatz sind nicht berechnet.','The given Brønsted acid catalyst takes part through explicit proton transfers and is re-formed as the same chemical species. Exchangeable H can change in the process. All arrows and states are formally checked; acid equilibria, competing reactions and conversion are not calculated.')]
    return result,True
