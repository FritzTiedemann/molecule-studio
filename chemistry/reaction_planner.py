"""Product-conditioned completion with mandatory inputs and explicit evidence.

Neural precursor proposals, structure-derived fragments and small reagent
families share one bounded pool. Only fully forward-applied and independently
checked elementary recipes are returned as detailed mechanisms.
"""
import collections
from i18n import tr, localize
import copy
import hashlib
import itertools
import math
import time
from rdkit import Chem
import reaction_analysis
import reaction_engine
from reaction_catalog import RULES
from retrosynthesis import identity

COMMON_NAMES={'O=S=O':'Schwefeldioxid','O=S(=O)(Cl)Cl':'Sulfurylchlorid','O=S(Cl)Cl':'Thionylchlorid','C1CCCCC1':'Cyclohexan','ClC1CCCCC1':'Chlorcyclohexan','ClCl':'Chlor','BrBr':'Brom','C':'Methan','CC':'Ethan','CCC':'Propan','CCCC':'Butan','CCCO':'Propan-1-ol','CCCCO':'Butan-1-ol','CCCCCO':'Pentan-1-ol','CCCCl':'1-Chlorpropan','CCCBr':'1-Brompropan','CCCI':'1-Iodpropan','[SH-]':'Hydrogensulfidion'}
SOLVENTS = {'O', 'CO', 'CCO'}
SPECTATORS = {'[Na+]', '[K+]', '[Li+]', '[Cs+]', '[Ca+2]', '[Mg+2]'}
ACID = {'fischer', 'hydration', 'acetal', 'imine', 'enamine', 'alcohol_halide', 'alcohol_sn1', 'ether_cleavage'}
BASE = {'e2', 'saponification', 'amide_hydrolysis', 'thioester_hydrolysis', 'enolate', 'aldol', 'aldol_condensation', 'michael', 'claisen'}
PATTERNS = {
    'sn2': ['[C;X4:1]-[Cl,Br,I:2]', '[C,N,O,S,F,Cl,Br,I;-1:10]'],
    'e2': ['[C;X4:1]([Cl,Br,I:2])-[C;X4:3]-[H:4]', '[C,N,O,S;-1:10]'],
    'proton': ['[N,O,S,Cl,Br,I:1]-[H:2]', '[N,O,S;+0,-1:10]'],
    'addition': ['[C;X3:1]=[O:2]', '[C,N,O,S;-1:10]'],
}
EDITS = {
    'sn2': [('bond', 1, 2, 0), ('bond', 1, 10, 1), ('charge', 2, -1), ('charge', 10, 1)],
    'e2': [('bond', 3, 4, 0), ('bond', 1, 2, 0), ('bond', 1, 3, 2), ('bond', 10, 4, 1), ('charge', 2, -1), ('charge', 10, 1)],
    'proton': [('bond', 1, 2, 0), ('bond', 10, 2, 1), ('charge', 1, -1), ('charge', 10, 1)],
    'addition': [('bond', 1, 2, 1), ('bond', 1, 10, 1), ('charge', 2, -1), ('charge', 10, 1)],
}


def constitution(m):
    m = Chem.Mol(m)
    Chem.RemoveStereochemistry(m)
    return identity(m)


def mirror(smiles):
    """The enantiomer of a stereo identity (every tetrahedral centre inverted)."""
    m = Chem.MolFromSmiles(smiles)
    if m is None:
        return smiles
    for a in m.GetAtoms():
        if a.GetChiralTag() in (Chem.ChiralType.CHI_TETRAHEDRAL_CW, Chem.ChiralType.CHI_TETRAHEDRAL_CCW):
            a.InvertChirality()
    return identity(m)


_NEUTRAL = {}


def charged(smiles):
    m = Chem.MolFromSmiles(smiles)
    return m is not None and any(a.GetFormalCharge() for a in m.GetAtoms())


def worked_up(smiles):
    """A predicted species as the drawn product may show it after workup: a charged species in its neutral form, a
    neutral one as it is (a neutral imidic acid is not its amide: only an ion is worked up)."""
    return neutral(smiles) if charged(smiles) else smiles


def neutral(smiles):
    """A species in its neutral, canonical tautomer form: an enolate and its β-keto ester, Br⁻ and HBr, H₃O⁺ and water,
    triethylammonium and triethylamine are the same here (audit F10: the product after the usual workup)."""
    if smiles not in _NEUTRAL:
        from rdkit.Chem.MolStandardize import rdMolStandardize
        m = Chem.MolFromSmiles(smiles)
        try:
            m = rdMolStandardize.TautomerEnumerator().Canonicalize(rdMolStandardize.Uncharger().uncharge(m))
            _NEUTRAL[smiles] = identity(m)
        except Exception:
            _NEUTRAL[smiles] = smiles
    return _NEUTRAL[smiles]


