"""Bounded local calculations and independent data adapters for Studio 3."""
import pathlib,subprocess,tempfile,re,urllib.parse
from i18n import tr
from collections import Counter
from rdkit import Chem
from rdkit.Chem import rdMolDescriptors

# Allen electronegativities (IUPAC bond-electron allegiance); ties share electrons.
ALLEN={'H':2.300,'He':4.160,'Li':.912,'Be':1.576,'B':2.051,'C':2.544,'N':3.066,'O':3.610,'F':4.193,'Ne':4.787,
       'Na':.869,'Mg':1.293,'Al':1.613,'Si':1.916,'P':2.253,'S':2.589,'Cl':2.869,'Ar':3.242,'K':.734,'Ca':1.034,
       'Ga':1.756,'Ge':1.994,'As':2.211,'Se':2.424,'Br':2.685,'Kr':2.966,'Rb':.706,'Sr':.963,'I':2.359,'Cs':.659,'Ba':.881}

def oxidation(core,req):
    source=req['graph'];check=core.validate_graph(source)
    if not check.get('valid') or check.get('empty'):raise ValueError(tr('Zuerst eine gültige Struktur zeichnen.','Draw a valid structure first.'))
    m=core.from_graph(source)
    if any(a.GetNumRadicalElectrons() and (a.GetDegree() or a.GetTotalNumHs()) for a in m.GetAtoms()):raise ValueError(tr('Für offene Schalen ist die eindeutige Oxidationszahlzuordnung hier noch nicht abgesichert.','For open shells, a unique assignment of oxidation states is not yet safeguarded here.'))
    for a in m.GetAtoms():
        if a.GetDegree() and a.GetSymbol() not in ALLEN:raise ValueError(tr('Gebundene Übergangsmetalle, Koordinations- und nicht unterstützte Elemente werden nicht automatisch zugeordnet. Einzelne Ionen sind möglich.','Bonded transition metals, coordination and unsupported elements are not assigned automatically. Single ions are possible.'))
    full=Chem.AddHs(m);Chem.Kekulize(full,clearAromaticFlags=True);values=[a.GetFormalCharge() for a in full.GetAtoms()]
    for b in full.GetBonds():
        if b.GetBondType() not in (Chem.BondType.SINGLE,Chem.BondType.DOUBLE,Chem.BondType.TRIPLE):raise ValueError(tr('Nur gewöhnliche kovalente Bindungen werden unterstützt.','Only ordinary covalent bonds are supported.'))
        i,j=b.GetBeginAtomIdx(),b.GetEndAtomIdx();a,z=full.GetAtomWithIdx(i),full.GetAtomWithIdx(j)
        # Metal-carbon structures require ligand conventions outside this calculator.
        metals={'Li','Be','Na','Mg','Al','K','Ca','Ga','Rb','Sr','Cs','Ba'}
        if a.GetSymbol() in metals and z.GetSymbol()!='H' or z.GetSymbol() in metals and a.GetSymbol()!='H':raise ValueError(tr('Für Metall-Ligand-Bindungen bitte eine fachlich begründete Zuordnung verwenden.','For metal–ligand bonds, please use a chemically justified assignment.'))
        delta=ALLEN[z.GetSymbol()]-ALLEN[a.GetSymbol()];n=int(b.GetBondTypeAsDouble())*(1 if delta>1e-8 else -1 if delta< -1e-8 else 0);values[i]+=n;values[j]-=n
    if sum(values)!=Chem.GetFormalCharge(full):raise ValueError(tr('Die Oxidationszahlsumme stimmt nicht mit der Gesamtladung überein.','The sum of oxidation states does not match the total charge.'))
    rows=[]
    for i,a in enumerate(m.GetAtoms()):
        hs=[n.GetIdx() for n in full.GetAtomWithIdx(i).GetNeighbors() if n.GetIdx()>=m.GetNumAtoms()]
        rows.append(dict(id=source['atoms'][i]['id'],element=a.GetSymbol(),value=values[i],hydrogens=len(hs),hydrogenValues=[values[j] for j in hs]))
    reference=Chem.RemoveHs(Chem.Mol(m));rdMolDescriptors.CalcOxidationNumbers(reference)
    comparison=[a.GetIntProp('OxidationNumber') for a in reference.GetAtoms()]
    return dict(atoms=rows,charge=Chem.GetFormalCharge(full),sum=sum(values),method=tr('IUPAC-Bindungselektronen-Zuordnung · Allen-Elektronegativität','IUPAC bonding-electron assignment · Allen electronegativity'),
                rdkitComparison=comparison,note=tr('Formale Oxidationszahlen aus der gezeichneten Lewis-Struktur. Resonanzabhängige Einzelatomzuordnungen können variieren. Keine Partialladungen; keine allgemeine Metallkomplex-Zuordnung. Allen-Konvention: C–I und P–H können von vereinfachten Tabellenregeln abweichen.','Formal oxidation states from the drawn Lewis structure. Resonance-dependent single-atom assignments can vary. No partial charges; no general metal-complex assignment. Allen convention: C–I and P–H can differ from simplified table rules.'))

