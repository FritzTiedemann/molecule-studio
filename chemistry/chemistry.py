"""Molecule Studio's local RDKit engine. JSON in, JSON out; no local server."""
import sys, json, math, uuid, urllib.request, urllib.parse, urllib.error, subprocess, pathlib, unicodedata
from i18n import tr
RESOURCE=pathlib.Path(__file__).resolve().parent
from runtime_support import JAVA
sys.path.insert(0,str(RESOURCE/'naming'))
from rdkit import Chem, RDLogger
from rdkit.Chem import AllChem, rdDepictor, rdMolDescriptors, Descriptors, rdCIPLabeler
from rdkit.Geometry import Point3D, Point2D
import bonding
import name_translate
RDLogger.DisableLog('rdApp.*')

# German search aliases and documented common structures, also available offline.
CATALOG = [
 ('Propan-1-ol','propan-1-ol','CCCO',['1-propanol','1propanol','n-propanol']),
 ('1-Brompropan','1-bromopropane','CCCBr',['1 brompropan','1brompropan','brompropan','bromopropane']),
 ('2-Brompropan','2-bromopropane','CC(Br)C',['2 brompropan','2brompropan','brompropan','bromopropane']),
 ('Bromwasserstoff','hydrogen bromide','Br',['Bromwasserstoffsäure','Bromwasserstoffsaeure','hydrobromic acid','HBr']),
 ('Brom','dibromine','BrBr',['bromine','Br2']),
 ('Schwefelsäure','sulfuric acid','OS(=O)(=O)O',['Schwefelsaeure','H2SO4']),
 ('Sulfurylchlorid','sulfuryl dichloride','O=S(=O)(Cl)Cl',['sulfuryl chloride','sufurylchlorid','Schwefeldioxiddichlorid','SO2Cl2']),
 ('Thionylchlorid','thionyl dichloride','O=S(Cl)Cl',['thionyl chloride','SOCl2']),
 ('Schwefeldioxid','sulfur dioxide','O=S=O',['sulfur dioxide','SO2']),
 ('Aceton', 'propan-2-one', 'CC(=O)C', ['acetone', 'propanon']),
 ('Dimethylether', 'methoxymethane', 'COC', ['dimethyl ether']),
 ('Diethylether', 'ethoxyethane', 'CCOCC', ['diethyl ether']),
 ('Glycin', '2-aminoacetic acid', 'NCC(=O)O', ['glycine']),
 ('Alanin', '2-aminopropanoic acid', 'CC(N)C(=O)O', ['alanine']),
 ('Dimethylsulfoxid', 'dimethyl sulfoxide', 'CS(=O)C', ['DMSO', 'dimethyl sulfoxide']),
 ('Dimethylsulfon', 'dimethyl sulfone', 'CS(=O)(=O)C', ['DMSO2', 'dimethyl sulfone']),
 ('Phosphorsäure', 'phosphoric acid', 'OP(=O)(O)O', ['phosphoric acid']),
 ('Isobutanol', '2-methylpropan-1-ol', 'CC(C)CO', ['isobutyl alcohol']),
 ('tert-Butanol', '2-methylpropan-2-ol', 'CC(C)(C)O', ['tert-butanol']),
 ('Benzol', 'benzene', 'c1ccccc1', ['benzene']),
 ('Cyclohexan', 'cyclohexane', 'C1CCCCC1', ['cyclohexane']),
 ('Cyclopentan', 'cyclopentane', 'C1CCCC1', ['cyclopentane']),
 ('Cyclobutan', 'cyclobutane', 'C1CCC1', []),
 ('Cyclopropan', 'cyclopropane', 'C1CC1', []),
 ('Pyridin', 'pyridine', 'c1ccncc1', ['pyridine']),
 ('Pyrrol', '1H-pyrrole', 'c1cc[nH]c1', ['pyrrole']),
 ('Furan', 'furan', 'c1ccoc1', []),
 ('Thiophen', 'thiophene', 'c1ccsc1', ['thiophene']),
 ('Naphthalin', 'naphthalene', 'c1ccc2ccccc2c1', ['naphthalene']),
 ('Methanol', 'methanol', 'CO', []),
 ('Ethanol', 'ethanol', 'CCO', ['ethyl alcohol']),
 ('Butan-1-ol', 'butan-1-ol', 'CCCCO', ['butanol', '1-butanol', 'n-butanol', 'butan-1-ol']),
 ('Methan', 'methane', 'C', ['methane']),
 ('Kaliumnitrat', 'potassium nitrate', '[K+].[O-][N+](=O)[O-]', ['potassium nitrate', 'kno3']),
 ('Natriumchlorid', 'sodium chloride', '[Na+].[Cl-]', ['sodium chloride', 'kochsalz', 'nacl']),
 ('Propan-2-ol', 'propan-2-ol', 'CC(O)C', ['isopropanol']),
 ('Essigsäure', 'acetic acid', 'CC(=O)O', ['ethanoic acid', 'acetic acid']),
 ('Aceton', 'propan-2-one', 'CC(=O)C', ['acetone']),
 ('Ethylacetat', 'ethyl acetate', 'CCOC(C)=O', ['essigsäureethylester', 'ethyl ethanoate']),
 ('Acetylsalicylsäure', '2-acetyloxybenzoic acid', 'CC(=O)Oc1ccccc1C(=O)O', ['aspirin', 'acetylsalicylic acid']),
 ('Salicylsäure', '2-hydroxybenzoic acid', 'O=C(O)c1ccccc1O', ['salicylic acid']),
 ('Paracetamol', 'N-(4-hydroxyphenyl)acetamide', 'CC(=O)Nc1ccc(O)cc1', ['acetaminophen']),
 ('Coffein', '1,3,7-trimethylpurine-2,6-dione', 'Cn1c(=O)c2c(ncn2C)n(C)c1=O', ['caffeine', 'koffein']),
 ('Anilin', 'aniline', 'Nc1ccccc1', ['aniline']),
 ('Phenol', 'phenol', 'Oc1ccccc1', []),
 ('Toluol', 'toluene', 'Cc1ccccc1', ['toluene', 'methylbenzene']),
 ('Wasser', 'water', 'O', ['water']),
 ('Ammoniak', 'ammonia', 'N', ['ammonia']),
 ('Kohlenstoffdioxid', 'carbon dioxide', 'O=C=O', ['Kohlendioxid', 'CO2']),
 ('Ethen', 'ethene', 'C=C', ['ethylene', 'ethen']),
 ('Ethin', 'ethyne', 'C#C', ['acetylene']),
 ('Butan', 'butane', 'CCCC', []),
 ('Hexan', 'hexane', 'CCCCCC', []),
 ('Glycin', '2-aminoacetic acid', 'NCC(=O)O', ['glycine']),
 ('L-Alanin', '(2S)-2-aminopropanoic acid', 'C[C@@H](C(=O)O)N', ['l-alanine']),
 ('L-Milchsäure', '(2S)-2-hydroxypropanoic acid', 'C[C@H](O)C(=O)O', ['l-lactic acid']),
 ('D-Milchsäure', '(2R)-2-hydroxypropanoic acid', 'C[C@@H](O)C(=O)O', ['d-lactic acid']),
 ('Bromethan', 'bromoethane', 'CCBr', ['bromoethane']),
]
TEMPLATES = [
 ('Benzol','Ringe','c1ccccc1'),('Cyclohexan','Ringe','C1CCCCC1'),
 ('Cyclopentan','Ringe','C1CCCC1'),('Cyclobutan','Ringe','C1CCC1'),
 ('Cyclopropan','Ringe','C1CC1'),('Naphthalin','Ringe','c1ccc2ccccc2c1'),
 ('Pyridin','Heterocyclen','c1ccncc1'),('Pyrrol','Heterocyclen','c1cc[nH]c1'),
 ('Furan','Heterocyclen','c1ccoc1'),('Thiophen','Heterocyclen','c1ccsc1'),
 ('Imidazol','Heterocyclen','c1cnc[nH]1'),('Piperidin','Heterocyclen','N1CCCCC1'),
 ('Hydroxy','Gruppen','O'),('Amino','Gruppen','N'),('Carbonyl','Gruppen','C=O'),
 ('Carboxyl','Gruppen','C(=O)O'),('Ester','Gruppen','C(=O)OC'),
 ('Amid','Gruppen','C(=O)N'),('Nitro','Gruppen','[N+](=O)[O-]'),
 ('Nitril','Gruppen','C#N'),('Methyl','Ketten','C'),('Ethyl','Ketten','CC'),
 ('Propyl','Ketten','CCC'),('Butyl','Ketten','CCCC'),('Hexyl','Ketten','CCCCCC'),
 ('Boc','Schutzgruppen','C(=O)OC(C)(C)C'),('Acetyl','Schutzgruppen','C(C)=O'),
 ('TMS','Schutzgruppen','[Si](C)(C)C')]

def identifier(): return uuid.uuid4().hex[:12]

class ChemistryFailure(ValueError):
    def __init__(self,message,atoms=None,bonds=None):
        super().__init__(message);self.atoms=atoms or [];self.bonds=bonds or []