def counter(rows, core, stereo=True):
    result = collections.Counter()
    for row in rows:
        mol = core.from_graph(row['graph'])
        for part in Chem.GetMolFrags(mol, asMols=True):
            result[(identity if stereo else constitution)(part)] += 1
    return result


def describe(core, smiles, role='reactant', name=None):
    m = Chem.MolFromSmiles(smiles)
    if m is None:
        raise ValueError(tr('Ungültiger Stoffvorschlag.','Invalid substance suggestion.'))
    info = core.information(m)
    return dict(id='proposal-'+hashlib.sha256(smiles.encode()).hexdigest()[:12], kind='molecule', role=role,
                name=name or COMMON_NAMES.get(smiles) or reaction_engine.EXAMPLE_NAMES.get(smiles) or info['formula']+' · '+smiles,
                graph=core.to_graph(m), **info)


def inspect(core, req):
    """Cheap automatic status. Heavy completion is always an explicit job."""
    rows = req.get('items', [])[:16]
    issues = []
    for row in rows:
        if row.get('role') not in ('reactant', 'product', 'reagent','catalyst'):
            issues.append(tr('Stoffrolle über Pfeilanschluss oder im Assistenten zuordnen.','Assign the substance role via the arrow connection or in the assistant.'))
        check = core.validate_graph(row['graph'])
        if not check.get('valid') or check.get('empty'):
            issues.append(tr('Eine Struktur muss vervollständigt werden.','A structure has to be completed.'))
    products = [r for r in rows if r.get('role') == 'product']
    left = [r for r in rows if r.get('role') == 'reactant']
    summary = tr('Vorgaben prüfen und geeignete Ergänzungen suchen.','Check the inputs and look for suitable additions.')
    status = 'ready'
    if issues:
        status, summary = 'incomplete', issues[0]
    elif not products:
        status, summary = 'incomplete', tr('Gewünschtes Produkt am Pfeilende ergänzen oder im Assistenten auswählen.','Add the desired product at the arrow end or choose it in the assistant.')
    elif not left:
        summary = tr('Zielprodukt vorgegeben. Geeignete Ausgangsstoffe und Wege suchen.','Target product given. Look for suitable starting materials and routes.')
    else:
        balance = core.check_reaction(left+products)
        summary = tr('Bilanz passt. Mögliche Mechanismen untersuchen.','The balance fits. Explore possible mechanisms.') if balance['balanced'] else tr('Bilanz noch offen. Fehlende Partner oder Nebenprodukte suchen.','The balance is still open. Look for missing partners or by-products.')
    return dict(status=status, summary=summary, issues=issues, quick=True)


