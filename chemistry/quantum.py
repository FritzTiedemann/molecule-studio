"""Native Windows Psi4 adapter. Source-geometry validation retained from the reference."""
import os,pathlib,json,hashlib,subprocess,tempfile
import i18n
from i18n import tr
import numpy as np
from runtime_support import QUANTUM_DEPS
METHOD='RHF/STO-3G · Psi4'
CACHE_VERSION='psi4-1.11-adapter-6'
from quantum_policy import choose,LABELS,MAX_ATOMS,potential_alternative,orbital_fallback
def prepare(core,model,action):
    graph=model.get('sourceGraph')
    if not graph:raise ValueError(tr('3D-Modell neu öffnen: Die chemische Zuordnung fehlt.','Open the 3D model again: the chemical assignment is missing.'))
    m=core.from_graph(graph);full=core.Chem.AddHs(m);atoms=model.get('atoms',[])
    if model.get('sourceIdentity')!=core.name_identity(m) or model.get('sourceAtomIds')!=[a['id'] for a in graph['atoms']]:raise ValueError(tr('Das Orbitalmodell gehört nicht zur aktuellen Struktur.','The orbital model does not belong to the current structure.'))
    xyz=np.asarray([[a[k] for k in ('x','y','z')] for a in atoms],dtype=float)
    if len(atoms)!=full.GetNumAtoms() or xyz.shape!=(len(atoms),3) or not np.isfinite(xyz).all() or np.abs(xyz).max()>1000 or [a['element'] for a in atoms]!=[a.GetSymbol() for a in full.GetAtoms()]:raise ValueError(tr('Das gespeicherte 3D-Modell passt nicht zur Struktur. Mit „3D-Modell neu berechnen“ aktualisieren.','The saved 3D model does not fit the structure. Update it with “Recalculate 3D model”.'))
    edges=sorted((min(b['a'],b['b']),max(b['a'],b['b']),b['order']) for b in model.get('bonds',[]))
    visual=core.Chem.Mol(full);core.Chem.Kekulize(visual,clearAromaticFlags=True)
    if edges!=sorted((min(b.GetBeginAtomIdx(),b.GetEndAtomIdx()),max(b.GetBeginAtomIdx(),b.GetEndAtomIdx()),int(b.GetBondTypeAsDouble())) for b in visual.GetBonds()):raise ValueError(tr('Der Bindungsgraph des 3D-Modells stimmt nicht überein.','The bond graph of the 3D model does not match.'))
    from projections import verify_model
    verify_model(full,model)
    if len(atoms)>MAX_ATOMS:raise ValueError(tr(f'Die lokale Quantenrechnung unterstützt bis zu {MAX_ATOMS} Atome einschließlich H.', f'The local quantum calculation supports up to {MAX_ATOMS} atoms including H.'))
    charge=core.Chem.GetFormalCharge(full);electrons=sum(a.GetAtomicNum() for a in full.GetAtoms())-charge
    radicals=sum(a.GetNumRadicalElectrons() for a in full.GetAtoms())
    alkali_atom=len(atoms)==1 and full.GetAtomWithIdx(0).GetAtomicNum() in (3,11,19,37,55,87)
    if action=='potential' and electrons%2 and (radicals==1 or alkali_atom):
        multiplicity=2
    elif radicals==0 and electrons%2==0:
        multiplicity=1
    else:
        raise ValueError(tr('Für diese Struktur ist der Spinzustand nicht eindeutig ableitbar. Das Potential unterstützt geschlossene Schalen und einfache Dublett-Radikale.','The spin state cannot be derived unambiguously for this structure. The potential supports closed shells and simple doublet radicals.') if action=='potential' else tr('Die RHF-Orbitalrechnung unterstützt geschlossene Schalen.','The RHF orbital calculation supports closed shells.'))
    if len(xyz)>1 and min(np.linalg.norm(xyz[i]-xyz[j]) for i in range(len(xyz)) for j in range(i))<.25:raise ValueError(tr('Die Kernpositionen sind für eine Orbitalrechnung zu nah beieinander.','The nuclear positions are too close together for an orbital calculation.'))
    key=hashlib.sha256(json.dumps([CACHE_VERSION,METHOD,charge,[(a['element'],*[a[k] for k in ('x','y','z')]) for a in atoms]],sort_keys=True).encode()).hexdigest()
    return atoms,charge,key,multiplicity