def from_graph(g):
    if not isinstance(g,dict) or not isinstance(g.get('atoms'),list) or not isinstance(g.get('bonds',[]),list):raise ValueError(tr('Ungültiger Strukturgraph: Atom- und Bindungslisten fehlen.','Invalid structure graph: atom and bond lists are missing.'))
    if not g.get('atoms'): raise ValueError(tr('Die Zeichnung enthält noch keine Atome.','The drawing has no atoms yet.'))
    if len(g['atoms']) > 1500: raise ValueError(tr('Maximal 1500 Atome pro Molekül.','At most 1500 atoms per molecule.'))
    if len(g.get('bonds',[]))>4500:raise ValueError(tr('Maximal 4500 Bindungen pro Molekül.','At most 4500 bonds per molecule.'))
    rw = Chem.RWMol(); indices = {}
    for a in g['atoms']:
        if not isinstance(a,dict) or not isinstance(a.get('id'),str):raise ValueError(tr('Atom ohne gültige ID.','Atom without a valid ID.'))
        if a.get('formulaIndex') is not None:
            raise ChemistryFailure(tr('Ein Elementsymbol mit Index ist eine Summenformel-Beschriftung. Für Strukturberechnungen die Atome einzeln mit ihren Bindungen zeichnen.','An element symbol with a subscript is a formula label. For structure calculations, draw the atoms one by one with their bonds.'),[a['id']])
        if any(not isinstance(a.get(k),(int,float)) or not math.isfinite(a[k]) or abs(a[k])>1e6 for k in ['x','y']):raise ChemistryFailure(tr('Atomkoordinaten müssen endlich und innerhalb des Zeichenraums sein.','Atom coordinates must be finite and inside the drawing area.'),[a['id']])
        for key,low,high in [('charge',-8,8),('isotope',0,300),('radicals',0,2),('explicitHs',0,8)]:
            value=a.get(key,0)
            if not isinstance(value,(int,float)) or not math.isfinite(value) or value!=int(value) or not low<=value<=high:raise ChemistryFailure(tr('Ungültiger Atomwert: ','Invalid atom value: ')+key,[a['id']])
        if a['id'] in indices: raise ValueError(tr('Doppelte Atom-ID.','Duplicate atom ID.'))
        try: atom = Chem.Atom(a.get('element', 'C'))
        except Exception: raise ChemistryFailure(tr('Unbekanntes Elementsymbol: ','Unknown element symbol: ')+str(a.get('element')), [a['id']])
        atom.SetFormalCharge(int(a.get('charge',0)))
        atom.SetIsotope(int(a.get('isotope',0)))
        atom.SetNumRadicalElectrons(int(a.get('radicals',0)))
        atom.SetNumExplicitHs(int(a.get('explicitHs',0)))
        # A drawn alkali-metal symbol represents the metal or its ion.
        # A metal hydride requires a drawn H or an explicitly specified H count.
        atom.SetNoImplicit(bool(a.get('noImplicit',False)) or atom.GetAtomicNum() in (3,11,19,37,55,87))
        if a.get('chiral'):
            atom.SetChiralTag(getattr(Chem.ChiralType, a['chiral'], Chem.ChiralType.CHI_UNSPECIFIED))
            if a.get('chiralPermutation'):
                permutation=a['chiralPermutation'];maximum={'CHI_SQUAREPLANAR':3,'CHI_TRIGONALBIPYRAMIDAL':20,'CHI_OCTAHEDRAL':30}.get(a['chiral'],0)
                if not isinstance(permutation,int) or not 1<=permutation<=maximum:raise ChemistryFailure(tr('Ungültige Koordinationskonfiguration.','Invalid coordination configuration.'),[a['id']])
                atom.SetIntProp('_chiralPermutation',permutation)
        indices[a['id']] = rw.AddAtom(atom)
    seen=set()
    for b in g.get('bonds',[]):
        if b['a'] not in indices or b['b'] not in indices: raise ValueError(tr('Bindung ohne zugehöriges Atom.','Bond without a matching atom.'))
        pair=tuple(sorted((b['a'],b['b'])))
        if b['a']==b['b'] or pair in seen: raise ValueError(tr('Doppelte oder zyklische Selbstbindung.','Duplicate bond or bond to itself.'))
        seen.add(pair)
        kind=b.get('kind','covalent')
        if kind not in bonding.TYPES:raise ChemistryFailure(tr('Unbekannte Bindungsart.','Unknown bond type.'),[],[b.get('id','')])
        if kind!='covalent' and b.get('order',1)!=1:raise ChemistryFailure(tr('Koordination und Kontakte haben keine kovalente Mehrfachbindungsordnung.','Coordination bonds and contacts have no covalent multiple bond order.'),[],[b.get('id','')])
        order = bonding.TYPES[kind] or {1:Chem.BondType.SINGLE,2:Chem.BondType.DOUBLE,3:Chem.BondType.TRIPLE}.get(b.get('order',1))
        if order is None: raise ValueError(tr('Unbekannte Bindungsordnung.','Unknown bond order.'))
        rw.AddBond(indices[b['a']],indices[b['b']],order)
        bond=rw.GetBondBetweenAtoms(indices[b['a']],indices[b['b']])
        if kind=='covalent' and b.get('style') in ('wedge','hash') and b.get('order',1)==1:
            bond.SetBondDir(Chem.BondDir.BEGINWEDGE if b['style']=='wedge' else Chem.BondDir.BEGINDASH)
        elif kind=='covalent' and b.get('style')=='wavy' and b.get('order',1)==1:bond.SetBondDir(Chem.BondDir.UNKNOWN)
    m=rw.GetMol()
    conf=Chem.Conformer(len(g['atoms']));conf.Set3D(False)
    for i,a in enumerate(g['atoms']): conf.SetAtomPosition(i,Point3D(float(a['x'])/40,-float(a['y'])/40,0))
    m.AddConformer(conf)
    try: Chem.SanitizeMol(m)
    except Exception as error:
        bad=[]
        try:
            for problem in Chem.DetectChemistryProblems(m):
                if hasattr(problem,'GetAtomIdx'):bad.append(problem.GetAtomIdx())
                elif hasattr(problem,'GetAtomIndices'):bad.extend(problem.GetAtomIndices())
        except Exception:pass
        if not bad and hasattr(error,'GetAtomIdx'):bad=[error.GetAtomIdx()]
        ids=[g['atoms'][i]['id'] for i in sorted(set(bad)) if i<len(g['atoms'])]
        raise ChemistryFailure(str(error),ids,[b['id'] for b in g.get('bonds',[]) if b.get('id') and (b['a'] in ids or b['b'] in ids)])
    # Keep explicit double-bond stereochemistry from imported structures.
    for b in g.get('bonds',[]):
        ref=b.get('stereoAtoms',[])
        if not isinstance(ref,list) or any(not isinstance(x,str) for x in ref):ref=[]
        if b.get('order')==2 and (b.get('stereo')=='STEREOANY' or b.get('style')=='crossed'):
            m.GetBondBetweenAtoms(indices[b['a']],indices[b['b']]).SetStereo(Chem.BondStereo.STEREOANY)
        elif len(ref)==2 and all(x in indices for x in ref):
            bond=m.GetBondBetweenAtoms(indices[b['a']],indices[b['b']])
            bond.SetStereoAtoms(indices[ref[0]],indices[ref[1]])
            bond.SetStereo(getattr(Chem.BondStereo,b.get('stereo','STEREONONE'),Chem.BondStereo.STEREONONE))
    marked={indices[b['a']] for b in g.get('bonds',[]) if b.get('kind','covalent')=='covalent'
            and b.get('order',1)==1 and b.get('style') in ('wedge','hash','wavy')}
    if marked:
        drawn=Chem.Mol(m)
        Chem.AssignChiralTypesFromBondDirs(drawn,replaceExistingTags=True)
        for index in marked:
            a=m.GetAtomWithIdx(index)
            if a.GetChiralTag() in (Chem.ChiralType.CHI_UNSPECIFIED,Chem.ChiralType.CHI_TETRAHEDRAL_CW,Chem.ChiralType.CHI_TETRAHEDRAL_CCW):
                a.SetChiralTag(drawn.GetAtomWithIdx(index).GetChiralTag())
    Chem.SetDoubleBondNeighborDirections(m)
    Chem.AssignStereochemistry(m,cleanIt=True,force=True)
    rdCIPLabeler.AssignCIPLabels(m)
    potential_doubles={st.centeredOn for st in Chem.FindPotentialStereo(m) if str(st.type)=='Bond_Double'}
    for bond in m.GetBonds():
        if bond.GetStereo()==Chem.BondStereo.STEREOANY and bond.GetIdx() not in potential_doubles:bond.SetStereo(Chem.BondStereo.STEREONONE)
    if g.get('inferDoubleStereo'):
        # MolToMolBlock writes an 'unknown' flag for every unassigned double bond;
        # reading that block back therefore cannot infer a freshly drawn E/Z geometry.
        # The bundled RDKit versions expose this coordinate-based routine in both runtimes.
        unknown={i for i,b in enumerate(g.get('bonds',[])) if b.get('order')==2 and (b.get('stereo') in ('STEREOANY','STEREONONE') or b.get('style')=='crossed')} & potential_doubles
        drawing=Chem.Mol(m)
        for bond in drawing.GetBonds():
            if bond.GetBondType()==Chem.BondType.DOUBLE and bond.GetIdx() not in unknown:bond.SetStereo(Chem.BondStereo.STEREONONE)
            if bond.GetBondDir() in (Chem.BondDir.ENDUPRIGHT,Chem.BondDir.ENDDOWNRIGHT):bond.SetBondDir(Chem.BondDir.NONE)
        Chem.DetectBondStereochemistry(drawing)
        for i in unknown:drawing.GetBondWithIdx(i).SetStereo(Chem.BondStereo.STEREOANY)
        Chem.AssignStereochemistry(drawing,cleanIt=True,force=True)
        m=drawing

    return m

def double_stereo_hints(m,g):
    """IUPAC ST-4.4: a wavy adjacent single bond, never at a stereocenter.
    Hints are derived display metadata; no unknown configuration is assigned.
    """
    potential=list(Chem.FindPotentialStereo(m))
    centers={st.centeredOn for st in potential if str(st.type).startswith('Atom_')}
    styles={};unknown=[];unresolved=[]
    for st in potential:
        if str(st.type)!='Bond_Double' or str(st.specified) not in ('Unspecified','Unknown'):continue
        b=m.GetBondWithIdx(st.centeredOn);unknown.append(g['bonds'][b.GetIdx()]['id']);choices=[]
        for i,j in [(b.GetBeginAtomIdx(),b.GetEndAtomIdx()),(b.GetEndAtomIdx(),b.GetBeginAtomIdx())]:
            attached=[e for e in m.GetAtomWithIdx(i).GetBonds() if e.GetOtherAtomIdx(i)!=j]
            if attached and all(e.GetBondType()==Chem.BondType.SINGLE and e.GetOtherAtomIdx(i) not in centers and g['bonds'][e.GetIdx()].get('style','plain') in ('plain','wavy') for e in attached):choices.append(attached)
        if choices:
            for edge in min(choices,key=lambda edges:(len(edges),min(e.GetIdx() for e in edges))):styles[g['bonds'][edge.GetIdx()]['id']]='wavy'
        else:unresolved.append(g['bonds'][b.GetIdx()]['id'])
    return dict(styles=styles,unknown=unknown,unresolved=unresolved)


