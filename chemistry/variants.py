"""Bounded, locally validated structure enumeration. Network is an explicit second step."""
from collections import Counter
from i18n import tr
from functools import lru_cache
from rdkit import Chem
from rdkit.Chem import rdMolDescriptors
from rdkit.Chem.EnumerateStereoisomers import EnumerateStereoisomers, StereoEnumerationOptions, GetStereoisomerCount
import urllib.parse

def canonical(m):
    return Chem.MolToSmiles(Chem.RemoveHs(m),isomericSmiles=True)

def inventory(m):
    h=Chem.AddHs(m)
    return (tuple(sorted(Counter((a.GetAtomicNum(),a.GetIsotope()) for a in h.GetAtoms()).items())),Chem.GetFormalCharge(m),sum(a.GetNumRadicalElectrons() for a in m.GetAtoms()),len(Chem.GetMolFrags(m)))

def topology(m):
    """Sigma graph plus atom-bound hydrogen counts, invariant to electron displacement."""
    m=Chem.RemoveHs(m);out=Chem.Mol(m);Chem.RemoveStereochemistry(out)
    for a,original in zip(out.GetAtoms(),m.GetAtoms()):
        a.SetIsAromatic(False);a.SetFormalCharge(0);a.SetNumRadicalElectrons(0)
        a.SetNumExplicitHs(original.GetTotalNumHs());a.SetNoImplicit(True)
    for b in out.GetBonds():b.SetIsAromatic(False);b.SetBondType(Chem.BondType.SINGLE)
    out.UpdatePropertyCache(strict=False)
    return Chem.MolToSmiles(out,isomericSmiles=True)

def electron_key(m):
    return (tuple((a.GetFormalCharge(),a.GetNumRadicalElectrons()) for a in m.GetAtoms()),tuple(int(b.GetBondTypeAsDouble()) for b in m.GetBonds()))

def resonance_invariant(m):
    return (tuple((a.GetAtomicNum(),a.GetIsotope(),a.GetTotalNumHs()) for a in m.GetAtoms()),tuple(sorted(tuple(sorted((b.GetBeginAtomIdx(),b.GetEndAtomIdx()))) for b in m.GetBonds())),Chem.GetFormalCharge(m))

def raw_resonance(m):
    out=Chem.Mol(m)
    for a in out.GetAtoms():a.SetIsAromatic(False)
    for b in out.GetBonds():b.SetIsAromatic(False)
    out.UpdatePropertyCache(strict=False)
    return out

@lru_cache(maxsize=24)
def saturated_trees(carbons,oxygens):
    states={'C':Chem.MolFromSmiles('C')}
    # Carbon trees: deleting a terminal carbon reaches a smaller tree.
    for _ in range(1,carbons):
        grown={}
        for m in states.values():
            for a in m.GetAtoms():
                if a.GetDegree()>=4:continue
                rw=Chem.RWMol(m);j=rw.AddAtom(Chem.Atom('C'));rw.AddBond(a.GetIdx(),j,Chem.BondType.SINGLE)
                n=rw.GetMol();Chem.SanitizeMol(n);grown[canonical(n)]=n
        states=grown
    # Removing a terminal O, or suppressing an internal degree-2 O, is reversible.
    for _ in range(oxygens):
        grown={}
        for m in states.values():
            for a in m.GetAtoms():
                if a.GetDegree()>=(4 if a.GetSymbol()=='C' else 2):continue
                rw=Chem.RWMol(m);j=rw.AddAtom(Chem.Atom('O'));rw.AddBond(a.GetIdx(),j,Chem.BondType.SINGLE)
                n=rw.GetMol();Chem.SanitizeMol(n);grown[canonical(n)]=n
            for b in m.GetBonds():
                rw=Chem.RWMol(m);a,z=b.GetBeginAtomIdx(),b.GetEndAtomIdx();rw.RemoveBond(a,z);j=rw.AddAtom(Chem.Atom('O'));rw.AddBond(a,j,Chem.BondType.SINGLE);rw.AddBond(j,z,Chem.BondType.SINGLE)
                n=rw.GetMol();Chem.SanitizeMol(n);grown[canonical(n)]=n
        states=grown
        if len(states)>10000:raise ValueError(tr('Der lokale Suchraum überschreitet die Berechnungsgrenze.','The local search space exceeds the calculation limit.'))
    return tuple(sorted(states))