def derived_fragments(products):
    """Generate possibilities, never accept these without forward verification."""
    out = []
    seen = set()
    def add(m):
        try:
            m = Chem.Mol(m)
            for a in m.GetAtoms():
                a.SetAtomMapNum(0)
                a.SetNumRadicalElectrons(0)
            m.UpdatePropertyCache(strict=True)
            Chem.SanitizeMol(m)
            if any(a.GetNumRadicalElectrons() for a in m.GetAtoms()):
                return
            key = identity(m)
            if key not in seen:
                seen.add(key)
                out.append(key)
            for atom in m.GetAtoms():
                if atom.GetAtomicNum() not in (7, 8, 16) or atom.GetFormalCharge() != 0 or atom.GetTotalNumHs() < 1:
                    continue
                variant = Chem.Mol(m)
                a = variant.GetAtomWithIdx(atom.GetIdx())
                a.SetFormalCharge(-1)
                a.SetNumExplicitHs(max(0, atom.GetTotalNumHs()-1))
                a.SetNoImplicit(True)
                Chem.SanitizeMol(variant)
                key = identity(variant)
                if key not in seen:
                    seen.add(key)
                    out.append(key)
        except Exception:
            pass
    for product in products:
        m = Chem.Mol(product)
        add(m)
        for bond in m.GetBonds():
            if bond.IsInRing() or bond.GetBondType() != Chem.BondType.SINGLE:
                continue
            a, b = bond.GetBeginAtomIdx(), bond.GetEndAtomIdx()
            if not ({m.GetAtomWithIdx(a).GetAtomicNum(), m.GetAtomWithIdx(b).GetAtomicNum()} & {7, 8, 16, 9, 17, 35, 53}):
                continue
            broken = Chem.RWMol(m)
            broken.RemoveBond(a, b)
            try:
                for fragment in Chem.GetMolFrags(broken.GetMol(), asMols=True, sanitizeFrags=False):
                    add(fragment)
            except Exception:
                pass
            # Restore a possible substrate leaving group at each carbon end.
            for carbon in (a, b):
                if m.GetAtomWithIdx(carbon).GetAtomicNum() != 6:
                    continue
                for element in (8, 17, 35, 53):
                    variant = Chem.RWMol(broken)
                    index = variant.AddAtom(Chem.Atom(element))
                    variant.AddBond(carbon, index, Chem.BondType.SINGLE)
                    try:
                        for fragment in Chem.GetMolFrags(variant.GetMol(), asMols=True, sanitizeFrags=False):
                            if any(x.GetAtomicNum() == 6 for x in fragment.GetAtoms()):
                                add(fragment)
                    except Exception:
                        pass
        # A neutral alcohol product can also have a carbonyl precursor.
        for bond in m.GetBonds():
            if bond.GetBondType() != Chem.BondType.SINGLE:
                continue
            a, b = bond.GetBeginAtom(), bond.GetEndAtom()
            carbon, oxygen = (a, b) if a.GetAtomicNum() == 6 else (b, a)
            if carbon.GetAtomicNum() == 6 and oxygen.GetAtomicNum() == 8 and oxygen.GetDegree() == 1 and carbon.GetTotalNumHs():
                variant = Chem.RWMol(m)
                variant.GetBondWithIdx(bond.GetIdx()).SetBondType(Chem.BondType.DOUBLE)
                add(variant.GetMol())
    return out[:160]


def fast_outcomes(kind, inputs, mols):
    """Cheap net-edit screen. A hit still needs the real full step generator."""
    rule = RULES.get(kind) or dict(patterns=PATTERNS[kind], steps=[dict(edits=EDITS[kind])], gate='sn2' if kind == 'sn2' else '')
    molecules = []
    number = 1
    for row in inputs:
        m = Chem.Mol(mols[row['_pool']])
        for a in m.GetAtoms():
            a.SetAtomMapNum(number)
            number += 1
        molecules.append(m)
    choices = reaction_engine.matches(rule, molecules)
    combined = molecules[0]
    for m in molecules[1:]:
        combined = Chem.CombineMols(combined, m)
    Chem.Kekulize(combined, clearAromaticFlags=True)
    for choice in choices[:6]:
        site = choice['site']
        try:
            rw = Chem.RWMol(combined)
            for step in rule['steps']:
                for op in step['edits']:
                    if op[0] == 'charge':
                        atom = rw.GetAtomWithIdx(site[op[1]])
                        atom.SetFormalCharge(atom.GetFormalCharge()+op[2])
                    else:
                        a, b, order = site[op[1]], site[op[2]], op[3]
                        edge = rw.GetBondBetweenAtoms(a, b)
                        if edge:
                            rw.RemoveBond(a, b)
                        if order:
                            rw.AddBond(a, b, {1: Chem.BondType.SINGLE, 2: Chem.BondType.DOUBLE, 3: Chem.BondType.TRIPLE}[order])
            out = rw.GetMol()
            out.UpdatePropertyCache(strict=True)
            Chem.SanitizeMol(out)
            yield collections.Counter(constitution(part) for part in Chem.GetMolFrags(out, asMols=True))
        except Exception:
            continue