# The valences the drawing editor assumes for an unlabelled atom (octet/src/render.ts, hydrogens()).
EDITOR_VALENCE={'C':4,'Si':4,'N':3,'P':3,'B':3,'O':2,'S':2,'F':1,'Cl':1,'Br':1,'I':1}
PLAIN_BONDS=(Chem.BondType.SINGLE,Chem.BondType.DOUBLE,Chem.BondType.TRIPLE)

def editor_hydrogens(symbol,charge,used):
    valence=EDITOR_VALENCE[symbol]
    target=valence-abs(charge) if valence==4 else valence-charge if symbol=='B' else valence+charge
    return max(0,round(target-used))

def ordinary_hydrogens(m):
    """Atoms whose hydrogen count is fixed in RDKit only because they were written in brackets ([C@H], [NH3+]).
    Their count is what the valence gives anyway, so it need not be fixed. A fixed count makes the editor label the
    atom, and every stereocentre would read "CH" (IUPAC 2006, ST-1.2: the H of a stereocentre stays implicit).
    Kept fixed: radicals, unusual valences, and anything where RDKit and the editor would count differently."""
    candidates=[a.GetIdx() for a in m.GetAtoms() if a.GetNoImplicit() and a.GetSymbol() in EDITOR_VALENCE
                and not a.GetNumRadicalElectrons() and all(b.GetBondType() in PLAIN_BONDS for b in a.GetBonds())]
    if not candidates:return set()
    trial=Chem.Mol(m)
    for i in candidates:
        atom=trial.GetAtomWithIdx(i);atom.SetNoImplicit(False);atom.SetNumExplicitHs(0)
    trial.UpdatePropertyCache(strict=False)
    ordinary=set()
    for i in candidates:
        a=m.GetAtomWithIdx(i);h=a.GetTotalNumHs()
        used=sum(b.GetBondTypeAsDouble() for b in a.GetBonds())
        if trial.GetAtomWithIdx(i).GetTotalNumHs()==h==editor_hydrogens(a.GetSymbol(),a.GetFormalCharge(),used):ordinary.add(i)
    return ordinary


def fusion_hydrogens(m):
    """For drawing an imported structure: a ring stereocentre with one hydrogen and no exocyclic substituent that can
    carry the wedge gets its hydrogen as a drawn atom, so the wedge sits on the bond to H instead of on a ring bond
    (IUPAC 2006, ST-1.3.2; ChemDraw draws ring fusions the same way). That is a ring fusion (decalin, steroids), or a
    ring atom whose only substituent is itself a stereocentre: a wedge between two stereocentres is ambiguous
    (ST-0.5), as at C17 of cholesterol."""
    centres={i for i,label in Chem.FindMolChiralCenters(m,includeUnassigned=False,useLegacyImplementation=False)}
    def needs_hydrogen(i):
        a=m.GetAtomWithIdx(i)
        if a.GetTotalNumHs()!=1 or a.GetDegree()!=3 or not a.IsInRing():return False
        outside=[b.GetOtherAtomIdx(i) for b in a.GetBonds() if not b.IsInRing()]
        return all(j in centres for j in outside)
    fusion=[i for i in sorted(centres) if needs_hydrogen(i)]
    return Chem.AddHs(m,onlyOnAtoms=fusion,addCoords=bool(m.GetNumConformers())) if fusion else m


def to_graph(m, layout=True, original=None, preserve_resonance=False, protect_wedges=True, layout_unit=40, pin_layout=False):
    m=Chem.Mol(m)
    if preserve_resonance:
        for a in m.GetAtoms():a.SetIsAromatic(False)
        for b in m.GetBonds():b.SetIsAromatic(False)
        m.UpdatePropertyCache(strict=False)
    else:Chem.Kekulize(m,clearAromaticFlags=True)
    if layout or not m.GetNumConformers():
        anchors={}
        if original and protect_wedges:
            index={a['id']:i for i,a in enumerate(original['atoms'])}
            centers={b['a'] for b in original['bonds'] if b.get('style') in ('wedge','hash')}
            protected=centers|{b['b'] if b['a'] in centers else b['a'] for b in original['bonds'] if b['a'] in centers or b['b'] in centers}
            anchors={index[a['id']]:Point2D(a['x']/40,-a['y']/40) for a in original['atoms'] if a['id'] in protected}
        if original and pin_layout:
            locked=[b for b in original['bonds'] if b.get('layoutLocked')]
            pinned={v for b in locked for v in (b['a'],b['b'])}
            stereo={b['a'] for b in locked if b.get('style') in ('wedge','hash')}
            pinned.update(v for b in original['bonds'] if b['a'] in stereo or b['b'] in stereo for v in (b['a'],b['b']))
            anchors.update({i:Point2D(a['x']/layout_unit,-a['y']/layout_unit) for i,a in enumerate(original['atoms']) if a['id'] in pinned})
        rdDepictor.Compute2DCoords(m, bondLength=1.0, useRingTemplates=True,coordMap=anchors,canonOrient=not bool(anchors))
    Chem.WedgeMolBonds(m,m.GetConformer())
    conf=m.GetConformer(); ids=[]; atoms=[]; bonds=[]
    ordinary=ordinary_hydrogens(m)
    for i,a in enumerate(m.GetAtoms()):
        p=conf.GetAtomPosition(i)
        aid=original['atoms'][i]['id'] if original and i<len(original['atoms']) else identifier()
        ids.append(aid)
        atoms.append(dict(id=aid,element=a.GetSymbol(),x=round(p.x*40,5),y=round(-p.y*40,5),
                          charge=a.GetFormalCharge(),isotope=a.GetIsotope(),radicals=a.GetNumRadicalElectrons(),
                          explicitHs=0 if i in ordinary else a.GetNumExplicitHs(),noImplicit=a.GetNoImplicit() and i not in ordinary,
                          chiral=str(a.GetChiralTag()),displayHs=a.GetTotalNumHs(),cip=a.GetProp('_CIPCode') if a.HasProp('_CIPCode') else ''))
        if a.HasProp('_chiralPermutation'):atoms[-1]['chiralPermutation']=a.GetIntProp('_chiralPermutation')
        if original and i<len(original['atoms']) and original['atoms'][i].get('explicitLabel'):atoms[-1]['explicitLabel']=True
        if original and i<len(original['atoms']) and original['atoms'][i].get('atomMap'):atoms[-1]['atomMap']=original['atoms'][i]['atomMap']
        if original and i<len(original['atoms']) and original['atoms'][i].get('highlightColor'):
            atoms[-1]['highlightColor']=original['atoms'][i]['highlightColor']
            if original['atoms'][i].get('highlightSource')=='mapping':atoms[-1]['highlightSource']='mapping'
    for i,b in enumerate(m.GetBonds()):
        d=b.GetBondDir()
        bonds.append(dict(id=original['bonds'][i]['id'] if original and i<len(original['bonds']) else identifier(),
                          a=ids[b.GetBeginAtomIdx()],b=ids[b.GetEndAtomIdx()],order=1 if bonding.kind(b)!='covalent' else int(b.GetBondTypeAsDouble()),
                          style='wedge' if d==Chem.BondDir.BEGINWEDGE else 'hash' if d==Chem.BondDir.BEGINDASH else 'plain',
                          stereo=str(b.GetStereo()),stereoAtoms=[ids[x] for x in b.GetStereoAtoms()]))
        if bonding.kind(b)!='covalent':bonds[-1]['kind']=bonding.kind(b)
    result=dict(atoms=atoms,bonds=bonds)
    if original:
        if original.get('presentation'):
            result['presentation']=json.loads(json.dumps(original['presentation']))
            result['presentation']['viewMode']='2d'
            if result['presentation'].get('groups') and name_identity(from_graph(original))!=name_identity(m):result['presentation'].pop('groups',None)
        if original.get('depiction') in ('skeleton','valence','wedge'):result['depiction']=original['depiction']
        manual={b['a'] for b in original['bonds'] if b.get('style') in ('wedge','hash')} if protect_wedges else set()
        for old,new in zip(original['bonds'],bonds):
            if old.get('layoutLocked'):
                new['layoutLocked']=True
                if pin_layout and old.get('style') in ('wedge','hash','wavy'):new.update(a=old['a'],b=old['b'],style=old['style'])
            if old.get('coordinateStyle'):new['coordinateStyle']=old['coordinateStyle']
            if old.get('highlightColor'):
                new['highlightColor']=old['highlightColor']
                if old.get('highlightSource')=='mapping':new['highlightSource']='mapping'
            if old.get('order',1)>1 and old.get('style') in ('wedge','hash') or protect_wedges and old.get('style') in ('wedge','hash','wavy'):new['style']=old['style']
            elif new['a'] in manual:new['style']='plain'
        if name_identity(from_graph(result))!=name_identity(m):raise ValueError(tr('Die Stereoprojektion konnte beim Aufräumen nicht sicher erhalten werden. Die ursprüngliche Zeichnung bleibt bestehen.','The stereo projection could not be kept safely while tidying up. The original drawing stays.'))
    hints=double_stereo_hints(m,result)
    for bond in result['bonds']:
        if bond['id'] in hints['unknown']:bond['stereo']='STEREOANY'
        if bond['id'] in hints['styles']:bond['style']=hints['styles'][bond['id']]
    return result

