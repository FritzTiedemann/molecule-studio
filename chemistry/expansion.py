"""Local workbench operations. Display aliases never replace the molecular graph."""
import io, math, json
from i18n import tr
from collections import Counter
from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors, rdChemReactions

GROUPS = [('Boc','*C(=O)OC(C)(C)C'),('TMS','*[Si](C)(C)C'),('tBu','*C(C)(C)C'),
          ('Ph','*c1ccccc1'),('Ac','*C(C)=O'),('Et','*CC'),('Me','*C')]

def aliases(core,req):
    g=req['graph'];m=core.from_graph(g);ids=[a['id'] for a in g['atoms']]
    selection=set(req.get('atoms',[]));result=[];seen=set()
    for label,smiles in GROUPS:
        fragment=Chem.MolFromSmiles(smiles);query=Chem.RWMol(Chem.MolFromSmarts(Chem.MolToSmarts(fragment)))
        query.ReplaceAtom(0,Chem.MolFromSmarts('*').GetAtomWithIdx(0));query=query.GetMol()
        # A wildcard in SMARTS, with all remaining atoms checked against the real fragment.
        for match in m.GetSubstructMatches(query,uniquify=True,maxMatches=256,useChirality=True):
            part=set(match[1:]);key=(label,tuple(sorted(part)))
            if key in seen or (selection and selection!={ids[i] for i in part}):continue
            boundary=[b for b in m.GetBonds() if (b.GetBeginAtomIdx() in part)!=(b.GetEndAtomIdx() in part)]
            if len(boundary)!=1 or boundary[0].GetBondType()!=Chem.BondType.SINGLE:continue
            anchor=match[1]
            if anchor not in (boundary[0].GetBeginAtomIdx(),boundary[0].GetEndAtomIdx()):continue
            good=True
            for j,i in enumerate(match[1:],1):
                a=m.GetAtomWithIdx(i);ref=fragment.GetAtomWithIdx(j)
                if (a.GetSymbol(),a.GetIsotope(),a.GetFormalCharge(),a.GetNumRadicalElectrons(),a.GetTotalNumHs())!=(ref.GetSymbol(),0,ref.GetFormalCharge(),0,ref.GetTotalNumHs()) or a.GetChiralTag()!=Chem.ChiralType.CHI_UNSPECIFIED:good=False
            if not good:continue
            seen.add(key);result.append(dict(label=label,anchor=ids[anchor],atoms=[ids[i] for i in match[1:]]))
    return dict(groups=result,identity=core.name_identity(m))

def search(core,req):
    query=core.from_graph(req['graph']);mode=req.get('mode','substructure');stereo=bool(req.get('stereo',True))
    if mode not in ('exact','substructure'):raise ValueError(tr('Unbekannte Struktursuche.','Unknown structure search.'))
    if not stereo:Chem.RemoveStereochemistry(query)
    query=Chem.RemoveHs(query);key=core.name_identity(query);hits=[];errors=[]
    for row in req.get('items',[])[:2000]:
        try:
            m=Chem.RemoveHs(core.from_graph(row['graph']))
            # Preserve the source IDs even when explicit hydrogens have been removed.
            raw=core.from_graph(row['graph'])
            for i,a in enumerate(raw.GetAtoms()):a.SetProp('_studioID',row['graph']['atoms'][i]['id'])
            m=Chem.RemoveHs(raw)
            if not stereo:Chem.RemoveStereochemistry(m)
            if mode=='exact' and core.name_identity(m)!=key:continue
            matches=m.GetSubstructMatches(query,uniquify=True,useChirality=stereo,maxMatches=128)
            if matches:hits.append(dict(id=row['id'],atoms=sorted({m.GetAtomWithIdx(i).GetProp('_studioID') for match in matches for i in match}),matches=len(matches)))
        except Exception as e:errors.append(dict(id=row.get('id'),error=str(e)))
    return dict(hits=hits,errors=errors,local=True,stereo=stereo)

def numeric(value,label,minimum=0,maximum=1e12):
    if isinstance(value,bool):raise ValueError(label+tr(' muss eine Zahl sein.',' must be a number.'))
    try:n=float(value)
    except Exception:raise ValueError(label+tr(' muss eine Zahl sein.',' must be a number.'))
    if not math.isfinite(n) or not minimum<=n<=maximum:raise ValueError(label+tr(' liegt außerhalb des erlaubten Bereichs.',' is outside the allowed range.'))
    return n