def local_domain(m):
    if len(Chem.GetMolFrags(m))!=1 or Chem.GetFormalCharge(m) or any(a.GetFormalCharge() or a.GetIsotope() or a.GetNumRadicalElectrons() for a in m.GetAtoms()):return None
    m=Chem.RemoveHs(m);counts=Counter(a.GetSymbol() for a in m.GetAtoms())
    if set(counts)-{'C','O'} or not 1<=counts['C']<=8 or counts['O']>2:return None
    if m.GetRingInfo().NumRings() or any(b.GetBondType()!=Chem.BondType.SINGLE for b in m.GetBonds()):return None
    if sum(a.GetTotalNumHs() for a in m.GetAtoms())!=2*counts['C']+2:return None
    return counts['C'],counts['O']

def item(core,m,kind,index,source,original=None,preserve=False):
    if kind=='stereo':
        m=Chem.Mol(m)
        # Enumerating an already wedged source changes tags, not its old drawing directions.
        for b in m.GetBonds():
            if b.GetBondDir() in (Chem.BondDir.BEGINWEDGE,Chem.BondDir.BEGINDASH):b.SetBondDir(Chem.BondDir.NONE)
        Chem.AssignStereochemistry(m,cleanIt=False,force=True)
        Chem.SetDoubleBondNeighborDirections(m)
    g=core.to_graph(m,layout=not preserve,original=original,preserve_resonance=preserve)
    back=core.from_graph(g)
    if inventory(back)!=inventory(m):raise ValueError(tr('Eine erzeugte Struktur besteht die lokale Summenformel-/Ladungsprüfung nicht.','A generated structure fails the local formula/charge check.'))
    if not preserve and canonical(back)!=canonical(m):raise ValueError(tr('Stereochemie der erzeugten Zeichnung besteht die Rückprüfung nicht.','The stereochemistry of the generated drawing fails the back-check.'))
    if preserve and resonance_invariant(back)!=resonance_invariant(m):raise ValueError(tr('Die Grenzstruktur würde Atomgerüst oder Wasserstoffpositionen verändern.','The resonance structure would change the atom skeleton or hydrogen positions.'))
    return dict(id=str(index),name={'stereo':tr('Stereoisomer','Stereoisomer'),'constitutional':tr('Konstitutionsisomer','Constitutional isomer'),'resonance':tr('Grenzstruktur','Resonance structure')}[kind]+' '+str(index),graph=g,source=source,locallyValidated=True,**core.information(back))