def information(m):
    m=bonding.molecular(m)
    fragments=Chem.GetMolFrags(m,asMols=True)
    return dict(identity=name_identity(m),smiles=Chem.MolToSmiles(m,isomericSmiles=True),formula=rdMolDescriptors.CalcMolFormula(m),
                mass=round(Descriptors.MolWt(m),3),charge=Chem.GetFormalCharge(m),
                atoms=m.GetNumAtoms(),hydrogens={str(a.GetIdx()):a.GetTotalNumHs() for a in m.GetAtoms()},
                componentCount=len(fragments),componentKind='ionic' if len(fragments)>1 and all(Chem.GetFormalCharge(f)!=0 for f in fragments) and Chem.GetFormalCharge(m)==0 else 'mixture' if len(fragments)>1 else 'single',components=[dict(smiles=Chem.MolToSmiles(f,isomericSmiles=True),formula=rdMolDescriptors.CalcMolFormula(f),atoms=f.GetNumAtoms(),charge=Chem.GetFormalCharge(f)) for f in fragments])

MAX_IMPORT = 500
NAME_FIELDS = ('NAME', 'Name', 'name', 'TITLE', 'Title', 'IUPAC_NAME', 'IUPAC Name', 'PUBCHEM_IUPAC_NAME', 'ID')


def import_sdf(text):
    """Molecules of an SD file. Windows line ends (CRLF) are fine; an entry RDKit cannot read is skipped and counted
    instead of stopping the whole import; the name comes from the title line or a common data field (NAME, Title …).
    Before 5.6.2 a CRLF file failed from its second entry on, and one bad entry failed the file."""
    supplier = Chem.SDMolSupplier()
    supplier.SetData(text.replace('\r\n', '\n').replace('\r', '\n'), sanitize=True, removeHs=False)
    items, skipped, truncated = [], [], False
    for index in range(len(supplier)):
        if len(items) >= MAX_IMPORT:
            truncated = True
            break
        mol = supplier[index]
        if mol is None or mol.GetNumAtoms() == 0:
            skipped.append(index + 1)
            continue
        name = mol.GetProp('_Name').strip() if mol.HasProp('_Name') else ''
        name = name or next((mol.GetProp(f).strip() for f in NAME_FIELDS if mol.HasProp(f) and mol.GetProp(f).strip()), '')
        items.append(dict(name=name[:120] or tr('SDF-Molekül ','SDF molecule ') + str(index + 1), source=tr('Lokale SDF-Datei','Local SDF file'), graph=to_graph(fusion_hydrogens(mol)), **information(mol)))
    if not items:
        raise ValueError(tr('Die SDF-Datei enthält kein lesbares Molekül.','The SDF file contains no readable molecule.'))
    return dict(items=items, skipped=skipped, truncated=truncated)


def import_smiles_file(text):
    """Molecules of a SMILES file: one per line, "SMILES name" or "SMILES<Tab>name"; blank lines, # comments and a
    header line ("SMILES Name") are left out, unreadable lines counted. Before 5.6.2 only the first line was read."""
    items, skipped = [], []
    lines = text.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    for number, line in enumerate(lines, 1):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        parts = line.split(None, 1)
        if number == 1 and parts[0].lower() in ('smiles', 'smi', 'canonical_smiles'):
            continue
        if len(items) >= MAX_IMPORT:
            break
        mol = Chem.MolFromSmiles(parts[0])
        if mol is None or mol.GetNumAtoms() == 0:
            skipped.append(number)
            continue
        items.append(dict(name=(parts[1].strip() if len(parts) > 1 else '')[:120], source=tr('Lokale SMILES-Datei','Local SMILES file'), graph=to_graph(fusion_hydrogens(mol)), **information(mol)))
    if not items:
        raise ValueError(tr('Die SMILES-Datei enthält keine lesbare Struktur.','The SMILES file contains no readable structure.'))
    return dict(items=items, skipped=skipped, truncated=len(items) >= MAX_IMPORT)


def exchange_equivalent(atom):
    """True for a P, As, S or Se centre with two terminal O (or two terminal S/Se) on it, as in a phosphodiester
    (DNA, RNA, ATP, phospholipids) or a sulfinic acid: =O and -OH (-O-) swap by proton exchange and resonance, so the
    centre is no stereocentre although RDKit lists it as one (23.11.2026: the check flagged every phosphate of a DNA).
    A phosphorothioate (=S, -O-), a phosphate triester or a sulfoxide keeps one terminal atom of each kind and stays a
    real stereocentre."""
    if atom.GetSymbol() not in ('P','As','S','Se'):return False
    terminal=[n.GetSymbol() for n in atom.GetNeighbors() if n.GetDegree()==1 and n.GetSymbol() in ('O','S','Se')]
    return any(terminal.count(e)>=2 for e in set(terminal))

def stereo_centres(m,**options):
    """Chem.FindMolChiralCenters without exchange-equivalent P/S centres (exchange_equivalent)."""
    return [(i,label) for i,label in Chem.FindMolChiralCenters(m,**options) if not exchange_equivalent(m.GetAtomWithIdx(i))]

def descriptors(m):
    """Key figures for the analysis overview (src/AnalysisOverview.tsx): fast RDKit descriptors, no 3D, no network."""
    from rdkit.Chem import Crippen, Lipinski
    m=bonding.molecular(m)
    centres=stereo_centres(m,includeUnassigned=True,useLegacyImplementation=False)
    mass=Descriptors.MolWt(m);logp=Crippen.MolLogP(m);donors=Lipinski.NumHDonors(m);acceptors=Lipinski.NumHAcceptors(m)
    rules=[mass<=500,logp<=5,donors<=5,acceptors<=10]
    return dict(formula=rdMolDescriptors.CalcMolFormula(m),mass=round(mass,3),exactMass=round(Descriptors.ExactMolWt(m),4),
                charge=Chem.GetFormalCharge(m),heavyAtoms=m.GetNumHeavyAtoms(),rings=rdMolDescriptors.CalcNumRings(m),
                aromaticRings=rdMolDescriptors.CalcNumAromaticRings(m),stereocentres=len(centres),
                unassignedStereocentres=sum(1 for _,label in centres if label=='?'),
                logP=round(logp,2),tpsa=round(rdMolDescriptors.CalcTPSA(m),1),donors=donors,acceptors=acceptors,
                rotatable=rdMolDescriptors.CalcNumRotatableBonds(m),lipinskiViolations=rules.count(False),
                fragments=len(Chem.GetMolFrags(m)),smiles=Chem.MolToSmiles(m,isomericSmiles=True))

def local_name(name,iupac):
    """A catalogue entry's name in the interface language: German name, or the English name (capitalised)."""
    return name if tr(True,False) or not iupac else iupac[:1].upper()+iupac[1:]
def candidate(name,iupac,smiles,source=None,cid=None):
    source=source or tr('Lokale Bibliothek','Local library')
    m=Chem.MolFromSmiles(smiles)
    if m is None or not m.GetNumAtoms(): raise ValueError(tr('Die Quelle lieferte keine lesbare Struktur.','The source returned no readable structure.'))
    result=dict(name=name,iupac=iupac,source=source,graph=to_graph(fusion_hydrogens(m)),**information(m))
    if cid: result.update(cid=cid,url=f'https://pubchem.ncbi.nlm.nih.gov/compound/{cid}')
    return result

def fetch(url, data=None):
    req=urllib.request.Request(url,data=urllib.parse.urlencode(data).encode() if data else None,
                               headers={'User-Agent':'MoleculeStudio/1.0','Accept':'application/json'})
    with urllib.request.urlopen(req,timeout=18) as r:
        body=r.read(4_000_001)
        if len(body)>4_000_000:raise ValueError(tr('Datenbankantwort ist zu groß.','The database answer is too large.'))
        return json.loads(body)

def opsin(name):
    java=JAVA;jar=RESOURCE/'opsin.jar'
    if not java.exists() or not jar.exists():raise ValueError(tr('Die lokale OPSIN-Prüfung fehlt im App-Bundle.','The local OPSIN check is missing from the app bundle.'))
    p=subprocess.run([str(java),'-Xmx192m','-jar',str(jar),'-osmi'],input=name+'\n',text=True,capture_output=True,timeout=18)
    for line in p.stdout.splitlines():
        m=Chem.MolFromSmiles(line.strip())
        if m is not None and m.GetNumAtoms()>0:return m
    raise ValueError(tr('Der Name konnte von OPSIN nicht eindeutig in eine Struktur zurückübersetzt werden.','OPSIN could not translate the name back into a single structure.'))

def name_identity(m):
    m=bonding.molecular(m)
    return Chem.MolToSmiles(Chem.RemoveHs(m),isomericSmiles=True)

def verify_name(m,name,iupac,source,**metadata):
    for value in (name,iupac):
        if not isinstance(value,str) or not value.strip() or len(value)>2000 or any(ord(ch)<32 for ch in value):raise ValueError(tr('Der Namenskandidat enthält keinen gültigen, eindeutigen Namen.','The name candidate contains no valid, unique name.'))
    if name_identity(opsin(iupac))!=name_identity(m):raise ValueError(tr('Der Name besteht die Struktur-Rückprüfung nicht. Ladungen, Isotope und Stereochemie müssen vollständig übereinstimmen.','The name fails the structure back-check. Charges, isotopes and stereochemistry must match completely.'))
    return dict(name=name,iupac=iupac,source=source,verified=True,**metadata,**information(m))

def naming_target(g):
    check=validate_graph(g)
    if not check['valid'] or check.get('empty'):raise ValueError(tr('Vor der Benennung eine gültige Struktur zeichnen und markierte Strukturfehler korrigieren: ','Before naming, draw a valid structure and fix the marked structure errors: ')+'; '.join(i['message'] for i in check['issues'] if i['severity']=='error'))
    m=bonding.molecular(from_graph(g))
    import inorganic_names
    if len(Chem.GetMolFrags(m))>1 and check.get('componentKind')!='ionic' and not inorganic_names.defined_assembly(m):
        raise ValueError(tr('Die Zeichnung enthält mehrere unverbundene Bestandteile. Unter „Bestandteile anzeigen / bereinigen“ den gewünschten Bestandteil auswählen und separat benennen. Es wird kein Name für nur einen Teil als Name der gesamten Zeichnung übernommen.','The drawing contains several unconnected parts. Under “Show / clean up parts”, choose the part you want and name it separately. A name for only one part is not used as the name of the whole drawing.'))
    for atom in m.GetAtoms():atom.SetAtomMapNum(0)
    return m