UNITS={'g':1.,'mg':1e-3,'µg':1e-6,'mol':1.,'mmol':1e-3,'µmol':1e-6,'L':1.,'mL':1e-3,'µL':1e-6,'mol/L':1.,'mmol/L':1e-3}

def quantities(core,req):
    rows=[];warnings=[]
    for row in req.get('items',[])[:100]:
        _,_,formula,mass=core.composition(row['graph']);role=row.get('role','reactant')
        if role not in ('reactant','product','reagent','catalyst'):raise ValueError(tr('Unbekannte Reaktionsrolle.','Unknown reaction role.'))
        coefficient=numeric(row.get('coefficient',1),tr('Stöchiometrischer Faktor','Stoichiometric factor'),1e-9,1e6)
        q=row.get('quantity',{});mode=q.get('mode','amount');amount=None
        purity=numeric(q.get('purity',100),tr('Reinheit (%)','Purity (%)'),0.000001,100)/100
        value=q.get('value')
        if value not in (None,''):
            value=numeric(value,tr('Menge','Amount'));unit=q.get('unit',{'amount':'mmol','mass':'mg','solution':'mL','liquid':'mL','equivalents':'eq'}.get(mode))
            allowed={'amount':('mol','mmol','µmol'),'mass':('g','mg','µg'),'solution':('L','mL','µL'),'liquid':('L','mL','µL'),'equivalents':('eq',)}
            if mode not in allowed or unit not in allowed[mode]:raise ValueError(tr('Unpassende Einheit für die Mengenangabe.','Unsuitable unit for the amount.'))
            if mode=='amount':amount=value*UNITS[unit]*purity
            elif mode=='mass':amount=value*UNITS[unit]/mass*purity
            elif mode=='solution':
                cu=q.get('concentrationUnit','mol/L')
                if cu not in ('mol/L','mmol/L'):raise ValueError(tr('Konzentration benötigt mol/L oder mmol/L.','Concentration needs mol/L or mmol/L.'))
                amount=value*UNITS[unit]*numeric(q.get('concentration'),tr('Konzentration','Concentration'))*UNITS[cu]*purity
            elif mode=='liquid':amount=value*UNITS[unit]*1000*numeric(q.get('density'),tr('Dichte (g/mL)','Density (g/mL)'),1e-9,100)/mass*purity
        rows.append(dict(id=row['id'],role=role,coefficient=coefficient,molarMass=mass,mol=amount,mode=mode,quantity=q,formula=formula))
    base=next((r for r in rows if r['id']==req.get('reference') and r['role']=='reactant' and r['mol'] is not None and r['mol']>0),None)
    for r in rows:
        if r['mode']=='equivalents' and r['quantity'].get('value') not in (None,''):
            if not base:raise ValueError(tr('Für Äquivalente ein Edukt mit bekannter Stoffmenge als Bezug wählen.','For equivalents, choose a starting material with a known amount as the reference.'))
            r['mol']=base['mol']*numeric(r['quantity']['value'],tr('Äquivalente','Equivalents'))*numeric(r['quantity'].get('purity',100),tr('Reinheit (%)','Purity (%)'),0.000001,100)/100
    reactants=[r for r in rows if r['role']=='reactant'];known=[r for r in reactants if r['mol'] is not None]
    complete=bool(reactants) and len(known)==len(reactants)
    extent=min((r['mol']/r['coefficient'] for r in known),default=None) if complete else None
    limiting=[r['id'] for r in known if extent is not None and math.isclose(r['mol']/r['coefficient'],extent,rel_tol=1e-8,abs_tol=1e-15)]
    balance=core.check_reaction(req.get('items',[]))
    if not complete:warnings.append(tr('Für die theoretische Ausbeute Mengen aller Edukte eingeben. Reagenzien werden dabei nicht mitgezählt.','For the theoretical yield, enter amounts for all starting materials. Reagents are not counted.'))
    if not balance['balanced']:warnings.append(tr('Die Gleichung ist nicht vollständig ausgeglichen. Theoretische Mengen sind vorläufig und hängen von den zugewiesenen Rollen und Faktoren ab.','The equation is not fully balanced. Theoretical amounts are provisional and depend on the assigned roles and factors.'))
    for r in rows:
        r['mmol']=r['mol']*1000 if r['mol'] is not None else None
        r['mg']=r['mol']*r['molarMass']*1000 if r['mol'] is not None else None
        r['equivalents']=r['mol']/base['mol'] if base and r['mol'] is not None else None
        r['theoreticalMol']=extent*r['coefficient'] if r['role']=='product' and extent is not None else None
        r['theoreticalMg']=r['theoreticalMol']*r['molarMass']*1000 if r['theoreticalMol'] is not None else None
        r['yieldPercent']=r['mol']/r['theoreticalMol']*100 if r['mol'] is not None and r['theoreticalMol'] else None
        if r['yieldPercent'] is not None and r['yieldPercent']>100.0001:warnings.append(tr('Eine berechnete Ausbeute liegt über 100 %. Menge, Reinheit, Reaktionsfaktoren und mögliche Verunreinigungen prüfen.','A calculated yield is above 100 %. Check the amount, purity, reaction factors and possible impurities.'))
    return dict(rows=rows,limiting=limiting,complete=complete,balanced=balance['balanced'],warnings=warnings,local=True)

