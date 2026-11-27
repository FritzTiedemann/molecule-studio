import pathlib,sys,os,json
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
os.environ.update(OMP_NUM_THREADS='2',OPENBLAS_NUM_THREADS='2',PYTHONDONTWRITEBYTECODE='1')
OUT=pathlib.Path(os.environ.get('STUDIO_QUANTUM_TEST_DIR',ROOT/'.test-data/quantum417'));os.environ.update(MOLECULE_STUDIO_CACHE=str(OUT/'cache'),MOLECULE_STUDIO_WORK=str(OUT/'work'))
import chemistry as c
checks=[]
def run():
 for name,smiles,basis,kind in [('bromobenzene','Brc1ccccc1','def2-svp','canonical'),('iodomethane-localized','CI','def2-svp','localized')]:
  graph=c.run(dict(action='import',text=smiles))['graph'];model=c.run(dict(action='conformer',graph=graph))
  r=c.run(dict(action='molecularOrbitals',model=model,basis=basis,orbitalSet=kind))
  assert r['converged'] and r['orthonormalityError']<1e-6
  if kind=='localized':
   assert r['localizationDensityError']<1e-6 and all(o['energyEV'] is None for o in r['orbitals'])
   surface=c.run(dict(action='orbitalSurface',model=model,basis=basis,orbitalSet=kind,index=len(r['orbitals'])-1));assert surface['cube']
  else:
   assert r['basisFunctions']>120 and r['scfType']=='density-fitted'
   potential=c.run(dict(action='potentialSurface',model=model,basis=basis));assert abs(potential['integratedElectrons']-potential['electrons'])<1e-5
  checks.append(dict(name=name,functions=r['basisFunctions'],electrons=r['electrons'],core=r['coreElectrons'],method=r['scfType'],localized=kind=='localized'));print(checks[-1],flush=True)
 for smiles in ['[CH3]','[Cu+2]']:
  model=c.run(dict(action='conformer',graph=c.run(dict(action='import',text=smiles))['graph']))
  try:c.run(dict(action='molecularOrbitals',model=model));raise AssertionError('Unsupported open shell accepted')
  except ValueError as e:assert 'Schale' in str(e) or 'Radikal' in str(e);checks.append(dict(smiles=smiles,rejected=str(e)))
try:run()
finally:(OUT/'extended-report.json').write_text(json.dumps(checks,indent=2),encoding='utf-8')
