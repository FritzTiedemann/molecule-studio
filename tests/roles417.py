import pathlib,sys,os,json,copy,math
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'));os.environ['PYTHONDONTWRITEBYTECODE']='1'
import chemistry as c,assistant_chemistry as ac
from rdkit import Chem
out=ROOT/'.test-data/roles417';out.mkdir(parents=True,exist_ok=True);checks=[]
# The Fischer esterification written by tests/catalysis417.py; in a fresh clone that test has not run yet.
fischer=ROOT/'.test-data/catalysis417/fischer-0.json'
if not fischer.exists():
    import subprocess;subprocess.run([sys.executable,str(ROOT/'tests'/'catalysis417.py')],check=True,cwd=str(ROOT))
items=json.loads(fischer.read_text(encoding='utf-8'))['items']
for r in items:r['coefficient']=1
for i,r in enumerate(items):r['quantity']=dict(mode='amount',value=10 if r['role']=='reactant' else 8 if r['role']=='product' else 1,unit='mmol')
v=c.run(dict(action='reactionQuantities',items=items));assert v['balanced'] and v['complete'] and len(v['limiting'])==2
assert all(math.isclose(r['yieldPercent'],80) for r in v['rows'] if r['role']=='product');checks.append('Catalyst excluded from net balance and limiting reagents, 80% yield')
for mode,q,expected in [('mass',dict(value=46.069,unit='mg'),1),('solution',dict(value=2,unit='mL',concentration=.5),1),('liquid',dict(value=.1,unit='mL',density=.789),.0789/46.069*1000),('equivalents',dict(value=.1,unit='eq'),1)]:
 trial=copy.deepcopy(items);trial[1]['quantity']=dict(mode=mode,**q);r=c.run(dict(action='reactionQuantities',items=trial,reference=items[0]['id']))
 assert math.isclose(r['rows'][1]['mmol'],expected,rel_tol=1e-6),(mode,r['rows'][1]);checks.append(mode+' conversion')
for invalid in ['nan','inf','-1','1.2.3']:
 trial=copy.deepcopy(items);trial[0]['quantity']['value']=invalid
 try:c.run(dict(action='reactionQuantities',items=trial));raise AssertionError(invalid)
 except ValueError:pass
checks.append('Invalid numeric values rejected')
m=c.run(dict(action='automaticAtomMapping',items=items));assert m['complete'];assert all(a['object']!=items[2]['id'] for a in m['assignments']);checks.append('Automatic mapping with declared catalyst')
rxn=c.run(dict(action='exportRXN',items=items));back=c.run(dict(action='importRXN',text=rxn['text']));assert len(back['items'])==len(items) and sum(r['role']=='reagent' for r in back['items'])==1;checks.append('RXN agent exchange with catalyst')
# A spectator must not receive a regenerated-catalyst badge.
data=json.loads(fischer.read_text(encoding='utf-8'))['candidate']['preview']
spectator=copy.deepcopy(items[1]);spectator['role']='catalyst'
report=ac.catalyst_report(c,data,[spectator]);assert all(r['status']!='regenerated' for r in report);checks.append('Consumed alcohol cannot be certified as regenerated catalyst')
(out/'report.json').write_text(json.dumps(checks,indent=2),encoding='utf-8');print(json.dumps(checks))