def mapping(core,req):
    sides={'reactant':{},'product':{}};bonds={'reactant':{},'product':{}};errors=[];unmapped=[]
    for row in req.get('items',[])[:100]:
        role=row.get('role','reactant')
        if role in ('reagent','catalyst'):continue
        if role not in sides:raise ValueError(tr('Unbekannte Reaktionsrolle.','Unknown reaction role.'))
        if numeric(row.get('coefficient',1),tr('Stöchiometrischer Faktor','Stoichiometric factor'),1e-9,1e6)!=1:raise ValueError(tr('Für Atomzuordnungen jede beteiligte Molekülkopie separat mit Faktor 1 zeichnen. Ein Faktor größer als 1 beschreibt mehrere Atomsätze.','For atom mappings, draw each involved molecule copy separately with factor 1. A factor greater than 1 describes several sets of atoms.'))
        m=core.from_graph(row['graph']);byid={}
        for i,a in enumerate(row['graph']['atoms']):
            number=a.get('atomMap',0)
            if not number:unmapped.append(dict(object=row['id'],atom=a['id']));continue
            if isinstance(number,bool) or not isinstance(number,int) or not 1<=number<=9999:raise ValueError(tr('Atomnummern müssen ganze Zahlen von 1 bis 9999 sein.','Atom numbers must be whole numbers from 1 to 9999.'))
            if number in sides[role]:errors.append(tr('Atomnummer ','Atom number ')+str(number)+tr(' ist auf der ',' is on the ')+(tr('Edukt','starting material') if role=='reactant' else tr('Produkt','product'))+tr('seite mehrfach vergeben.',' side more than once.'))
            atom=m.GetAtomWithIdx(i);byid[a['id']]=number
            sides[role][number]=dict(element=atom.GetSymbol(),isotope=atom.GetIsotope(),charge=atom.GetFormalCharge(),object=row['id'],atom=a['id'])
        for i,b in enumerate(row['graph']['bonds']):
            if b['a'] in byid and b['b'] in byid:
                key=tuple(sorted((byid[b['a']],byid[b['b']])))
                bonds[role][key]=dict(order=str(m.GetBondWithIdx(i).GetBondType()),object=row['id'],bond=b['id'])
    left,right=sides.values()
    for n in left.keys() & right.keys():
        if (left[n]['element'],left[n]['isotope'])!=(right[n]['element'],right[n]['isotope']):errors.append(tr('Atomnummer ','Atom number ')+str(n)+tr(': Element oder Isotop stimmt zwischen Edukt und Produkt nicht überein.',': element or isotope does not match between starting material and product.'))
    missing=sorted(left.keys() ^ right.keys());changes=[]
    for key in sorted(bonds['reactant'].keys() | bonds['product'].keys()):
        a=bonds['reactant'].get(key);b=bonds['product'].get(key)
        if (a or {}).get('order')!=(b or {}).get('order'):changes.append(dict(atoms=key,before=a,after=b,kind='formed' if not a else 'broken' if not b else 'order'))
    chargeChanges=[dict(number=n,before=left[n]['charge'],after=right[n]['charge']) for n in left.keys() & right.keys() if left[n]['charge']!=right[n]['charge']]
    return dict(valid=not errors,complete=not unmapped and not missing and bool(left) and bool(right),errors=errors,unmapped=unmapped,missing=missing,changes=changes,chargeChanges=chargeChanges)