def maygen(core,m):
    if len(Chem.GetMolFrags(m))!=1 or any(a.GetFormalCharge() or a.GetIsotope() or a.GetNumRadicalElectrons() for a in m.GetAtoms()):return None
    counts=Counter(a.GetSymbol() for a in Chem.AddHs(m).GetAtoms());heavy=sum(v for k,v in counts.items() if k!='H')
    # This tested domain permits rings and multiple bonds, with fixed conventional C/N/O valences.
    if set(counts)-{'C','H','N','O'} or not 1<=counts['C']<=7 or heavy>8 or counts['N']>2 or counts['O']>3:return None
    formula=rdMolDescriptors.CalcMolFormula(m);jar=core.RESOURCE/'maygen.jar'
    if not jar.exists():raise ValueError(tr('Der lokale MAYGEN-Generator fehlt im App-Paket.','The local MAYGEN generator is missing from the app package.'))
    with tempfile.TemporaryDirectory(prefix='MoleculeStudio-Isomere-') as folder:
        try:r=subprocess.run([str(core.JAVA),'-Xmx256m','-jar',str(jar),'-f',formula,'-smi','-o',folder],capture_output=True,text=True,timeout=12)
        except subprocess.TimeoutExpired:raise ValueError(tr('Die Konstitutionssuche hat das lokale Zeitlimit erreicht. Für diese Formel wird keine vollständige Liste behauptet.','The constitution search reached the local time limit. No complete list is claimed for this formula.'))
        files=list(pathlib.Path(folder).glob('*.smi'))
        if r.returncode or not files:raise ValueError(tr('MAYGEN konnte für diese Formel keine geprüfte Liste erzeugen.','MAYGEN could not produce a checked list for this formula.'))
        if files[0].stat().st_size>4_000_000:raise ValueError(tr('Der Suchraum überschreitet die lokale Ergebnisgrenze.','The search space exceeds the local result limit.'))
        smiles=files[0].read_text().splitlines()
    seen=set();pool=[]
    for s in smiles:
        n=Chem.MolFromSmiles(s)
        if n is None or rdMolDescriptors.CalcMolFormula(n)!=formula or Chem.GetFormalCharge(n) or any(a.GetNumRadicalElectrons() for a in n.GetAtoms()):raise ValueError(tr('Ein generierter Graph hat die unabhängige Formel-/Valenzprüfung nicht bestanden.','A generated graph failed the independent formula/valence check.'))
        Chem.RemoveStereochemistry(n);key=Chem.MolToSmiles(n)
        if key not in seen:seen.add(key);pool.append((n,tr('MAYGEN 1.8 · lokal · RDKit rückgeprüft','MAYGEN 1.8 · local · checked back with RDKit')))
    return pool

def chembl(core,req):
    q=req.get('text','').strip()
    if not q or len(q)>200 or any(ord(c)<32 for c in q):raise ValueError(tr('Suchbegriff mit 1 bis 200 Zeichen eingeben.','Enter a search term with 1 to 200 characters.'))
    data=core.fetch('https://www.ebi.ac.uk/chembl/api/data/molecule/search.json?'+urllib.parse.urlencode({'q':q,'limit':12}))
    out=[]
    for row in data.get('molecules',[]):
        structures=row.get('molecule_structures') or {};s=structures.get('canonical_smiles')
        if not s:continue
        n=Chem.MolFromSmiles(s)
        if n is None:continue
        key=structures.get('standard_inchi_key')
        if key and Chem.MolToInchiKey(n)!=key:continue
        cid=row.get('molecule_chembl_id','');name=row.get('pref_name') or cid
        candidate=core.candidate(name,'',s,tr('ChEMBL · Struktur lokal geprüft','ChEMBL · structure checked locally'));candidate.update(externalId=cid,url='https://www.ebi.ac.uk/chembl/explore/compound/'+urllib.parse.quote(cid,safe=''))
        out.append(candidate)
    return out
