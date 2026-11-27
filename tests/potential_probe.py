from pathlib import Path
import os,sys,json,time
r=Path(__file__).resolve().parents[1];sys.path.insert(0,str(r/'chemistry'));os.environ['MOLECULE_STUDIO_CACHE']=str(r/'.test-data/potential-cache')
import chemistry as c
start=time.time();g=c.run(dict(action='import',text='O'))['graph'];model=c.run(dict(action='conformer',graph=g));result=c.run(dict(action='potentialSurface',model=model))
assert result['converged'] and result['electrons']==10 and abs(result['integratedElectrons']-10)<.35
assert 'ESP' in result['potentialCube'][:200] or len(result['potentialCube'])>1000
(r/'.test-data/potential.json').write_text(json.dumps(result),encoding='utf-8')
print(json.dumps(dict(seconds=time.time()-start,electrons=result['integratedElectrons'],method=result['method'],potentialBytes=len(result['potentialCube']),densityBytes=len(result['densityCube']))),flush=True)
