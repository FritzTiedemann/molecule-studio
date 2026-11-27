from pathlib import Path
import os,sys,json
r=Path(__file__).resolve().parents[1];sys.path.insert(0,str(r/'chemistry'));os.environ['MOLECULE_STUDIO_CACHE']=str(r/'.test-data/potential-cache')
import chemistry as c
reports=[]
for text,charge in [('O',0),('[NH4+]',1)]:
 g=c.run(dict(action='import',text=text))['graph'];model=c.run(dict(action='conformer',graph=g));result=c.run(dict(action='potentialSurface',model=model));far=result['farField'];expected=charge*.529177210903/100
 assert result['charge']==charge and max(abs(v-expected) for v in far['potential'])<.0003,(text,far)
 assert abs(result['integratedElectrons']-result['electrons'])<.35
 reports.append(dict(smiles=text,electrons=result['integratedElectrons'],far=far,method=result['method']))
(r/'.test-data/potential-physics.json').write_text(json.dumps(reports,indent=2),encoding='utf-8');print(json.dumps(reports),flush=True)
