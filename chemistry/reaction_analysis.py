"""Product-conditioned bounded analysis. Mapping is never treated as proof of a mechanism."""
import collections,copy,itertools,time
from i18n import tr
from rdkit import Chem
import reaction_engine

def split_components(rows):
    """A schema copy can contain several disconnected species from additive search.

    Preserve the original atom IDs for mapping overlays and retain the source
    object's ID separately for diagnostic selection.
    """
    result=[]
    for row in rows:
        if row.get('role')=='catalyst':row=dict(row,role='reagent',catalyst=True,catalystLoading=row.get('coefficient',1),coefficient=1)
        graph=row.get('graph') or {};atoms=graph.get('atoms',[]);adj={a['id']:[] for a in atoms}
        for b in graph.get('bonds',[]):
            if b['a'] in adj and b['b'] in adj:adj[b['a']].append(b['b']);adj[b['b']].append(b['a'])
        parts=[];seen=set()
        for a in atoms:
            if a['id'] in seen:continue
            stack=[a['id']];part=set()
            while stack:
                n=stack.pop()
                if n in part:continue
                part.add(n);seen.add(n);stack.extend(adj[n])
            parts.append(part)
        if len(parts)<2:result.append(row);continue
        for i,part in enumerate(parts):
            g=copy.deepcopy(graph);g['atoms']=[a for a in g['atoms'] if a['id'] in part];g['bonds']=[b for b in g['bonds'] if b['a'] in part and b['b'] in part]
            result.append(dict(row,id=row['id']+'#component'+str(i),originalObject=row['id'],graph=g,name=(row.get('name') or tr('Molekülgruppe','Molecule group'))+tr(' · Bestandteil ',' · component ')+str(i+1)))
    return result

def fragments(core,rows):
    out=collections.Counter()
    for row in rows:
        m=core.from_graph(row['graph'])
        for a in m.GetAtoms():a.SetAtomMapNum(0)
        for part in Chem.GetMolFrags(m,asMols=True,sanitizeFrags=True):out[core.name_identity(Chem.RemoveHs(part))]+=1
    return out