def calculate(core,req):
    g=req['graph'];check=core.validate_graph(g)
    if not check['valid'] or check.get('empty'):raise ValueError(tr('Zuerst eine gültige, nicht leere Struktur zeichnen.','Draw a valid, non-empty structure first.'))
    m=core.from_graph(g);kind=req.get('kind','stereo');limit=max(1,min(64,int(req.get('limit',32))))
    if m.GetNumAtoms()>120:raise ValueError(tr('Diese Berechnung ist auf 120 Atome begrenzt.','This calculation is limited to 120 atoms.'))
    if len(Chem.GetMolFrags(m))>1 and (kind!='resonance' or check.get('componentKind')!='ionic'):raise ValueError(tr('Für Isomere zuerst einen einzelnen zusammenhängenden Bestandteil auswählen.','For isomers, choose a single connected part first.'))
    if any(a.GetNumRadicalElectrons() for a in m.GetAtoms()):raise ValueError(tr('Die Isomerie-/Mesomerieberechnung für offene Schalen ist noch nicht ausreichend abgesichert. Radikale werden hier nicht automatisch variiert.','The isomer/resonance calculation for open shells is not yet safeguarded enough. Radicals are not varied automatically here.'))
    results=[];complete=False;notes=[];total=None;name_graph=g
    if kind=='stereo':
        options=StereoEnumerationOptions(onlyUnassigned=bool(req.get('preserveSpecified',False)),unique=True,maxIsomers=limit+1,rand=42)
        upper=GetStereoisomerCount(m,options)
        variants=list(EnumerateStereoisomers(m,options=options))
        variants.sort(key=canonical);complete=len(variants)<=limit and upper<=limit+1
        total=len(variants) if complete else None
        for n in variants[:limit]:
            r=item(core,n,kind,len(results)+1,tr('RDKit · lokal · Stereochemie rückgeprüft','RDKit · local · stereochemistry checked back'));r['isOriginal']=canonical(n)==canonical(m);results.append(r)
        notes.append(tr('Formale tetraedrische und E/Z-Stereoisomere. Keine Aussage über Isolierbarkeit, Stabilität oder alle Arten von Atropisomerie.','Formal tetrahedral and E/Z stereoisomers. Nothing is said about isolability, stability or all kinds of atropisomerism.'))
        if not complete:notes.append(tr('Die Aufzählung ist begrenzt; Symmetrie und der Suchraum können weitere Varianten enthalten. Angezeigt wird eine reproduzierbare Auswahl.','The enumeration is limited; symmetry and the search space may contain further variants. A reproducible selection is shown.'))
    elif kind=='constitutional':
        domain=local_domain(m);pool=[]
        import science
        generated=science.maygen(core,m)
        if generated is not None:
            pool=generated;complete=True;notes.append(tr('MAYGEN: formale zusammenhängende Konstitutionen mit C(4), N(3), O(2), H(1), bis C7 und 8 schweren Atomen, ohne Ladungen, Isotope oder Radikale. Ringe und Mehrfachbindungen sind enthalten. Keine Stabilitäts- oder Isolierbarkeitsprüfung. Stereoisomere werden zusammengefasst.','MAYGEN: formal connected constitutions with C(4), N(3), O(2), H(1), up to C7 and 8 heavy atoms, without charges, isotopes or radicals. Rings and multiple bonds are included. No stability or isolability check. Stereoisomers are combined.'))
        elif domain:
            pool=[(Chem.MolFromSmiles(s),tr('Lokal vollständig erzeugter C/H/O-Baumgraph','C/H/O tree graph generated completely locally')) for s in saturated_trees(*domain)]
            complete=True;notes.append(tr('Vollständig im Bereich: neutrale, geschlossenschalige, acyclische, gesättigte C/H/O-Verbindungen bis C8 und O2, ohne formale Atomladungen, mit C-Valenz 4 und O-Valenz 2. Stereoisomere werden hier zusammengefasst; auch Peroxide können enthalten sein.','Complete within range: neutral, closed-shell, acyclic, saturated C/H/O compounds up to C8 and O2, without formal atom charges, with C valence 4 and O valence 2. Stereoisomers are combined here; peroxides may also be included.'))
        else:
            notes.append(tr('Für diese Stoffklasse ist keine vollständige lokale Konstitutionsisomer-Aufzählung implementiert. Angezeigt werden lokal gefundene, geprüfte Kandidaten; eine Datenbank ist ebenfalls nicht vollständig.','No complete local enumeration of constitutional isomers is implemented for this class of substances. Locally found, checked candidates are shown; a database is not complete either.'))
        pool += [(Chem.MolFromSmiles(s),tr('Lokaler Stoffkatalog','Local substance catalogue')) for _,_,s,_ in core.CATALOG]
        for c in req.get('pool',[])[:500]:
            try:pool.append((core.from_graph(c['graph']),tr('Lokale Projekte / gespeicherte Datenbank','Local projects / saved database')))
            except Exception:continue
        key=topology(m);seen={key};valid=[]
        for n,origin in pool:
            if n is None or inventory(n)!=inventory(m):continue
            Chem.RemoveStereochemistry(n);k=topology(n)
            if k in seen:continue
            seen.add(k);valid.append((n,origin))
        valid.sort(key=lambda pair:canonical(pair[0]));total=len(valid) if complete else None
        complete=complete and len(valid)<=limit
        for n,origin in valid[:limit]:results.append(item(core,n,kind,len(results)+1,origin))
        if total is not None and total>limit:notes.append(tr('Die Anzeige ist begrenzt; ','The display is limited; ')+str(total)+tr(' weitere Konstitutionen wurden lokal berechnet.',' further constitutions were calculated locally.'))
    elif kind=='resonance':
        supplier=Chem.ResonanceMolSupplier(m,flags=Chem.KEKULE_ALL|Chem.ALLOW_CHARGE_SEPARATION,maxStructs=limit+1)
        raw=[raw_resonance(n) for n in supplier];source=Chem.Mol(m);Chem.Kekulize(source,clearAromaticFlags=True)
        raw.insert(0,source);seen=set();invariant=resonance_invariant(m);good=[]
        for n in raw:
            k=electron_key(n)
            if k in seen:continue
            if resonance_invariant(n)!=invariant:continue
            seen.add(k);good.append(n)
        # Never feed a higher-charge contributor to naming if a conventional form exists.
        if good:name_graph=core.to_graph(min(good,key=lambda n:sum(abs(a.GetFormalCharge()) for a in n.GetAtoms())),layout=False,original=g,preserve_resonance=True)
        for n in good[:limit]:results.append(item(core,n,kind,len(results)+1,tr('RDKit · lokal · Atomgerüst/H-Positionen geprüft','RDKit · local · atom skeleton/H positions checked'),original=g,preserve=True))
        notes += [tr('Mesomere Grenzstrukturen beschreiben denselben Stoff und haben einen gemeinsamen Stoffnamen. Atomzuordnung und H-Positionen bleiben erhalten. Keine Tautomere und kein chemisches Gleichgewicht.','Resonance structures describe the same substance and share one substance name. Atom mapping and H positions are kept. No tautomers and no chemical equilibrium.'), tr('Berechnet werden vom lokalen Resonanzmodell unterstützte Grenzstrukturen einschließlich Kekulé-Formen. Die Liste ist nicht allgemein vollständig; Beiträge und Energien werden nicht gewichtet. Einzelne polarisierte Carbonylformen und Radikalsysteme sind nicht abgedeckt.','Calculated are resonance structures supported by the local resonance model, including Kekulé forms. The list is not generally complete; contributions and energies are not weighted. Some polarised carbonyl forms and radical systems are not covered.')]
        if len(good)>limit or len(supplier)>limit:notes.append(tr('Die maximale Ergebniszahl wurde erreicht; weitere Grenzstrukturen können fehlen.','The maximum number of results was reached; further resonance structures may be missing.'))
    else:raise ValueError(tr('Unbekannte Isomerie-Auswahl.','Unknown isomer choice.'))
    return dict(kind=kind,items=results,complete=complete,total=total,notes=notes,formula=check['formula'],local=True,nameGraph=name_graph)

