from pathlib import Path
import os,sys,json,time
r=Path(__file__).resolve().parents[1];sys.path.insert(0,str(r/'chemistry'));os.environ['MOLECULE_STUDIO_CACHE']=str(r/'.test-data/potential-cache')
import chemistry as c
start=time.time();graph=c.run(dict(action='import',text='CCCCO'))['graph'];model=c.run(dict(action='conformer',graph=graph));result=c.run(dict(action='potentialSurface',model=model));assert result['converged'] and result['electrons']==42 and abs(result['integratedElectrons']-42)<.5
report=dict(molecule='Butan-1-ol',seconds=time.time()-start,electrons=result['electrons'],integratedElectrons=result['integratedElectrons'],densityBytes=len(result['densityCube']),potentialBytes=len(result['potentialCube']),farField=result['farField'],method=result['method'])
(r/'.test-data/potential-organic.json').write_text(json.dumps(report,indent=2),encoding='utf-8');print(json.dumps(report),flush=True)
