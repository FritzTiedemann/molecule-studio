"""Calculated charges always include every H. No LLM numeric assignments."""
import math
from i18n import tr
from rdkit import Chem
from rdkit.Chem import rdPartialCharges
METHOD='Gasteiger–Marsili · 12 Iterationen'
def calculate(core,graph):
    m=core.from_graph(graph)
    if not m.GetNumAtoms():raise ValueError(tr('Zuerst eine Struktur zeichnen.','Draw a structure first.'))
    if any(b.get('kind','covalent')!='covalent' for b in graph['bonds']):raise ValueError(tr('Für Koordinations- und Kontaktverbände steht dieses Partialladungsmodell nicht zur Verfügung. δ-Zeichen können manuell gesetzt werden.','This partial charge model is not available for coordination and contact assemblies. δ signs can be set by hand.'))
    full=Chem.AddHs(m)
    try:rdPartialCharges.ComputeGasteigerCharges(full,nIter=12,throwOnParamFailure=True)
    except Exception:raise ValueError(tr('Für diese Elemente fehlen Gasteiger-Parameter. Keine Nullwerte als Rechnung ausgeben.','Gasteiger parameters are missing for these elements. Zero values are not output as a calculation.'))
    values=[float(a.GetProp('_GasteigerCharge')) for a in full.GetAtoms()]
    if not all(math.isfinite(v) for v in values):raise ValueError(tr('Das Partialladungsmodell liefert für diese Struktur keine endlichen Werte.','The partial charge model gives no finite values for this structure.'))
    charge=Chem.GetFormalCharge(full)
    if abs(sum(values)-charge)>1e-4:raise ValueError(tr('Die berechneten Partialladungen erfüllen die Gesamtladungsbilanz nicht.','The calculated partial charges do not satisfy the total charge balance.'))
    ids=[a['id'] for a in graph['atoms']];counts={}
    rows=[]
    for i,a in enumerate(full.GetAtoms()):
        parent=a.GetNeighbors()[0].GetIdx() if i>=len(ids) else None
        if parent is not None:counts[parent]=counts.get(parent,0)+1
        rows.append(dict(id=ids[i] if i<len(ids) else 'hydrogen:'+ids[parent]+':'+str(counts[parent]),element=a.GetSymbol(),parentAtom=ids[parent] if parent is not None else None,value=values[i],formalCharge=a.GetFormalCharge()))
    suggested=set()
    for b in full.GetBonds():
        a,z=b.GetBeginAtom(),b.GetEndAtom()
        if a.GetAtomicNum()==z.GetAtomicNum() or set((a.GetAtomicNum(),z.GetAtomicNum()))=={1,6}:continue
        if abs(values[a.GetIdx()]-values[z.GetIdx()])<.12:continue
        for v in (a,z):
            if v.GetIdx()<len(ids) and v.GetFormalCharge()==0 and abs(values[v.GetIdx()])>=.025:suggested.add(ids[v.GetIdx()])
    return dict(suggestedAtoms=sorted(suggested),method=METHOD,atoms=rows,totalCharge=charge,sum=sum(values),units='e',note=tr('Modellabhängige Partialladungen, keine Formalladungen. Alle H sind in Rechnung und Bilanz enthalten. Nicht für quantitative Vorhersagen von Reaktivität.','Model-dependent partial charges, not formal charges. All H are included in the calculation and the balance. Not for quantitative predictions of reactivity.'))
def context(core,graph):
    try:
        data=calculate(core,graph)
        return dict(method=data['method'],atoms=data['atoms'],totalCharge=data['totalCharge'])
    except ValueError as e:return dict(available=False,reason=str(e))

def mapped(m):
    try:
        full=Chem.AddHs(Chem.Mol(m));rdPartialCharges.ComputeGasteigerCharges(full,nIter=12,throwOnParamFailure=True)
        values={a.GetAtomMapNum():float(a.GetProp('_GasteigerCharge')) for a in full.GetAtoms() if a.GetAtomMapNum()}
        return values if all(math.isfinite(v) for v in values.values()) else {}
    except Exception:return {}

def drawing_policy(core,graph):
    data=calculate(core,graph);hyd={}
    for a in data['atoms']:
        if a['parentAtom']:hyd.setdefault(a['parentAtom'],[]).append(a['value'])
    return dict(visible=False,mode='delta',values={a['id']:a['value'] for a in data['atoms'] if not a['parentAtom']},hydrogenValues=hyd,eligible=data['suggestedAtoms'],method=data['method'])