def generate_name(g):
    from nispo import mol_to_iupac
    m=naming_target(g);seen=set();errors=[]
    # Prefer the modern systematic generator, but accept only an exact independent round trip.
    try:
        from openclatura import name_smiles
        proposed=name_smiles(name_identity(m))
        if proposed:
            seen.add(proposed)
            return verify_name(m,proposed,proposed,tr('Openclatura 0.4.3 · lokal generiert · OPSIN 2.9 geprüft','Openclatura 0.4.3 · generated locally · checked with OPSIN 2.9'),generated=True,local=True)
    except Exception as e:errors.append(str(e))
    # Some parent/substituent choices depend on atom order. Each attempt still has
    # to reconstruct the complete input, never a neutralized or isotope-free copy.
    for target in (m,Chem.MolFromSmiles(name_identity(m))):
        try:
            name=mol_to_iupac(target)
            for length,stem in [(3,'propan'),(4,'butan'),(5,'pentan'),(6,'hexan'),(7,'heptan'),(8,'octan'),(9,'nonan'),(10,'decan')]:
                if name==stem+'ol' and name_identity(m)=='C'*length+'O':name=stem+'-1-ol'
            if not name or name in seen:continue
            seen.add(name)
            return verify_name(m,name,name,tr('NISPO 0.1.7 · lokal generiert · OPSIN 2.9 geprüft','NISPO 0.1.7 · generated locally · checked with OPSIN 2.9'),generated=True,local=True)
        except Exception as e:errors.append(str(e))
    try:
        from openclatura import name_smiles
        proposed=name_smiles(name_identity(m))
        if proposed and proposed not in seen:return verify_name(m,proposed,proposed,tr('Openclatura 0.4.3 · lokal generiert · OPSIN 2.9 geprüft','Openclatura 0.4.3 · generated locally · checked with OPSIN 2.9'),generated=True,local=True)
    except Exception as e:errors.append(str(e))
    raise ValueError(tr('Kein sicherer lokaler Name: ','No reliable local name: ')+(errors[-1] if errors else tr('Der lokale Regelsatz unterstützt diese Struktur noch nicht.','The local rule set does not support this structure yet.'))+tr(' Die Struktur kann weiterhin gespeichert werden; ein zusätzlicher Online-Abgleich kann weitere Namenskandidaten finden.',' The structure can still be saved; an additional online comparison can find further name candidates.'))

def validate_graph(g):
    if not isinstance(g,dict) or not isinstance(g.get('atoms'),list) or not isinstance(g.get('bonds',[]),list):return dict(valid=False,issues=[dict(severity='error',code='graph',message=tr('Ungültige Atom- oder Bindungsliste.','Invalid atom or bond list.'),atoms=[],bonds=[])])
    if not g.get('atoms'):return dict(valid=True,empty=True,issues=[])
    try:
        if formula_label(g):
            _,charge,formula,mass=composition(g)
            return dict(valid=True,formulaOnly=True,formula=formula,mass=round(mass,4),charge=charge,issues=[])
        m=from_graph(g);data=information(m);issues=bonding.issues(sys.modules[__name__],g,m)
        parts=Chem.GetMolFrags(bonding.molecular(m))
        for part,indices in zip(data['components'],parts):part['atomIds']=[g['atoms'][i]['id'] for i in indices]
        if len(parts)>1:
            isolated=[g['atoms'][i]['id'] for part in parts if len(part)==1 for i in part]
            ionic=data['componentKind']=='ionic'
            issues.append(dict(severity='info' if ionic else 'warning',code='ionicComponents' if ionic else 'disconnected',message=(str(len(parts))+tr(' Ionenbestandteile einer insgesamt neutralen ionischen Verbindung. Gegenionen sind korrekt Teil der Summenformel; sie werden nicht entfernt.',' ionic parts of an overall neutral ionic compound. Counter-ions are correctly part of the formula; they are not removed.')) if ionic else str(len(parts))+tr(' getrennte Bestandteile in dieser Zeichnung. Summenformel und Masse beziehen sich auf alle Bestandteile.',' separate parts in this drawing. Formula and mass refer to all parts.')+(tr(' Unmarkierte neutrale C-Atome ohne Bindung werden als Methan ergänzt und sind keine leeren Zeichenpunkte.',' Unmarked neutral C atoms without bonds are completed as methane and are not empty drawing points.') if any(g['atoms'][i]['element']=='C' and not g['atoms'][i].get('charge') and not g['atoms'][i].get('radicals') and not g['atoms'][i].get('noImplicit') for part in parts if len(part)==1 for i in part) else ''),atoms=isolated or [g['atoms'][part[0]]['id'] for part in parts],bonds=[]))
        for idx,a in enumerate(m.GetAtoms()):
            limit={'C':4 if a.GetFormalCharge()==0 else 3,'N':4 if a.GetFormalCharge()>0 else 2 if a.GetFormalCharge()<0 else 3,'O':3 if a.GetFormalCharge()>0 else 1 if a.GetFormalCharge()<0 else 2,'H':1}.get(a.GetSymbol())
            if limit is not None and a.GetNumRadicalElectrons() and a.GetTotalValence()+a.GetNumRadicalElectrons()>limit:
                aid=g['atoms'][idx]['id'];issues.append(dict(severity='error',code='radicalValence',message=tr('Radikal und Bindungsvalenz passen für ','Radical and bond valence do not fit for ')+a.GetSymbol()+tr(' bei dieser formalen Ladung nicht zusammen.',' at this formal charge.'),atoms=[aid],bonds=[b['id'] for b in g['bonds'] if b['a']==aid or b['b']==aid]))
            lone_metal_atom=a.GetAtomicNum() in (3,11,19,37,55,87) and not a.GetDegree() and not a.GetTotalNumHs()
            if a.GetNumRadicalElectrons()!=int(g['atoms'][idx].get('radicals',0)) and not lone_metal_atom:
                issues.append(dict(severity='error',code='implicitRadical',message=(tr('Die Valenz ist noch nicht vollständig. Implizite H sind für dieses Atom deaktiviert; weitere Bindungen oder explizite H zeichnen, „Implizite H ergänzen“ aktivieren oder ein beabsichtigtes Radikal festlegen.','The valence is not complete yet. Implicit H are switched off for this atom; draw more bonds or explicit H, switch on “Add implicit H” or set an intended radical.') if g['atoms'][idx].get('noImplicit') and a.GetNumRadicalElectrons()>int(g['atoms'][idx].get('radicals',0)) else tr('Die eingezeichnete Radikalzahl passt nicht zur Wasserstoff-/Valenzbelegung. H-Atome oder Radikalzahl prüfen.','The drawn number of radicals does not fit the hydrogen/valence count. Check the H atoms or the number of radicals.')),atoms=[g['atoms'][idx]['id']],bonds=[]))
        for idx,label in stereo_centres(m,includeUnassigned=True,includeCIP=True):
            if label=='?':issues.append(dict(severity='warning',code='stereoUndefined',message=tr('Stereozentrum ohne festgelegte Konfiguration.','Stereocentre without a defined configuration.'),atoms=[g['atoms'][idx]['id']],bonds=[]))
        for stereo in Chem.FindPotentialStereo(m):
            if str(stereo.type)=='Bond_Double' and str(stereo.specified) in ('Unspecified','Unknown'):
                bond=g['bonds'][stereo.centeredOn]
                issues.append(dict(severity='warning',code='doubleStereoUndefined',message=tr('E/Z-Konfiguration nicht festgelegt.','E/Z configuration not defined.'),atoms=[bond['a'],bond['b']],bonds=[bond['id']]))
        perspective=[b for b in g['bonds'] if b.get('order',1)>1 and b.get('style') in ('wedge','hash')]
        if perspective:
            issues.append(dict(severity='info',code='perspectiveMultipleBond',message=tr('Keil-Mehrfachbindungen zeigen hier die Perspektive; sie legen keine tetraedrische R/S-Konfiguration fest. Für übliche Alkene/Alkine sind normale Mehrfachstriche vorzuziehen.','Wedged multiple bonds show perspective here; they do not define a tetrahedral R/S configuration. For ordinary alkenes/alkynes, normal multiple lines are preferable.'),atoms=list({a for b in perspective for a in (b['a'],b['b'])}),bonds=[b['id'] for b in perspective]))
        for i,a in enumerate(g['atoms']):
            for b in g['atoms'][i+1:]:
                if math.hypot(a['x']-b['x'],a['y']-b['y'])<8:issues.append(dict(severity='warning',code='overlap',message=tr('Atome liegen übereinander oder sehr nah beieinander.','Atoms lie on top of each other or very close together.'),atoms=[a['id'],b['id']],bonds=[]))
        data.update(valid=not any(i['severity']=='error' for i in issues),issues=issues,stereoDisplay=double_stereo_hints(m,g),hydrogensById={a['id']:m.GetAtomWithIdx(i).GetTotalNumHs() for i,a in enumerate(g['atoms'])},cipById={a['id']:m.GetAtomWithIdx(i).GetProp('_CIPCode') if m.GetAtomWithIdx(i).HasProp('_CIPCode') else '' for i,a in enumerate(g['atoms'])})
        return data
    except Exception as e:return dict(valid=False,issues=[dict(severity='error',code='chemistry',message=str(e),atoms=getattr(e,'atoms',[]),bonds=getattr(e,'bonds',[]))])

def formula_label(graph):
    atoms=graph.get('atoms',[])
    return len(atoms)==1 and not graph.get('bonds') and isinstance(atoms[0],dict) and atoms[0].get('formulaIndex') is not None

