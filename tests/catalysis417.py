import pathlib,sys,os,json
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
os.environ.update(OMP_NUM_THREADS='4',OPENBLAS_NUM_THREADS='4',PYTHONDONTWRITEBYTECODE='1')
import chemistry as c,assistant_chemistry as ac
OUT=ROOT/'.test-data/catalysis417';OUT.mkdir(parents=True,exist_ok=True);checks=[]
def rows(spec):return [dict(id=str(i),role=role,name=s,coefficient=.1 if role=='catalyst' else 1,graph=c.run(dict(action='import',text=s))['graph']) for i,(role,s) in enumerate(spec)]
def run():
 cases=[('fischer-'+str(i),[('reactant','CC(=O)O'),('reactant','CCO'),('catalyst',acid),('product','CCOC(C)=O'),('product','O')],'fischer') for i,acid in enumerate(['OS(=O)(=O)O','OP(=O)(O)O','Cl','Br','[OH3+]','CS(=O)(=O)O','Cc1ccc(S(=O)(=O)O)cc1'])]
 cases += [('alcohol-primary',[('reactant','CCCO'),('reactant','Br'),('catalyst','OS(=O)(=O)O'),('product','CCCBr'),('product','O')],'alcohol_halide'),('alcohol-tertiary',[('reactant','CC(C)(C)O'),('reactant','Cl'),('catalyst','OS(=O)(=O)O'),('product','CC(C)(C)Cl'),('product','O')],'alcohol_sn1'),('hydration',[('reactant','C=C'),('reactant','O'),('catalyst','OS(=O)(=O)O'),('product','CCO')],'hydration'),('aldol',[('reactant','CC=O'),('reactant','CC=O'),('catalyst','[OH-]'),('product','CC(O)CC=O')],'aldol')]
 for name,spec,kind in cases:
  inputs=rows(spec);r=ac.prepare(c,dict(items=inputs,condition='auto',useRetrosynthesis=False,seconds=12));matches=[v for v in r['candidates'] if v['kind']==kind];assert matches,(name,[v['kind'] for v in r['candidates']])
  candidate=matches[0];assert all(x['status']=='regenerated' for x in candidate['catalystChecks']),(name,candidate['catalystChecks'])
  assert all(x['participationSteps'] and x['atomMaps'] for x in candidate['catalystChecks'])
  assert all(s['electronValidation']['valid'] for s in candidate['preview']['steps'])
  assert candidate['assessmentInput']['materialBalance']['allRequiredContained']
  (OUT/(name+'.json')).write_text(json.dumps(dict(items=inputs,candidate=candidate),ensure_ascii=False),encoding='utf-8');checks.append(dict(name=name,kind=kind,steps=len(candidate['preview']['steps']),status='regenerated'));print(checks[-1],flush=True)
try:run()
finally:(OUT/'report.json').write_text(json.dumps(checks,indent=2),encoding='utf-8')