def plan(core,req,action):
    """A quantum request checked and prepared: {'cached': result} when it was computed before, else {'job': …,
    'resultFile': …} – the job for the Psi4 process (qm_server.py via desktop/quantum-service.cjs, or qm_worker.py)
    and the file its result is kept in."""
    atoms,charge,key,multiplicity=prepare(core,req['model'],action)
    requested=req.get('basis','auto');basis=choose(atoms,charge,requested,action)
    orbital_set=req.get('orbitalSet','canonical') if action!='potential' else 'canonical'
    if basis not in LABELS or orbital_set not in ('canonical','localized'):raise ValueError(tr('Unbekanntes Orbitalverfahren.','Unknown orbital method.'))
    alternative=(potential_alternative(atoms,charge,basis) if requested=='auto' else None) if action=='potential' else orbital_fallback(atoms,basis,requested)
    key=hashlib.sha256((key+'|'+basis+'|'+orbital_set+(f'|potential-6|{multiplicity}|{alternative}' if action=='potential' else '')+('|en' if i18n.LANGUAGE=='en' else '')).encode()).hexdigest()
    folder=pathlib.Path(os.environ.get('MOLECULE_STUDIO_CACHE',str(pathlib.Path.home()/'AppData/Local/MoleculeStudio/cache')))/'quantum'/key
    folder.mkdir(parents=True,exist_ok=True)
    result_file=folder/'manifest-v6.json' if action=='manifest' else folder/'potential-v6.json' if action=='potential' else folder/('orbital-'+str(int(req.get('index',-1)))+'.json')
    if result_file.exists():
        # A prefetch (desktop/quantum-service.cjs) only needs to know the result is there, not its megabytes.
        if req.get('prefetch'):return dict(cached=dict(prefetched=True))
        try:
            result=json.loads(result_file.read_text(encoding='utf-8'));os.utime(result_file,None);return dict(cached=result)
        except (ValueError,OSError):result_file.unlink(missing_ok=True)
    # The results carry texts (notes, messages) in the interface language; German keeps the old cache keys.
    job=dict(language=i18n.LANGUAGE,action=action,bonds=req['model'].get('bonds',[]),atoms=atoms,charge=charge,key=key,index=req.get('index'),isovalue=req.get('isovalue',.035),basis=basis,alternativeBasis=alternative,orbitalSet=orbital_set,multiplicity=multiplicity)
    return dict(job=job,resultFile=str(result_file))

def store(result_file,payload):
    """Keeps a result for the next time (written whole or not at all)."""
    result_file=pathlib.Path(result_file)
    with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=result_file.parent,suffix='.tmp',delete=False) as stream:
        temporary=pathlib.Path(stream.name)
        try:json.dump(payload,stream,allow_nan=False)
        except Exception:
            stream.close()
            temporary.unlink(missing_ok=True)
            raise
    try:os.replace(temporary,result_file)
    finally:temporary.unlink(missing_ok=True)

def calculate(core,req,action):
    """One request in its own Psi4 process (qm_worker.py). The program uses the long-lived process instead."""
    planned=plan(core,req,action)
    if 'cached' in planned:return planned['cached']
    executable=QUANTUM_DEPS/'python.exe'
    if not executable.exists():raise ValueError(tr('Die native Molekülorbital-Laufzeit fehlt. Das vollständige Setup erneut installieren.','The native molecular orbital runtime is missing. Install the complete setup again.'))
    env=dict(os.environ);env.pop('PYTHONHOME',None);env.pop('PYTHONPATH',None)
    env['PATH']=str(QUANTUM_DEPS/'Library/bin')+os.pathsep+str(QUANTUM_DEPS)+os.pathsep+env.get('PATH','')
    env['PSIDATADIR']=str(QUANTUM_DEPS/'Library/share/psi4');env['MOLECULE_STUDIO_QM_PREFIX']=str(QUANTUM_DEPS)
    with tempfile.TemporaryDirectory(prefix='qm-',dir=os.environ.get('MOLECULE_STUDIO_WORK')) as scratch:
        env['PSI_SCRATCH']=scratch
        proc=subprocess.run([str(executable),str(pathlib.Path(__file__).parent/'qm_worker.py')],input=json.dumps(planned['job']),text=True,encoding='utf-8',capture_output=True,cwd=scratch,env=env,timeout=600,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    try:result=json.loads(proc.stdout)
    except Exception:raise ValueError(tr('Die Quantenchemie-Laufzeit konnte kein Ergebnis liefern: ','The quantum chemistry runtime could not deliver a result: ')+proc.stderr[-1400:])
    if not result.get('ok'):raise ValueError(result.get('error',tr('Quantenrechnung fehlgeschlagen.','Quantum calculation failed.')))
    store(planned['resultFile'],result['result'])
    return result['result']

def manifest(core,req):return calculate(core,req,'manifest')
def surface(core,req):return calculate(core,req,'surface')
def potential(core,req):return calculate(core,req,'potential')

ACTIONS={'molecularOrbitals':'manifest','orbitalSurface':'surface','potentialSurface':'potential'}
def quantum_plan(core,req):
    if req.get('for') not in ACTIONS:raise ValueError(tr('Unbekannte Quantenrechnung.','Unknown quantum calculation.'))
    return plan(core,req,ACTIONS[req['for']])