def composition(graph):
    atoms=graph.get('atoms',[])
    if formula_label(graph):
        a=atoms[0];count=a['formulaIndex'];h=a.get('explicitHs',0);isotope=a.get('isotope',0);charge=a.get('charge',0)
        if any(type(value) is not int or not lo<=value<=hi for value,lo,hi in
               ((count,2,999),(h,0,8),(isotope,0,300),(charge,-8,8))):
            raise ValueError(tr('Ungültige Angabe in der Summenformel.','Invalid entry in the molecular formula.'))
        symbol=a['element']
        element=Chem.Atom(symbol).GetAtomicNum();table=Chem.GetPeriodicTable()
        mass=table.GetMassForIsotope(element,isotope) if isotope else table.GetAtomicWeight(element)
        if mass<=0:raise ValueError(tr('Unbekanntes Isotop für ','Unknown isotope for ')+symbol+'.')
        totals={(str(isotope) if isotope else '')+symbol:count}
        if h:totals['H']=totals.get('H',0)+h
        formula=symbol+str(count)+('H'+(str(h) if h>1 else '') if h else '')
        if symbol=='H' and h and not isotope:formula='H'+str(count+h)
        return totals,charge,formula,count*mass+h*table.GetAtomicWeight(1)
    mol=from_graph(graph)
    totals={}
    for a in Chem.AddHs(mol).GetAtoms():
        key=(str(a.GetIsotope()) if a.GetIsotope() else '')+a.GetSymbol();totals[key]=totals.get(key,0)+1
    return totals,Chem.GetFormalCharge(mol),rdMolDescriptors.CalcMolFormula(mol),Descriptors.MolWt(mol)

def check_reaction(items):
    totals={'reactant':{},'product':{}};charges={'reactant':0,'product':0};counts={'reactant':0,'product':0}
    for item in items:
        role=item.get('role','')
        if role in ('reagent','catalyst'):continue
        if role not in totals:raise ValueError(tr('Für jede Molekülkomponente eine Rolle als Edukt, Produkt oder Reagenz wählen.','Choose a role as starting material, product or reagent for each molecule component.'))
        factor=float(item.get('coefficient',1))
        if not math.isfinite(factor) or factor<=0:raise ValueError(tr('Stöchiometrische Faktoren müssen positiv sein.','Stoichiometric factors must be positive.'))
        graph=item['graph']
        if not any(a.get('formulaIndex') is not None for a in graph.get('atoms',[])):
            check=validate_graph(graph)
            if not check['valid']:raise ValueError(tr('Ungültige Molekülkomponente in der Reaktion: ','Invalid molecule component in the reaction: ')+'; '.join(i['message'] for i in check['issues'] if i['severity']=='error'))
        try:atoms,charge,_,_=composition(graph)
        except ValueError as error:raise ValueError(tr('Ungültige Molekülkomponente in der Reaktion: ','Invalid molecule component in the reaction: ')+str(error)) from error
        counts[role]+=1;charges[role]+=charge*factor
        for key,n in atoms.items():totals[role][key]=totals[role].get(key,0)+n*factor
    if not all(counts.values()):raise ValueError(tr('Mindestens ein Edukt und ein Produkt zuweisen.','Assign at least one starting material and one product.'))
    differences={el:round(totals['product'].get(el,0)-totals['reactant'].get(el,0),8) for el in set(totals['product'])|set(totals['reactant'])}
    charge_delta=round(charges['product']-charges['reactant'],8)
    return dict(balanced=all(abs(x)<1e-8 for x in differences.values()) and abs(charge_delta)<1e-8,differences=differences,chargeDifference=charge_delta,totals=totals,charges=charges)

PUB='https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/'
PROPS='property/IUPACName,Title,SMILES/JSON'

def resolve_name(text,online):
    if not isinstance(text,str):raise ValueError(tr('Einen Namen, SMILES oder eine CID als Text eingeben.','Enter a name, SMILES or a CID as text.'))
    text=unicodedata.normalize('NFKC',text).strip()
    if not text or len(text)>2000 or any(ord(c)<32 for c in text):raise ValueError(tr('Einen Suchbegriff mit 1 bis 2000 Zeichen ohne Steuerzeichen eingeben.','Enter a search term with 1 to 2000 characters and no control characters.'))

    failures=[]
    if online:
        try:
            data=fetch(PUB+('cid/' if text.isdecimal() else 'name/')+urllib.parse.quote(text,safe='')+'/'+PROPS)
            hits=[candidate(p.get('Title',text),p.get('IUPACName',''),p.get('SMILES') or p.get('ConnectivitySMILES'),
                            'PubChem',p['CID']) for p in data['PropertyTable']['Properties'][:5]]
            if hits:return hits
        except Exception as e:failures.append(str(e))

    matches=[];seen=set()
    for n,i,s,aliases in CATALOG:
        if text.casefold() in [x.casefold() for x in [n,i]+aliases] and s not in seen:
            matches.append(candidate(local_name(n,i),i,s));seen.add(s)
    if matches:return matches
    # German names: trivial names first ("Ethandiol" means the 1,2-diol), then the name itself, then German spellings
    # translated for OPSIN (chemistry/name_translate.py). The structure always comes from OPSIN or the catalogue.
    def parsed(name,source,shown=None):
        m=opsin(name)
        return [candidate(shown or (text if tr(True,False) else name[:1].upper()+name[1:]),name,Chem.MolToSmiles(m,isomericSmiles=True),source)]
    translated=tr('OPSIN · aus dem deutschen Namen übersetzt','OPSIN · translated from the German name')
    trivial=name_translate.TRIVIAL.get(text.lower())
    if trivial:
        try:return parsed(trivial,translated)
        except Exception:pass
    try:return parsed(text,tr('OPSIN · lokal aus Name berechnet','OPSIN · calculated locally from the name'),text)
    except Exception:pass
    for english in name_translate.candidates(text):
        for n,i,s,aliases in CATALOG:
            if english.casefold() in [x.casefold() for x in [i]+aliases]:return [candidate(text if tr(True,False) else local_name(n,i),i,s)]
        try:return parsed(english,translated)
        except Exception:continue

    if not online:
        known=[n for n,_,_,_ in CATALOG]+[k[:1].upper()+k[1:] for k in name_translate.TRIVIAL]
        close=name_translate.similar(text,known)
        raise ValueError(tr('Kein lokaler Treffer. Systematischen englischen Namen, Online-Suche oder SMILES versuchen.','No local match. Try a systematic English name, the online search or SMILES.')+(tr(' Ähnliche Namen: ',' Similar names: ')+', '.join(close) if close else ''))
    try:
        req=urllib.request.Request('https://cactus.nci.nih.gov/chemical/structure/'+urllib.parse.quote(text,safe='')+'/smiles',
                                   headers={'User-Agent':'MoleculeStudio/1.0'})
        with urllib.request.urlopen(req,timeout=18) as r:s=r.read().decode().strip()
        return [candidate(text,'',s,tr('NCI/CADD · Name aufgelöst','NCI/CADD · name resolved'))]
    except Exception as e:failures.append(str(e))
    raise ValueError(tr('Name nicht auflösbar oder Dienste nicht erreichbar. Englischen systematischen Namen oder SMILES versuchen. ','Name could not be resolved or services are not reachable. Try a systematic English name or SMILES. ')+'; '.join(failures))

def _legacy_resolve_structure(g,online,known_names=None):
    m=naming_target(g);smi=name_identity(m);result=None;local_error=None
    for n,i,s,_ in CATALOG:
        if name_identity(Chem.MolFromSmiles(s))!=smi:continue
        try:result=verify_name(m,n,i,tr('Lokale Bibliothek · OPSIN rückgeprüft','Local library · checked back with OPSIN'),local=True);break
        except Exception as e:local_error=e
    if result is None:
        for saved in list(dict.fromkeys(n for n in (known_names if isinstance(known_names,list) else []) if isinstance(n,str)))[:3]:
            try:result=verify_name(m,saved,saved,tr('Lokal gespeicherter Name · OPSIN rückgeprüft','Locally stored name · checked back with OPSIN'),local=True);break
            except Exception:continue
    if result is None:
        try:result=generate_name(g)
        except Exception as e:local_error=e
    if not online:
        if result is None:raise ValueError(str(local_error))
        return result
    comparison=dict(confirmed=False,note=tr('Kein zusätzlich bestätigter PubChem-Treffer. Lokale Ergebnisse bleiben erhalten.','No additionally confirmed PubChem match. Local results are kept.'))
    try:
        ids=fetch(PUB+'fastidentity/smiles/cids/JSON',dict(smiles=smi,identity_type='same_stereo_isotope'))['IdentifierList']['CID'][:3]
        if ids:
            props=fetch(PUB+'cid/'+','.join(map(str,ids))+'/'+PROPS)['PropertyTable']['Properties']
            for p in props:
                match=Chem.MolFromSmiles(p.get('SMILES') or p.get('ConnectivitySMILES',''))
                if match is None or name_identity(match)!=smi:continue
                try:remote=verify_name(m,p.get('Title') or p['IUPACName'],p['IUPACName'],tr('PubChem · lokal mit OPSIN rückgeprüft','PubChem · checked back locally with OPSIN'),local=False,cid=p['CID'],url='https://pubchem.ncbi.nlm.nih.gov/compound/'+str(p['CID']))
                except Exception:
                    comparison=dict(confirmed=False,note=tr('Der Datenbankname besteht die lokale Rückprüfung nicht.','The database name fails the local back-check.'));continue
                comparison=dict(confirmed=True,verified=True,name=remote['name'],source=remote['source'],cid=p['CID'],iupac=p['IUPACName'],url=remote['url'])
                if result is None:result=remote
                break
    except Exception:pass
    if result is None:raise ValueError(str(local_error)+tr(' Auch der zusätzliche Datenbankabgleich lieferte keinen lokal bestätigten Namen.',' The additional database comparison did not return a locally confirmed name either.'))
    result['comparison']=comparison
    return result

def resolve_structure(g,online,known_names=None):
    import name_service
    return name_service.identify(sys.modules[__name__],g,online,known_names)