def reaction_file(core,req):
    action=req['action']
    if action=='importRXN':
        text=req['text']
        if len(text)>4_000_000:raise ValueError(tr('Reaktionsdatei ist zu groß.','The reaction file is too large.'))
        rxn=rdChemReactions.ReactionFromRxnBlock(text,sanitize=True,removeHs=False,strictParsing=True)
        if rxn is None:raise ValueError(tr('RXN-Datei konnte nicht gelesen werden.','The RXN file could not be read.'))
        if rxn.GetNumReactantTemplates()+rxn.GetNumProductTemplates()+rxn.GetNumAgentTemplates()>100:raise ValueError(tr('RXN-Import unterstützt bis zu 100 Komponenten pro Reaktion.','RXN import supports up to 100 components per reaction.'))
        rows=[]
        for role,mols in [('reactant',rxn.GetReactants()),('product',rxn.GetProducts()),('reagent',rxn.GetAgents())]:
            for m in mols:
                Chem.SanitizeMol(m);numbers=[a.GetAtomMapNum() for a in m.GetAtoms()]
                for a in m.GetAtoms():a.SetAtomMapNum(0)
                g=core.to_graph(m)
                for a,n in zip(g['atoms'],numbers):
                    if n:a['atomMap']=n
                rows.append(dict(name=m.GetProp('_Name') if m.HasProp('_Name') else '',role=role,coefficient=1,graph=g,**core.information(m)))
        if not rows:raise ValueError(tr('RXN-Datei enthält keine Komponenten.','The RXN file contains no components.'))
        return dict(items=rows)
    rxn=rdChemReactions.ChemicalReaction()
    if not any(x.get('role','reactant')=='product' for x in req.get('items',[])):raise ValueError(tr('Zum RXN-Export mindestens ein Produkt zuweisen.','Assign at least one product for RXN export.'))
    for row in req.get('items',[])[:100]:
        if float(row.get('coefficient',1))!=1:raise ValueError(tr('RXN speichert hier keine stöchiometrischen Faktoren. Für verlustfreie Mengenangaben die Projektdatei verwenden; Faktoren vor dem RXN-Export auf 1 setzen.','RXN does not store stoichiometric factors here. For lossless amounts use the project file; set the factors to 1 before the RXN export.'))
        m=core.from_graph(row['graph'])
        core.bonding.ensure_ctab_stereo(m)
        for i,a in enumerate(row['graph']['atoms']):m.GetAtomWithIdx(i).SetAtomMapNum(int(a.get('atomMap',0)))
        role=row.get('role','reactant')
        {'reactant':rxn.AddReactantTemplate,'product':rxn.AddProductTemplate,'reagent':rxn.AddAgentTemplate,'catalyst':rxn.AddAgentTemplate}[role](m)
    audit=mapping(core,req)
    if not audit['valid']:raise ValueError('; '.join(audit['errors']))
    return dict(text=rdChemReactions.ReactionToV3KRxnBlock(rxn,separateAgents=True))


def sdf(core,req):
    if not req.get('items'):raise ValueError(tr('Das Projekt enthält noch keine Molekülstrukturen für den SDF-Export.','The project contains no molecule structures for the SDF export yet.'))
    rows=[];skipped=0
    for row in req['items']:
        g=row.get('graph')
        if not isinstance(g,dict) or not isinstance(g.get('atoms'),list):raise ValueError(tr('Eine Struktur enthält keinen gültigen Atomgraphen.','A structure contains no valid atom graph.'))
        if not g['atoms']:skipped+=1
        else:rows.append(row)
    if not rows:raise ValueError(tr('Mindestens eine Molekülstruktur zeichnen. Leere Zeichnungen sind keine SDF-Moleküle.','Draw at least one molecule structure. Empty drawings are not SDF molecules.'))
    buf=io.StringIO();writer=Chem.SDWriter(buf)
    for row in rows:
        m=core.from_graph(row['graph']);core.bonding.ensure_ctab_stereo(m);m.SetProp('_Name',str(row.get('name',tr('Molekül','Molecule')))[:500]);writer.write(m)
    writer.close();return dict(text=buf.getvalue(),count=len(rows),skippedEmpty=skipped)