def analyze(core,req):
    start=time.monotonic();items=req.get('items',[])
    if len(items)>16:raise ValueError(tr('Die automatische Schrittanalyse unterstützt bis zu 16 Komponenten pro Pfeil.','The automatic step analysis supports up to 16 components per arrow.'))
    items=split_components(items)
    issues=[];expanded=[]
    for row in items:
        if row.get('role') not in ('reactant','product','reagent'):
            issues.append(dict(code='role',object=row.get('originalObject',row['id']),message=(row.get('name') or tr('Molekül','Molecule'))+tr(': an den Edukt-, Produkt- oder Bedingungsanschluss eines Pfeils andocken.',': dock to the starting material, product or condition connection of an arrow.')));continue
        check=core.validate_graph(row['graph'])
        if not check.get('valid') or check.get('empty'):
            issues.append(dict(code='structure',object=row.get('originalObject',row['id']),message=(row.get('name') or tr('Molekül','Molecule'))+tr(': Struktur vervollständigen.',': complete the structure.'),details=check.get('issues',[])));continue
        factor=float(row.get('coefficient',1))
        if not factor.is_integer() or not 1<=factor<=6:
            issues.append(dict(code='factor',object=row['id'],message=tr('Für die Schrittanalyse ganzzahlige Faktoren von 1 bis 6 verwenden.','For the step analysis, use whole-number factors from 1 to 6.')));continue
        expanded.extend([row]*int(factor))
    left=[r for r in expanded if r['role']=='reactant'];right=[r for r in expanded if r['role']=='product'];agents=[r for r in expanded if r['role']=='reagent']
    base=dict(issues=issues,candidates=[],missingInputs=[],counts=dict(reactants=len(left),products=len(right),agents=len(agents)),local=True)
    if issues or not left or not right:
        if not left:issues.append(dict(code='reactants',message=tr('Mindestens ein Edukt am Pfeilanfang fehlt.','At least one starting material at the start of the arrow is missing.')))
        if not right:issues.append(dict(code='products',message=tr('Mindestens ein Produkt am Pfeilende fehlt.','At least one product at the end of the arrow is missing.')))
        return dict(base,status='incomplete',summary=tr('Schema noch nicht vollständig verbunden.','The scheme is not fully connected yet.'),searchComplete=True)
    try:base['balance']=core.check_reaction(left+right)
    except Exception as e:issues.append(dict(code='balance',message=str(e)))
    target=fragments(core,right);pool=left+agents
    if len(pool)>10:return dict(base,status='limited',summary=tr('Mehr als zehn Ausgangskomponenten: einen einzelnen Reaktionsschritt abtrennen.','More than ten starting components: separate a single reaction step.'),searchComplete=False)
    import radical_mechanisms
    attempts=0;seen=set();candidates=radical_mechanisms.candidates(core,left,right);near=[];complete=True
    for row in reaction_engine.catalog(core,{})['entries']:
        if attempts>=96 or time.monotonic()-start>9:complete=False;break
        matches=reaction_engine.input_matches(core,dict(kind=row['id'],items=pool))['matches']
        if not matches:continue
        missing=[row['roles'][i] for i,m in enumerate(matches) if not m];proposed=[];rule_pool=pool
        if missing:
            if len(missing)==1 and sum(bool(m) for m in matches)>0:
                near.append(dict(label=row['label'],roles=missing,possible=True));index=next(i for i,m in enumerate(matches) if not m)
                exemplar=row['example'][index];m=Chem.MolFromSmiles(exemplar)
                if m is None:continue
                role='reagent' if 'katalysator' in missing[0].lower() else 'reactant'
                virtual=dict(id='proposed-'+row['id'],name=reaction_engine.EXAMPLE_NAMES.get(exemplar,exemplar),role=role,graph=core.to_graph(m))
                rule_pool=pool+[virtual];matches[index]=[len(pool)];proposed=[dict(role=missing[0],name=virtual['name'],graph=virtual['graph'],**core.information(m))]
            else:continue
        for indices in itertools.islice(itertools.product(*matches),24):
            if len(set(indices))!=len(indices):continue
            if attempts>=96 or time.monotonic()-start>9:complete=False;break
            inputs=[rule_pool[i] for i in indices];request=dict(kind=row['id'],items=inputs)
            try:options=core.run(dict(action='mechanismOptions',**request))['candidates']
            except Exception:continue
            for site in options[:6]:
                attempts+=1
                try:preview=core.run(dict(action='mechanismPreview',candidate=site['id'],**request));pred=fragments(core,preview['products'])
                except Exception:continue
                # A catalyst drawn at the conditions port can be unchanged on both sides.
                agent_counter=fragments(core,[r for r in inputs if r['role']=='reagent'])
                for key,count in agent_counter.items():
                    removable=min(count,max(0,pred[key]-target[key]));pred[key]-=removable
                    if not pred[key]:del pred[key]
                shared=sum((pred&target).values())
                if not shared:continue
                extra=target-pred;missing_products=pred-target
                unused=[pool[i] for i in range(len(left)) if i not in indices]
                if extra:continue
                key=(row['id'],tuple(sorted(pred.items())),tuple(sorted(target.items())))
                if key in seen:continue
                seen.add(key)
                def described(counter):return [dict(count=n,graph=core.to_graph(Chem.MolFromSmiles(s)),**core.information(Chem.MolFromSmiles(s))) for s,n in counter.items()]
                exact=not missing_products and not unused and not proposed
                candidates.append(dict(id=str(len(candidates)),label=row['label'],mode=preview.get('mode','mechanism'),exact=exact,missingReactants=proposed,missingProducts=described(missing_products),unusedInputs=[r.get('name') or tr('Edukt','Starting material') for r in unused],inputIds=[r['id'] for r in inputs],preview=preview,conditions=row.get('conditions',''),score=shared*10-int(bool(missing_products))*3-len(unused)*5-len(proposed)*4))
    candidates.sort(key=lambda x:(not x['exact'],-x['score']))
    exact=[c for c in candidates if c['exact']]
    base.update(candidates=candidates[:8],missingInputs=near[:6] if not candidates else [],searchComplete=complete,attempts=attempts,seconds=round(time.monotonic()-start,3))
    if len(exact)==1:status='matched';summary=tr('Ein formaler Weg passt zu den gezeichneten Produkten.','One formal route fits the drawn products.')
    elif len(exact)>1:status='ambiguous';summary=tr('Mehrere formale Wege passen. Bedingungen oder experimentelle Angaben entscheiden.','Several formal routes fit. Conditions or experimental data decide.')
    elif candidates:status='incomplete';summary=tr('Die Hauptprodukte passen zu einem formalen Weg; Komponenten oder Nebenprodukte fehlen.','The main products fit a formal route; components or by-products are missing.')
    else:
        status='unsupported';summary=tr('Kein geprüfter Detailweg für diese gezeichnete Umwandlung gefunden. Keine Elektronenpfeile erfunden.','No checked detailed route found for this drawn conversion. No electron arrows were invented.')
        if base.get('balance',{}).get('balanced') and len(expanded)==len(items) and sum(len(r['graph']['atoms']) for r in left+right)<=80:
            try:
                base['netMapping']=core.run(dict(action='automaticAtomMapping',items=left+right))
                originals={row['id']:row.get('originalObject',row['id']) for row in left+right}
                for assignment in base['netMapping'].get('assignments',[]):assignment['object']=originals.get(assignment['object'],assignment['object'])
            except Exception as e:base['mappingNote']=str(e)
    if not complete:summary+=tr(' Die Suche hat ihre Zeit-/Ergebnisgrenze erreicht; weitere Wege sind möglich.',' The search reached its time/result limit; further routes are possible.')
    return dict(base,status=status,summary=summary,note=tr('Produktspezifischer Abgleich im lokalen Regelsatz. Ein passender formaler Weg beweist weder experimentellen Mechanismus noch Selektivität. Angezeigte Bedingungen sind Annahmen und wurden nicht aus dem Produkt bewiesen.','Product-specific comparison in the local rule set. A matching formal route proves neither the experimental mechanism nor selectivity. The conditions shown are assumptions and were not proven from the product.'))