def audit_catalog_names():
    names=[row[1] for row in CATALOG]
    p=subprocess.run([str(JAVA),'-Xmx192m','-jar',str(RESOURCE/'opsin.jar'),'-osmi'],input='\n'.join(names)+'\n',text=True,capture_output=True,timeout=30)
    lines=p.stdout.splitlines()
    if len(lines)!=len(names):raise ValueError(tr('Die automatische Katalogprüfung konnte nicht vollständig ausgeführt werden.','The automatic catalogue check could not be completed.'))
    entries=[]
    for (name,iupac,smi,aliases),line in zip(CATALOG,lines):
        parsed=Chem.MolFromSmiles(line);expected=name_identity(parsed) if parsed is not None else None
        entries.append(dict(name=name,iupac=iupac,aliases=aliases,identity=expected,formula=rdMolDescriptors.CalcMolFormula(parsed) if parsed is not None else '',valid=expected is not None and expected==name_identity(Chem.MolFromSmiles(smi))))
    return dict(valid=all(e['valid'] for e in entries),count=len(entries),entries=entries,local=True)

def parse_name_claim(text):
    if not isinstance(text,str) or not text.strip() or len(text)>2000 or any(ord(ch)<32 for ch in text):return dict(recognized=False)
    q=unicodedata.normalize('NFKC',text).strip().casefold();target=text
    for n,i,s,aliases in CATALOG:
        if q in [v.casefold() for v in [n,i]+aliases]:target=i;break
    try:
        m=opsin(target)
        return dict(recognized=True,identity=name_identity(m),formula=rdMolDescriptors.CalcMolFormula(m),local=True)
    except Exception:return dict(recognized=False,local=True)

# Force-field steps per round and rounds for 3D models (conformer).
OPT_STEPS=2000;OPT_ROUNDS=3

def conformer(g):
    import conformer_wedges
    if any(b.get('kind','covalent')!='covalent' for b in g.get('bonds',[])):raise ValueError(tr('Dieses 3D-Verfahren unterstützt kovalente Moleküle. Koordinationskomplexe und Kontaktverbände können in 2D gezeichnet und exportiert werden; für ihre Geometrie ist ein geeignetes Metall-/Wechselwirkungsmodell nötig.','This 3D method supports covalent molecules. Coordination complexes and contact assemblies can be drawn and exported in 2D; their geometry needs a suitable metal/interaction model.'))
    m=from_graph(g)
    if len(Chem.GetMolFrags(m))!=1:raise ValueError(tr('3D wird für einen zusammenhängenden Bestandteil berechnet. Den gewünschten Teil zuerst in ein eigenes Molekül kopieren. Eine zufällige Anordnung getrennter Moleküle wäre keine berechnete Komplexstruktur.','3D is calculated for one connected part. Copy the part you want into a molecule of its own first. A random arrangement of separate molecules would not be a calculated complex structure.'))
    identity=name_identity(m)
    wedges,unresolved=conformer_wedges.constraints(m,g)
    m=Chem.AddHs(m);p=AllChem.ETKDGv3();p.randomSeed=42;p.maxIterations=1200;p.enforceChirality=True
    ids=AllChem.EmbedMultipleConfs(m,numConfs=12 if wedges else 6,params=p)
    # Large or strained structures sometimes embed only from random start coordinates (RDKit's recommended retry).
    if not len(ids):
        p.useRandomCoords=True;ids=AllChem.EmbedMultipleConfs(m,numConfs=12 if wedges else 6,params=p)
    if not len(ids): raise ValueError(tr('Für diese Struktur konnte kein 3D-Konformer erzeugt werden.','No 3D conformer could be generated for this structure.'))
    mmff=AllChem.MMFFHasAllMoleculeParams(m)
    if mmff:
        method='ETKDGv3 + MMFF94'
        properties=AllChem.MMFFGetMoleculeProperties(m)
        def force_field(cid):return AllChem.MMFFGetMoleculeForceField(m,properties,confId=cid)
        optimize=AllChem.MMFFOptimizeMoleculeConfs
    elif AllChem.UFFHasAllMoleculeParams(m):
        method='ETKDGv3 + UFF'
        def force_field(cid):return AllChem.UFFGetMoleculeForceField(m,confId=cid)
        optimize=AllChem.UFFOptimizeMoleculeConfs
    else: raise ValueError(tr('Für diese Elemente fehlen Kraftfeldparameter; keine belastbare Optimierung verfügbar.','Force-field parameters are missing for these elements; no reliable optimisation is available.'))
    # Optimised until converged: 750 steps were too few from about 120 atoms on (a drawn 12-residue peptide, a DNA
    # hexamer), no conformer counted as converged and 3D failed with a wrong message about stereochemistry
    # (23.11.2026). Up to OPT_ROUNDS rounds of OPT_STEPS steps; converged conformers stop at once.
    if wedges:
        results=[]
        for cid in ids:
            field=force_field(int(cid))
            status=conformer_wedges.restrain(field,wedges,mmff)
            for _ in range(OPT_ROUNDS-1):
                if status==0:break
                status=field.Minimize(maxIts=OPT_STEPS)
            results.append((status,force_field(int(cid)).CalcEnergy()))
    else:
        results=optimize(m,maxIters=OPT_STEPS,numThreads=1)
        for _ in range(OPT_ROUNDS-1):
            if all(status==0 for status,_ in results):break
            results=optimize(m,maxIters=OPT_STEPS,numThreads=1)
    if not any(status==0 for status,_ in results):
        raise ValueError(tr('Die Kraftfeldoptimierung ist für diese Struktur nicht zu Ende gekommen; es gibt deshalb kein verlässliches 3D-Modell. Bei sehr großen Molekülen einen Ausschnitt berechnen.','The force-field optimisation did not finish for this structure, so there is no reliable 3D model. For very large molecules, calculate a part.'))
    from projections import verify_model
    for candidate in sorted(range(len(results)),key=lambda i:results[i][1]):
        if results[candidate][0]!=0:continue
        conf=m.GetConformer(int(ids[candidate]))
        if not conformer_wedges.follows(conf,wedges):continue
        try:
            if wedges:conformer_wedges.align_to_drawing(conf,g,wedges[0][0])
            atoms=[dict(element=a.GetSymbol(),vdwRadius=Chem.GetPeriodicTable().GetRvdw(a.GetAtomicNum()),x=x,y=y,z=z)
                   for a,(x,y,z) in zip(m.GetAtoms(),conf.GetPositions())]
            verify_model(m,dict(atoms=atoms))
        except ValueError:continue
        break
    else:
        if wedges:raise ValueError(tr('Kein konvergierter Konformer erfüllt die gezeichneten Keilrichtungen und die festgelegte Stereochemie gemeinsam. Keile an den Seitenketten und ihre Bezugsebene prüfen.','No converged conformer fits both the drawn wedge directions and the defined stereochemistry. Check the wedges on the side chains and their reference plane.'))
        raise ValueError(tr('Keiner der optimierten Konformer erfüllt die festgelegte Stereochemie. Die Zeichnung bleibt erhalten.','None of the optimised conformers fits the defined stereochemistry. The drawing is kept.'))
    visual=Chem.Mol(m);Chem.Kekulize(visual,clearAromaticFlags=True)
    note=tr('Festgelegte R/S- und E/Z-Konfigurationen anhand der 3D-Koordinaten geprüft. Berechnete Geometrie.','Defined R/S and E/Z configurations checked against the 3D coordinates. Calculated geometry.')
    if wedges:note+=tr(' Die Keile an den Seitenketten legen deren Raumrichtung für diesen Konformer fest.',' The wedges on the side chains fix their spatial direction for this conformer.')
    if unresolved:note+=tr(' Für ',' For ')+str(unresolved)+tr(' Keilbindung(en) ohne festgelegtes Stereozentrum ließ sich keine eindeutige lokale Bezugsebene ableiten.',' wedge bond(s) without a defined stereocentre, no clear local reference plane could be derived.')
    return dict(sourceGraph={k:g[k] for k in ('atoms','bonds','inferDoubleStereo') if k in g},method=method,energy=round(results[candidate][1],3),converged=True,sourceIdentity=identity,sourceAtomIds=[a['id'] for a in g['atoms']],
                stereoVerified=True,wedgeConstraints=len(wedges),unresolvedWedges=unresolved,note=note,atoms=atoms,
                bonds=[dict(a=b.GetBeginAtomIdx(),b=b.GetEndAtomIdx(),order=int(b.GetBondTypeAsDouble()),aromatic=m.GetBondWithIdx(b.GetIdx()).GetIsAromatic()) for b in visual.GetBonds()])