def complete(core, req):
    started = time.monotonic()
    condition = req.get('condition', 'auto')
    if condition not in ('auto', 'polar', 'radical', 'acid', 'base'):
        raise ValueError(tr('Unbekannte Bedingungsauswahl.','Unknown choice of conditions.'))
    raw = copy.deepcopy(req.get('items', []))
    for row in raw:
        if row.get('role')=='catalyst':
            loading=float(row.get('coefficient',1))
            if not math.isfinite(loading) or not 0<loading<=6:raise ValueError(tr('Eine positive Katalysatormenge bis 6 molare Äquivalente angeben.','Give a positive catalyst amount of up to 6 molar equivalents.'))
            row.update(role='reagent',catalyst=True,catalystLoading=loading,coefficient=1)
    if not isinstance(raw, list) or len(raw) > 16:
        raise ValueError(tr('Bis zu 16 Stoffkarten pro Reaktion verwenden.','Use up to 16 substance cards per reaction.'))
    def factor(row):
        try:return float(row.get('coefficient',1))
        except (TypeError,ValueError):return float('nan')
    factors=[int(factor(r)) for r in raw if r.get('role')!='reagent' and math.isfinite(factor(r)) and factor(r).is_integer() and factor(r)>0]
    scale=math.gcd(*factors) if factors else 1
    if scale>1:
        for r in raw:
            if r.get('role')!='reagent':r['coefficient']=factor(r)/scale
    issues = []
    expanded = []
    for row in reaction_analysis.split_components(raw):
        if row.get('role') not in ('reactant', 'product', 'reagent','catalyst'):
            issues.append(dict(code='role', object=row['id'], message=tr('Für ','For ')+row.get('name', tr('Molekül','Molecule'))+tr(' die Rolle auswählen.',', choose the role.')))
            continue
        check = core.validate_graph(row['graph'])
        if not check.get('valid') or check.get('empty'):
            issues.append(dict(code='structure', object=row['id'], message=row.get('name', tr('Molekül','Molecule'))+tr(': Struktur vervollständigen.',': complete the structure.')))
            continue
        coefficient = factor(row)
        if not coefficient.is_integer() or not 1 <= coefficient <= 6:
            issues.append(dict(code='factor', message=tr('Ganzzahlige Faktoren von 1 bis 6 verwenden.','Use whole-number factors from 1 to 6.')))
            continue
        for i in range(int(coefficient)):
            expanded.append(dict(row, id=row['id']+'~'+str(i), coefficient=1))
    left = [r for r in expanded if r['role'] == 'reactant']
    products = [r for r in expanded if r['role'] == 'product']
    agents = [r for r in expanded if r['role'] == 'reagent']
    result = dict(candidates=[], issues=issues, condition=condition, counts=dict(reactants=len(left), products=len(products), agents=len(agents)), local=True, engineVersion=4,scaledBy=scale)
    if issues or not products:
        return dict(result, status='incomplete', summary=tr('Zielprodukt und gültige Stoffrollen ergänzen.','Add a target product and valid substance roles.'), searchComplete=True)
    if len(left) > 5:
        return dict(result, status='limited', summary=tr('Für die Ergänzungssuche bis zu fünf Substrate pro Umsetzung wählen.','For the search for additions, choose up to five substrates per conversion.'), searchComplete=False)
    spectators = [r for r in left+agents if identity(core.from_graph(r['graph'])) in SPECTATORS]
    left = [r for r in left if r not in spectators]
    agents = [r for r in agents if r not in spectators]
    target = counter(products, core)
    coarse_target = counter(products, core, False)
    neutral_target = collections.Counter({neutral(k): n for k, n in coarse_target.items()})
    molecules = [core.from_graph(r['graph']) for r in products]
    main_targets = {identity(m) for m in molecules if any(a.GetAtomicNum() == 6 for a in m.GetAtoms())}
    neural = []
    model_info = dict(available=False)
    if req.get('useRetrosynthesis', True) and condition != 'radical':
        import retrosynthesis
        for m in sorted(molecules, key=lambda m: -m.GetNumHeavyAtoms())[:2]:
            if m.GetNumHeavyAtoms() < 2:
                continue
            try:
                model_info = retrosynthesis.suggest(identity(m), limit=32, seconds=9)
                neural.extend(model_info['candidates'])
            except Exception as error:
                model_info = dict(available=False, note=tr('Vorläufersuche nicht verfügbar: ','Precursor search not available: ')+str(error))
    pool = []
    mols = []
    known = len(left)
    used_smiles = set()
    def add(row, source, virtual=False):
        m = core.from_graph(row['graph'])
        key = identity(m)
        if virtual and (key in used_smiles or key in main_targets):
            return
        used_smiles.add(key)
        row = dict(row, _pool=len(pool), _identity=key, _source=source, _virtual=virtual)
        pool.append(row)
        mols.append(Chem.AddHs(m))
    for r in left:
        add(r, 'given')
    for r in agents:
        add(r, 'given-condition')
    def add_smiles(s, source):
        try:
            add(describe(core, s), source, True)
        except Exception:
            pass
    for n in neural:
        for s in n['reactants']:
            add_smiles(s, 'AiZynth/USPTO')
    for s in derived_fragments(molecules):
        add_smiles(s, tr('Aus Zielstruktur abgeleitet','Derived from the target structure'))
    for s in ['[H+]', '[OH-]', 'O', 'ClCl', 'BrBr', 'O=S(=O)(Cl)Cl'] + list(dict.fromkeys(s for row in reaction_engine.catalog(core, {})['entries'] for s in row['example'])):
        add_smiles(s, tr('Reagenzienfamilie','Reagent family'))
    mandatory = set(range(known))
    candidates = []
    rejected = collections.Counter()
    signatures = set()
    stereo_only = []  # rules whose product has the drawn constitution but a different configuration
    attempts = 0
    complete_search = True

    def accept(data, inputs, label, source, kind):
        if not mandatory.issubset({row['_pool'] for row in inputs}):
            return
        predicted = counter(data['products'], core)
        # Regenerated catalysts are an explicitly declared conditions pool.
        roles = (RULES.get(kind) or reaction_engine.LEGACY.get(kind) or {}).get('roles', [])
        inputs = [dict(r, role=('reagent' if 'katalysator' in roles[i].lower() or r['role'] == 'reagent' else 'reactant')) for i, r in enumerate(inputs)] if roles else inputs
        for r in inputs:
            if r['role'] == 'reagent' and r['_identity'] not in target and r['_identity'] in predicted:
                predicted[r['_identity']] -= 1
                if not predicted[r['_identity']]:
                    del predicted[r['_identity']]
        # A target drawn without stereo also matches a product with configuration (anti addition gives one).
        flat = {}
        for key in predicted:
            if key not in target:
                plain = Chem.MolFromSmiles(key)
                plain = constitution(plain) if plain is not None else key
                if plain in target:
                    flat[key] = plain
        if flat:
            predicted = collections.Counter({flat.get(k, k): n for k, n in predicted.items()})
        # From achiral starting materials a new stereocentre pair forms as a racemate: the drawn enantiomer of the
        # product counts as well (audit F01: trans-1,2-dibromocyclohexane drawn as (R,R) or (S,S)).
        if target-predicted and not any(Chem.FindMolChiralCenters(core.from_graph(r['graph']), includeUnassigned=False) for r in inputs):
            mirrored = collections.Counter({mirror(s): n for s, n in predicted.items()})
            if not target-mirrored:
                predicted = mirrored
        # A rule that leaves E/Z or R/S open (no stereo in its product) does not contradict a drawn configuration: the
        # product counts, with the configuration marked as not determined (Heck with the E alkene drawn).
        open_stereo = []
        if target-predicted:
            plain = {}
            for k in target:
                m = Chem.MolFromSmiles(k)
                if m is not None:
                    plain.setdefault(constitution(m), k)
            mapped = collections.Counter()
            for k, n in predicted.items():
                m = Chem.MolFromSmiles(k)
                drawn = None
                if k not in target and m is not None and not any(ch in k for ch in '@/\\'):
                    drawn = plain.get(constitution(m))
                if drawn and drawn != k:
                    open_stereo.append(drawn)
                mapped[drawn or k] += n
            predicted = mapped
        # Audit F10: the rule may end at another protonation state or ion form than the drawn product (Claisen at the
        # enolate, E1 and Sonogashira with Br⁻ and the ammonium ion instead of HBr). Accepted, said as a workup note.
        workup = []
        if target-predicted:
            forms = {neutral(k): k for k in target}
            forms.update({k: k for k in target})
            mapped = collections.Counter()
            for k, n in predicted.items():
                drawn = k if k in target else forms.get(worked_up(k))
                if drawn and drawn != k:
                    workup.append((k, drawn))
                mapped[drawn or k] += n
            if not target-mapped:
                predicted = mapped
            else:
                workup = []
        if target-predicted:
            def flat_counter(c):
                out = collections.Counter()
                for k, n in c.items():
                    m = Chem.MolFromSmiles(k)
                    out[constitution(m) if m is not None else k] += n
                return out
            if not flat_counter(target)-flat_counter(predicted):
                stereo_only.append(label)
            return
        missing = []
        for i, r in enumerate(inputs):
            if r['_virtual']:
                missing.append(dict(describe(core, r['_identity'], r['role'], r['name']), reason=roles[i] if i < len(roles) else tr('Ergänzung','Addition'), origin=r['_source']))
        signature = (kind, tuple(sorted(r['_identity'] for r in inputs)))
        if signature in signatures:
            return
        signatures.add(signature)
        extras = [dict(describe(core, s, 'product'), count=n) for s, n in (predicted-target).items()]
        electronic = bool(data.get('electronVerified'))
        assumptions = data.get('conditions') or (tr('Sauer katalysiert; Protonenshuttle und Gleichgewicht nicht energetisch berechnet.','Acid-catalysed; proton shuttle and equilibrium not calculated energetically.') if kind in ACID else tr('Basische Bedingungen; Konkurrenzreaktionen prüfen.','Basic conditions; check competing reactions.') if kind in BASE else tr('Bedingungen sind nicht experimentell bestimmt.','Conditions are not determined experimentally.'))
        if kind in ('fischer','acetal','hydration') and not data.get('conditions'):data['conditions']=tr('H⁺ · Katalyse','H⁺ · catalysis')
        if any(r['_virtual'] and r['_identity']=='[H-]' for r in inputs):assumptions+=tr(' Hydrid ist hier ein formales Äquivalent; konkretes Reduktionsmittel und Aufarbeitung sind noch offen.',' Hydride is a formal equivalent here; the actual reducing agent and work-up are still open.')
        if spectators:
            assumptions += tr(' Nettoionische Darstellung; Gegenionen bleiben Zuschauer: ',' Net ionic representation; counter-ions remain spectators: ')+', '.join(r.get('name', '') for r in spectators)+'.'
        if open_stereo:
            assumptions += tr(' Die gezeichnete Konfiguration (E/Z oder R/S) legt diese Regel nicht fest; sie ist nicht geprüft.',' This rule does not determine the drawn configuration (E/Z or R/S); it is not checked.')
        if workup:
            assumptions += tr(' Abgleich nach Aufarbeitung: Der Regelweg endet bei ',' Matched after workup: the rule route ends at ')+', '.join(sorted({a for a, _ in workup}))+tr('; gezeichnet ist die neutrale Form ','; the neutral form is drawn ')+', '.join(sorted({b for _, b in workup}))+tr(' (z. B. nach saurer Aufarbeitung oder als Säure statt Ion).',' (e.g. after acidic workup, or as the acid instead of the ion).')
        prepared = [dict(r, id='input-'+str(i), coefficient=1) for i, r in enumerate(inputs)] + copy.deepcopy(products)
        # A partner made up from the target itself (e.g. the product's own anion) ranks below a reagent family such as
        # water: otherwise "protonate the amide anion" came before the Beckmann rearrangement of the drawn oxime.
        derived = sum(r['_virtual'] and r['_source'] == tr('Aus Zielstruktur abgeleitet','Derived from the target structure') for r in inputs)
        score = (80 if electronic else 30)-len(missing)*5-len(extras)*2-derived*10
        candidates.append(dict(id='plan-'+str(len(candidates)), label=label, mode=data.get('mode', 'mechanism'), kind=kind,
                               source=source, exact=not missing and not extras and not workup, preview=data, conditions=assumptions,
                               **({'workup': [dict(predicted=a, drawn=b) for a, b in workup]} if workup else {}),
                               missingReactants=missing, missingProducts=extras, unusedInputs=[], preparedItems=prepared,
                               score=score, checks=dict(mandatory=True, target=True, balance=True, electrons=electronic, forward='elementary-rule', stereo=not open_stereo),
                               evidence=tr('Geprüfter formaler Schrittweg','Checked formal step route') if electronic else tr('Geprüfte Nettoumwandlung; Detailmechanismus fehlt','Checked net conversion; detailed mechanism missing')))

    import radical_mechanisms
    given_sources={r['_identity'] for r in pool if not r['_virtual'] and radical_mechanisms.source_kind(core.from_graph(r['graph']))}
    if condition in ('auto', 'radical'):
        for first, second in itertools.combinations(range(len(pool)), 2):
            if not mandatory.issubset({first, second}):
                continue
            if not any(radical_mechanisms.source_kind(m) for m in (mols[first], mols[second])):
                continue
            if given_sources and not given_sources.intersection({pool[first]['_identity'],pool[second]['_identity']}):continue
            for c in radical_mechanisms.candidates(core, [pool[first], pool[second]], products):
                data = c['preview']
                data['sources'] = [dict(pool[first], role='reactant'), dict(pool[second], role='reactant')]
                data['products'] = copy.deepcopy(products)+[describe(core, m['smiles'], 'product') for m in c['missingProducts'] for _ in range(m.get('count',1))]
                data['network'] = data.get('network') or dict(kind='radical-chain', propagation=[1, 2], initiation=0, termination=3, regeneratedCarrier=tr('Halogenradikal','Halogen radical'))
                accept(data, [pool[first], pool[second]], c['label'], c['source'], data['kind'])
    if condition != 'radical':
        rules = reaction_engine.catalog(core, {})['entries']
        order = {'fischer': 0, 'sn2': 1, 'addition': 2, 'hydration': 3, 'saponification': 4}
        rules.sort(key=lambda r: order.get(r['id'], 20))
        target_elements = collections.Counter(a.GetAtomicNum() for m in molecules for a in m.GetAtoms())
        budget = max(4, min(35, float(req.get('seconds', 18))))
        for recipe in rules:
            kind = recipe['id']
            if condition == 'acid' and kind in BASE or condition == 'base' and kind in ACID:
                continue
            patterns = (RULES.get(kind) or {}).get('patterns') or PATTERNS[kind]
            if len(patterns) < known:
                continue
            matches = [[i for i, m in enumerate(mols) if m.HasSubstructMatch(Chem.MolFromSmarts(p))] for p in patterns]
            if any(not values for values in matches) or not mandatory.issubset(set(itertools.chain.from_iterable(matches))):
                continue
            # Keep all given molecules and a bounded set of possible fills.
            matches = [sorted(values, key=lambda i: (i >= known+len(agents), pool[i]['_source'] != 'AiZynth/USPTO', i))[:14] for values in matches]
            for indices in itertools.islice(itertools.product(*matches), 1800):
                if time.monotonic()-started > budget or attempts >= 2600:
                    complete_search = False
                    break
                # A drawn solvent (water, methanol, ethanol) may serve twice, as nucleophile and as base (SN1, E1).
                if not mandatory.issubset(set(indices)) or any(indices.count(i) > 1 for i in indices if i < known and pool[i]['_identity'] not in SOLVENTS):
                    continue
                # Existing identical equivalents need separate cards/factors;
                # virtual equivalents may be proposed more than once.
                inputs = [pool[i] for i in indices]
                elements = collections.Counter(a.GetAtomicNum() for i in indices for a in mols[i].GetAtoms() if a.GetAtomicNum() != 1)
                # Carbon in excess of the target: a drawn reagent (a base such as triethylamine) may stay outside the
                # drawn products, as its ammonium ion (audit F10: Sonogashira with HBr drawn was never tried).
                carbons = sum(a.GetAtomicNum() == 6 for i in indices if pool[i].get('role') != 'reagent' for a in mols[i].GetAtoms())
                if any(elements[z] < n for z, n in target_elements.items() if z != 1) or carbons > target_elements[6]+4:
                    continue
                attempts += 1
                try:
                    # Also a hit when only the protonation state or ion form differs (audit F10, see neutral()).
                    hits = any(not(coarse_target-pred) or not(neutral_target-collections.Counter({neutral(worked_up(k)): n for k, n in pred.items()}))
                               for pred in fast_outcomes(kind, inputs, mols))
                    if not hits:
                        continue
                    options = core.run(dict(action='mechanismOptions', kind=kind, items=inputs))['candidates']
                    for option in options[:6]:
                        try:
                            data = core.run(dict(action='mechanismPreview', kind=kind, items=inputs, candidate=option['id']))
                            accept(data, inputs, recipe['label'], tr('Lokale Elementarschritte · produktspezifisch geprüft','Local elementary steps · checked for this product'), kind)
                        except Exception as error:
                            rejected[str(error)] += 1
                except Exception:
                    continue
            if not complete_search:
                break
    # Retrosynthetic sets without a supported detail path remain explicitly
    # non-mechanistic. Every fixed substrate must occur as an exact identity.
    given_counter = counter(left, core)
    for n in neural:
        counts = collections.Counter(n['reactants'])
        if given_sources and not given_sources.intersection(counts):continue
        if given_counter-counts or not n['forwardTemplateVerified']:
            continue
        extra = counts-given_counter
        if any(sorted(r['_identity'] for r in c['preparedItems'] if '_identity' in r and r['role']!='reagent') == sorted(n['reactants']) for c in candidates):
            continue
        missing = [describe(core, s) for s, count_ in extra.items() for _ in range(count_)]
        candidates.append(dict(id='retro-'+str(len(candidates)), label=tr('Weitere Vorläuferkombination','Further precursor combination'), kind='retro', mode='precursors',
                               source=n['source'], exact=False, preview=None, missingReactants=missing, missingProducts=[], unusedInputs=[],
                               conditions=tr('Katalysator, Bedingungen und Nebenprodukte noch nicht bestimmt.','Catalyst, conditions and by-products not yet determined.'),
                               preparedItems=[dict(describe(core, s), id='retro-input'+str(i)) for i, s in enumerate(n['reactants'])]+copy.deepcopy(products),
                               checks=dict(mandatory=True, target=True, balance=False, electrons=False, forward='template-only', stereo=False),
                               evidence=tr('Vorlagen-Rückprüfung bestanden; kein Detailmechanismus','Template back-check passed; no detailed mechanism'), score=10-len(missing), templateRank=n['templateRank']))
    candidates.sort(key=lambda c: (-c['score'], len(c['missingReactants'])))
    selected=[];seen_kinds=set()
    unresolved=[c for c in candidates if c['mode']=='precursors']
    maximum=4 if unresolved else 5
    for candidate in candidates:
        if candidate['mode']!='precursors' and candidate['kind'] not in seen_kinds and len(selected)<maximum:
            selected.append(candidate);seen_kinds.add(candidate['kind'])
    for candidate in candidates:
        if candidate['mode']!='precursors' and candidate not in selected and len(selected)<maximum:selected.append(candidate)
    if unresolved:selected.append(unresolved[0])
    for candidate in unresolved[1:]:
        if len(selected)<5:selected.append(candidate)
    result.update(candidates=selected, searchComplete=complete_search, attempts=attempts, seconds=round(time.monotonic()-started, 2),
                  model=dict(available=model_info.get('available', False), note=model_info.get('note', ''), candidates=len(neural)),
                  rejected=dict(rejected.most_common(4)), spectatorNames=[r.get('name', '') for r in spectators])
    detail = sum(c['checks']['electrons'] for c in result['candidates'])
    if detail:
        summary = tr('Ein geprüfter Mechanismusvorschlag gefunden.','One checked mechanism suggestion found.') if detail==1 else str(detail)+tr(' geprüfte Mechanismusvorschläge gefunden.',' checked mechanism suggestions found.')
        status = 'matched' if len(candidates) == 1 else 'ambiguous'
    elif candidates:
        summary = tr('Passende Vorläufer oder Nettoumwandlungen gefunden; der Detailmechanismus ist noch offen.','Suitable precursors or net conversions found; the detailed mechanism is still open.')
        status = 'partial'
    else:
        summary = tr('Keinen passenden Weg innerhalb des geprüften Suchbereichs gefunden. Bedingungen oder Reaktionspartner ergänzen.','No suitable route found within the checked search range. Add conditions or reaction partners.')
        if 'O=S(=O)(Cl)Cl' in given_sources:
            summary = tr('Sulfurylchlorid erkannt. ','Sulfuryl chloride recognised. ')+(tr('Der verfügbare radikalische Weg ist bei dieser Bedingungsauswahl ausgeschlossen. Unter bekannten Radikalbedingungen „Radikalisch“ oder „Offen“ wählen.','The available radical route is excluded by this choice of conditions. Under known radical conditions, choose “Radical” or “Open”.') if condition not in ('auto','radical') else tr('Der geprüfte Austausch einer C–H-Bindung gegen C–Cl erreicht das gezeichnete Ziel nicht. Struktur, Faktoren und weitere Partner prüfen.','The checked exchange of a C–H bond for C–Cl does not reach the drawn target. Check the structure, factors and further partners.'))
        status = 'unsupported'
        if stereo_only:
            # Audit F01 (cis counter-check): name why, instead of only "no route".
            summary = tr('Die gezeichnete Konstitution passt zu ','The drawn constitution fits ')+'„'+localize(stereo_only[0])+'“'+tr(', die gezeichnete Stereochemie aber nicht. Diese Regel ergibt eine andere relative Konfiguration (zum Beispiel trans bei einer anti-Addition).',', but the drawn stereochemistry does not. This rule gives another relative configuration (for example trans for an anti addition).')
    if not complete_search:
        summary += tr(' Suchlimit erreicht; weitere Wege sind möglich.',' Search limit reached; further routes are possible.')
    return dict(result, status=status, summary=summary, note=tr('Formal geprüfte Hypothesen; keine berechnete Ausbeute oder experimentell bestätigte Mechanismuszuordnung. Vorläufersuche und Detailmechanismus sind getrennt bewertet.','Formally checked hypotheses; no calculated yield or experimentally confirmed mechanism assignment. Precursor search and detailed mechanism are assessed separately.'))