def verified_name(core,req):
    return core.resolve_structure(req['graph'],bool(req.get('compareOnline')))

def database_compare(core,req):
    """Additional same-formula candidates: each validated locally before presentation."""
    m=core.from_graph(req['graph']);formula=rdMolDescriptors.CalcMolFormula(m);source=topology(m);seen={source};items=[];domain=local_domain(m)
    if len(Chem.GetMolFrags(m))!=1:raise ValueError(tr('Der Datenbankvergleich benötigt einen einzelnen Bestandteil.','The database comparison needs a single part.'))
    try:
        data=core.fetch(core.PUB+'fastformula/'+urllib.parse.quote(formula,safe='')+'/cids/JSON?MaxRecords=96')
        cids=data.get('IdentifierList',{}).get('CID',[])[:96]
        if cids:
            props=core.fetch(core.PUB+'cid/'+','.join(map(str,cids))+'/'+core.PROPS)['PropertyTable']['Properties']
            for p in props:
                n=Chem.MolFromSmiles(p.get('SMILES') or p.get('ConnectivitySMILES',''))
                if n is None or inventory(n)!=inventory(m):continue
                if domain and local_domain(n)!=domain:continue
                Chem.RemoveStereochemistry(n);k=topology(n)
                if k in seen:continue
                seen.add(k);r=item(core,n,'constitutional',len(items)+1,tr('PubChem-Kandidat · lokal strukturell geprüft','PubChem candidate · structure checked locally'));r['cid']=p['CID'];items.append(r)
                if len(items)>=64:break
        return dict(items=items,complete=False,online=True,note=tr('Zusätzliche PubChem-Kandidaten zur Summenformel; lokal auf Atom-/Isotopenbestand, Ladung und unterschiedliche Konstitution geprüft. Im lokalen C/H/O-Bereich gelten zusätzlich dieselben Valenz- und Stoffklassenregeln. Keine vollständige Datenbankaufzählung.','Additional PubChem candidates for the formula; checked locally for atom/isotope inventory, charge and different constitution. In the local C/H/O range, the same valence and substance-class rules also apply. Not a complete database enumeration.'))
    except Exception as e:return dict(items=[],complete=False,online=True,unavailable=True,note=tr('Der zusätzliche Online-Abgleich ist nicht verfügbar. Lokale Ergebnisse bleiben erhalten.','The additional online comparison is not available. Local results are kept.'))
