import sys,os,json,pathlib,time
ROOT=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'chemistry'))
os.environ['MOLECULE_STUDIO_CACHE']=str(ROOT/'.test-data/cache')
import chemistry
start=time.time()
g=chemistry.run(dict(action='import',text='O'))['graph']
model=chemistry.run(dict(action='conformer',graph=g))
xyz=[(0.,0.,0.),(0.,-.757,.587),(0.,.757,.587)]
for atom,coordinates in zip(model['atoms'],xyz):
    for key,value in zip(('x','y','z'),coordinates):atom[key]=value
manifest=chemistry.run(dict(action='molecularOrbitals',model=model))
assert manifest['converged'] and manifest['electrons']==10 and manifest['homo']==4
assert -75.1<manifest['totalEnergyHartree']<-74.8
assert manifest['orthonormalityError']<1e-6
surface=chemistry.run(dict(action='orbitalSurface',model=model,index=4,isovalue=.035))
assert len(surface['cube'])>1000
report=dict(date='2026-10-27',elapsed=time.time()-start,method=manifest['method'],electrons=manifest['electrons'],energy=manifest['totalEnergyHartree'],orthonormalityError=manifest['orthonormalityError'],cubeBytes=len(surface['cube']))
(ROOT/'.test-data').mkdir(exist_ok=True)
(ROOT/'.test-data/quantum-probe.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps(report),flush=True)
