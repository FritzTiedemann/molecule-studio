import pathlib,sys,os,json,math
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
os.environ.update(OMP_NUM_THREADS='4',OPENBLAS_NUM_THREADS='4',PYTHONDONTWRITEBYTECODE='1')
OUT=pathlib.Path(os.environ.get('STUDIO_QUANTUM_TEST_DIR',ROOT/'.test-data/quantum417'));OUT.mkdir(parents=True,exist_ok=True);(OUT/'work').mkdir(exist_ok=True)
os.environ.update(MOLECULE_STUDIO_CACHE=str(OUT/'cache'),MOLECULE_STUDIO_WORK=str(OUT/'work'))
import chemistry as c,quantum_policy as policy
checks=[]
def run():
 for name,smiles in [('Bromethan','CCBr'),('Iodmethan','CI'),('Selenwasserstoff','[SeH2]'),('Bromid','[Br-]'),('Zinkion','[Zn+2]'),('Silicium','C[SiH3]')]:
  graph=c.run(dict(action='import',text=smiles))['graph'];model=c.run(dict(action='conformer',graph=graph));manifest=c.run(dict(action='molecularOrbitals',model=model,basis='auto'))
  assert manifest['converged'] and manifest['orthonormalityError']<1e-6
  assert manifest['electrons']+manifest['coreElectrons']==manifest['totalElectrons']
  assert sum(r['occupancy'] for r in manifest['orbitals'])==manifest['electrons']
  assert all(manifest['orbitals'][i]['energyEV']<=manifest['orbitals'][i+1]['energyEV']+1e-7 for i in range(len(manifest['orbitals'])-1))
  result=dict(graph=graph,model=model,manifest=manifest)
  if name in ('Bromethan','Iodmethan','Bromid'):
   result['potential']=c.run(dict(action='potentialSurface',model=model,basis='auto'));p=result['potential']
   assert p['converged'] and abs(p['integratedElectrons']-p['electrons'])<1e-5
   assert max(abs(v-p['farField']['monopoleExpectation']) for v in p['farField']['potential'])<2e-4
   result['surface']=c.run(dict(action='orbitalSurface',model=model,basis=manifest['basis'],index=manifest['homo']))
   assert result['surface']['converged'] and result['surface']['cube']
  (OUT/(name+'.json')).write_text(json.dumps(result),encoding='utf-8')
  checks.append(dict(name=name,basis=manifest['basis'],functions=manifest['basisFunctions'],electrons=manifest['electrons'],core=manifest['coreElectrons'],potential='potential' in result))
  print(checks[-1],flush=True)
 assert 'Br' in policy.elements('sto-3g') and 'I' in policy.elements('def2-svp')
 assert all(e in policy.elements('def2-svp') for e in ['H','C','N','O','F','Si','P','S','Cl','Br','Se','I','Xe','Zn','Au','Rn'])
try:run()
finally:(OUT/'report.json').write_text(json.dumps(checks,indent=2),encoding='utf-8')