def tautomer(core,req):
    from rdkit.Chem.MolStandardize import rdMolStandardize
    import variants
    g=req['graph'];m=core.from_graph(g);limit=max(1,min(64,int(req.get('limit',32))))
    if m.GetNumAtoms()>80 or len(Chem.GetMolFrags(m))!=1 or any(a.GetAtomicNum()==1 or a.GetNumRadicalElectrons() for a in m.GetAtoms()):raise ValueError(tr('Tautomere: ein zusammenhängendes, geschlossenschaliges Molekül bis 80 Atome verwenden. Explizit gezeichnete H (insbesondere D/T) zuerst unverändert erhalten; ihre Umlagerung wird hier nicht automatisch unterstützt.','Tautomers: use one connected, closed-shell molecule of up to 80 atoms. Keep explicitly drawn H (especially D/T) unchanged first; their rearrangement is not supported automatically here.'))
    enum=rdMolStandardize.TautomerEnumerator();enum.SetMaxTautomers(limit+1);enum.SetMaxTransforms(1000)
    enum.SetRemoveSp3Stereo(True);enum.SetRemoveBondStereo(True);enum.SetReassignStereo(True)
    result=enum.Enumerate(m);items=[];base=Chem.Mol(m);Chem.Kekulize(base,clearAromaticFlags=True)
    for n in sorted(result,key=core.name_identity)[:limit]:
        if variants.inventory(n)!=variants.inventory(m):raise ValueError(tr('Tautomer verletzt Atom-/Isotopen-/Ladungserhalt.','The tautomer violates conservation of atoms/isotopes/charge.'))
        v=Chem.Mol(n)
        for b in v.GetBonds():b.SetBondDir(Chem.BondDir.NONE)
        graph=core.to_graph(v,layout=True,original=g,protect_wedges=False)
        if core.name_identity(core.from_graph(graph))!=core.name_identity(n):raise ValueError(tr('Die Tautomerzeichnung besteht die Stereo-Rückprüfung nicht.','The tautomer drawing fails the stereo back-check.'))
        changedH=[dict(atom=g['atoms'][i]['id'],before=a.GetTotalNumHs(),after=n.GetAtomWithIdx(i).GetTotalNumHs()) for i,a in enumerate(m.GetAtoms()) if a.GetTotalNumHs()!=n.GetAtomWithIdx(i).GetTotalNumHs()]
        changedB=[g['bonds'][i]['id'] for i,b in enumerate(base.GetBonds()) if str(b.GetBondType())!=str(core.from_graph(graph).GetBondWithIdx(i).GetBondType()) and not (m.GetBondWithIdx(i).GetIsAromatic() and n.GetBondWithIdx(i).GetIsAromatic())]
        items.append(dict(graph=graph,name=tr('Tautomer ','Tautomer ')+str(len(items)+1),verified=False,source=tr('RDKit · lokale Tautomerregeln','RDKit · local tautomer rules'),isOriginal=core.name_identity(n)==core.name_identity(m),changedH=changedH,changedBonds=changedB,**core.information(n)))
    complete=str(result.status)=='Completed' and len(result)<=limit
    return dict(kind='tautomer',items=items,complete=complete,total=len(items) if complete else None,formula=rdMolDescriptors.CalcMolFormula(m),local=True,nameGraph=g,
                notes=[tr('Regelbasierte Tautomere; keine Gleichgewichtsanteile, Energierangfolge oder pH-Prognose. Protonierungszustände sind ein eigener Berechnungsschritt.','Rule-based tautomers; no equilibrium fractions, energy ranking or pH prediction. Protonation states are a separate calculation step.'),tr('H-Verschiebungen und Bindungsänderungen werden markiert. An umlagernden Zentren kann Stereochemie entfallen; unbeteiligte Zentren bleiben erhalten.','H shifts and bond changes are marked. Stereochemistry can be lost at rearranging centres; uninvolved centres are kept.'),tr('Begrenzt auf 80 Atome, 1000 Umwandlungen und die gewählte Ergebniszahl.','Limited to 80 atoms, 1000 conversions and the chosen number of results.')])

def run(core,req):
    maximum={'structureSearch':2000,'reactionQuantities':100,'atomMapping':100,'exportRXN':100,'exportSDF':500}.get(req['action'])
    if maximum is not None and (not isinstance(req.get('items'),list) or len(req['items'])>maximum):raise ValueError(tr('Diese Berechnung unterstützt höchstens ','This calculation supports at most ')+str(maximum)+tr(' Einträge. Die Auswahl wurde nicht teilweise verarbeitet.',' entries. The selection was not processed partially.'))
    return {'abbreviations':aliases,'structureSearch':search,'reactionQuantities':quantities,'atomMapping':mapping,
            'exportRXN':reaction_file,'importRXN':reaction_file,'exportSDF':sdf,'tautomers':tautomer}[req['action']](core,req)