def run(req):
    if req.get('action') in ('polymerUnit','polymerChain3D'):
        import polymer3d
        return polymer3d.unit(req) if req['action']=='polymerUnit' else polymer3d.chain(req)
    if req.get('action')=='coordinationAnalysis':
        import coordination
        return coordination.inspect(sys.modules[__name__],req)
    if req.get('action')=='reactionSafety':
        import reaction_safety
        return reaction_safety.inspect(sys.modules[__name__],req)
    # Organic generators must not reinterpret dative/contact edges as ordinary
    # sigma bonds or imply a tested transition-metal mechanism.
    covalent_actions={'variants','tautomers','specialProjection','mechanismPreview','mechanismOptions','mechanismInputMatches','analyzeReaction','planReaction','exploreReaction','aiPrepare','aiCompile','aiNextMoves','automaticAtomMapping','atomMapping'}
    if req.get('action') in covalent_actions:
        graphs=[req['graph']] if req.get('graph') else [i['graph'] for i in req.get('items',[]) if i.get('graph')]
        if any(b.get('kind','covalent')!='covalent' for g in graphs for b in g.get('bonds',[])):raise ValueError(tr('Dieses Verfahren ist für kovalente Moleküle geprüft. Koordinationskomplexe und nichtkovalente Kontakte werden hier nicht automatisch umgedeutet. Ihre Struktur kann gezeichnet, formal geprüft und exportiert werden.','This method is tested for covalent molecules. Coordination complexes and non-covalent contacts are not reinterpreted automatically here. Their structure can be drawn, formally checked and exported.'))
    if req.get('action')=='aromaticRings':
        mol=from_graph(req['graph']);ids=[a['id'] for a in req['graph']['atoms']]
        rings=[]
        for ring in mol.GetRingInfo().AtomRings():
            if len(ring)>20:continue
            if all(mol.GetAtomWithIdx(i).GetIsAromatic() for i in ring) and all(mol.GetBondBetweenAtoms(ring[i],ring[(i+1)%len(ring)]).GetIsAromatic() for i in range(len(ring))):rings.append([ids[i] for i in ring])
        return dict(rings=rings)
    if req.get('action') in ('aiPrepare','aiCompile','aiNextMoves','aiStructureContext'):
        import assistant_chemistry
        return {'aiPrepare':assistant_chemistry.prepare,'aiCompile':assistant_chemistry.compile_result,'aiNextMoves':assistant_chemistry.next_moves,'aiStructureContext':assistant_chemistry.structure_context}[req['action']](sys.modules[__name__],req)
    if req.get('action')=='inspectReaction':
        import reaction_planner
        return reaction_planner.inspect(sys.modules[__name__],req)
    if req.get('action')=='planReaction':
        import reaction_planner
        return reaction_planner.complete(sys.modules[__name__],req)
    if req.get('action')=='exploreReaction':
        import model_analysis
        return model_analysis.explore(sys.modules[__name__],req)
    if req.get('action')=='analyzeReaction':
        import reaction_analysis
        return reaction_analysis.analyze(sys.modules[__name__],req)
    if req.get('action') in ('mechanismCatalog','mechanismInputMatches'):
        import reaction_engine
        return reaction_engine.catalog(sys.modules[__name__],req) if req['action']=='mechanismCatalog' else reaction_engine.input_matches(sys.modules[__name__],req)
    if req.get('action') in ('mechanismOptions','mechanismPreview'):
        import mechanisms
        if req.get('kind','sn2') not in mechanisms.KINDS:
            import reaction_engine
            return reaction_engine.options(sys.modules[__name__],req) if req['action']=='mechanismOptions' else reaction_engine.preview(sys.modules[__name__],req)
        return mechanisms.options(sys.modules[__name__],req) if req['action']=='mechanismOptions' else mechanisms.preview(sys.modules[__name__],req)
    action=req['action']
    if action=='nonbondingElectrons':
        import nonbonding
        return nonbonding.calculate(sys.modules[__name__],req)
    if action=='automaticAtomMapping':
        import atom_mapping
        return atom_mapping.automatic(sys.modules[__name__],req)
    if action=='specialProjection':
        import projections
        return projections.run(sys.modules[__name__],req)
    if action in ('abbreviations','structureSearch','reactionQuantities','atomMapping','exportRXN','importRXN','exportSDF','tautomers'):
        import expansion
        return expansion.run(sys.modules[__name__],req)
    if action=='variants' and req.get('kind')=='tautomer':
        import expansion
        return expansion.tautomer(sys.modules[__name__],req)
    if action=='quantumPlan':
        import quantum
        return quantum.quantum_plan(sys.modules[__name__],req)
    if action in ('molecularOrbitals','orbitalSurface','potentialSurface'):
        import quantum
        return quantum.manifest(sys.modules[__name__],req) if action=='molecularOrbitals' else quantum.potential(sys.modules[__name__],req) if action=='potentialSurface' else quantum.surface(sys.modules[__name__],req)
    if action in ('variants','variantName','compareVariants'):
        import variants
        return {'variants':variants.calculate,'variantName':variants.verified_name,'compareVariants':variants.database_compare}[action](sys.modules[__name__],req)
    if action in ('oxidationNumbers','searchChEMBL'):
        import science
        return {'oxidationNumbers':science.oxidation,'searchChEMBL':science.chembl}[action](sys.modules[__name__],req)
    if action=='bootstrap':
        def template_graph(smiles):
            graph=to_graph(Chem.MolFromSmiles(smiles));anchor=graph['atoms'][0]
            # These group stubs carry an open valence until their attachment bond is drawn.
            if anchor.get('radicals'):graph['attachment']=dict(atomId=anchor['id'],consumeRadicals=anchor['radicals'])
            return graph
        return dict(templates=[dict(name=n,category=c,smiles=s,graph=template_graph(s)) for n,c,s in TEMPLATES]+bonding.templates(sys.modules[__name__])+json.loads((RESOURCE/'data/octet-templates.json').read_text(encoding='utf-8')),
                    examples=[candidate(n,i,s) for wanted in ('Acetylsalicylsäure','Ethanol','Essigsäure','Ethylacetat','Wasser','Salicylsäure') for n,i,s,_ in CATALOG if n==wanted])
    if action in ('normalizeLayout','cleanup'):
        if any(b.get('kind')=='coordinate' for b in req['graph'].get('bonds',[])):
            g=json.loads(json.dumps(req['graph']));m=from_graph(g);points={a['id']:a for a in g['atoms']};lengths=sorted(math.hypot(points[b['a']]['x']-points[b['b']]['x'],points[b['a']]['y']-points[b['b']]['y']) for b in g['bonds'] if b.get('kind') not in ('ionic','hydrogen'));unit=lengths[len(lengths)//2] if lengths else 40
            factor=1 if any(b.get('layoutLocked') for b in g['bonds']) else max(30,min(120,float(req.get('length',40))))/max(.01,unit)
            for a in g['atoms']:a['x']*=factor;a['y']*=factor
            return dict(graph=g,note=tr('Koordinationsgeometrie erhalten; Bindungsmaß angepasst.','Coordination geometry kept; bond length adjusted.'),**information(m))
        original=req['graph'];m=from_graph(original);length=max(30,min(120,float(req.get('length',56))));g=to_graph(m,original=original,protect_wedges=False,layout_unit=length,pin_layout=True)
        for a in g['atoms']:a['x']*=length/40;a['y']*=length/40
        positions={a['id']:a for a in g['atoms']};before={a['id']:a for a in original['atoms']}
        for b in original['bonds']:
            if not b.get('layoutLocked'):continue
            new=next((e for e in g['bonds'] if e['id']==b['id']),{})
            if any(math.dist([positions[v][k] for k in ('x','y')],[before[v][k] for k in ('x','y')])>.001 for v in (b['a'],b['b'])) or (b.get('style') in ('wedge','hash','wavy') and any(new.get(k)!=b.get(k) for k in ('a','b','style'))):
                raise ValueError(tr('Diese Anordnung verträgt sich nicht mit dem Geometrieschutz. Die Zeichnung bleibt erhalten.','This arrangement conflicts with the geometry protection. The drawing is kept.'))
        if name_identity(from_graph(g))!=name_identity(m):raise ValueError(tr('Die Anordnung würde die Stereochemie verändern.','The arrangement would change the stereochemistry.'))
        return dict(graph=g,**information(m))
    if action=='predictNMR':
        import nmr_prediction
        return nmr_prediction.predict(sys.modules[__name__],req)
    if action=='partialCharges':
        import partial_charges
        return partial_charges.calculate(sys.modules[__name__],req['graph'])
    if action=='spatialProjection':
        import spatial_projection
        return spatial_projection.project(sys.modules[__name__],req)
    if action=='auditCatalogNames':return audit_catalog_names()
    if action=='parseNameClaim':return parse_name_claim(req.get('text'))
    if action=='resolveName':return resolve_name(req['text'],req.get('online',False))
    if action=='aiNameContext':
        import assistant_names
        return assistant_names.context(sys.modules[__name__],req)
    if action=='verifyNameAlternatives':
        import assistant_names
        return assistant_names.alternatives(sys.modules[__name__],req)
    if action=='identify':return resolve_structure(req['graph'],req.get('online',False),req.get('knownNames'))
    if action=='generateName':return generate_name(req['graph'])
    if action=='validate':return validate_graph(req['graph'])
    if action in ('validateMany','automaticValidation'):return [dict(id=x['id'],**validate_graph(x['graph'])) for x in req['items']]
    if action=='checkReaction':return check_reaction(req['items'])
    if action=='catalog':
        q=req.get('text','').casefold()
        return [dict(candidate(local_name(n,i),i,s),exactMatch=bool(q) and (q in [t.casefold() for t in [n,i]+aliases] or req.get('text')==s)) for n,i,s,aliases in CATALOG if not q or any(q in t.casefold() for t in [n,i,s]+aliases)]
    if action=='importSDF':
        return import_sdf(req['text'])
    if action=='importSMILES':
        return import_smiles_file(req['text'])
    if action=='import':
        text=req['text']
        m=Chem.MolFromMolBlock(text,removeHs=False) if 'M  END' in text else Chem.MolFromSmiles(text.strip())
        if not m:raise ValueError(tr('SMILES oder MOL-Datei konnte nicht gelesen werden.','SMILES or MOL file could not be read.'))
        return dict(graph=to_graph(fusion_hydrogens(m),layout=req.get('layout',True)),**information(m))
    if action in ['analyze','cleanup','molfile','conformer']:
        check=validate_graph(req['graph'])
        if not check['valid']:raise ValueError(tr('Die Struktur enthält Fehler: ','The structure contains errors: ')+'; '.join(i['message'] for i in check['issues'] if i['severity']=='error'))
    if action=='descriptors':
        check=validate_graph(req['graph'])
        if not check['valid']:raise ValueError(tr('Die Struktur enthält Fehler: ','The structure contains errors: ')+'; '.join(i['message'] for i in check['issues'] if i['severity']=='error'))
    m=from_graph(req['graph'])
    if action=='analyze':return information(m)
    if action=='descriptors':return descriptors(m)
    if action=='cleanup':return dict(graph=to_graph(m,original=req['graph']),**information(m))
    if action=='molfile':
        bonding.ensure_ctab_stereo(m)
        return dict(text=Chem.MolToMolBlock(m,forceV3000=any(b.get('kind','covalent')!='covalent' for b in req['graph'].get('bonds',[]))))
    if action=='conformer':return conformer(req['graph'])
    raise ValueError(tr('Unbekannte Chemie-Aktion.','Unknown chemistry action.'))

if __name__=='__main__':
    try:
        result=run(json.load(sys.stdin))
        print(json.dumps(dict(ok=True,result=result),ensure_ascii=False,allow_nan=False))
    except Exception as e:
        print(json.dumps(dict(ok=False,error=str(e)),ensure_ascii=False))


