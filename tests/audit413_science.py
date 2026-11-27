"""Realistic structure tasks with independent inventory and identity assertions."""
import sys,json,os,pathlib,copy,time,traceback,tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'chemistry'))
import chemistry as core
from rdkit import Chem
from rdkit.Chem import rdMolDescriptors
OUT=ROOT/'.test-data/audit413-science';OUT.mkdir(parents=True,exist_ok=True)
os.environ['MOLECULE_STUDIO_CACHE']=str(OUT/'cache');os.environ['PYTHONDONTWRITEBYTECODE']='1'
checks=[]
def record(feature,example,details=''):
 checks.append(dict(feature=feature,example=example,details=details));print(feature+': '+example,flush=True)
def graph(s):return core.run(dict(action='import',text=s))['graph']
def identity(g):return core.name_identity(core.from_graph(g))
def run():
 for smi,formula in [('CCO','C2H6O'),('c1ccccc1','C6H6'),('C[C@H](O)C(=O)O','C3H6O3'),('CC(=O)Oc1ccccc1C(=O)O','C9H8O4'),('[Na+].[Cl-]','ClNa'),('[Cu+2].[O-]S(=O)(=O)[O-]','CuO4S')]:
  g=graph(smi);v=core.validate_graph(g);assert v['valid'],v;assert v['formula']==formula,v
  for action in ['molfile','exportSDF']:
   text=core.run(dict(action=action,graph=g,items=[dict(name='Probe',graph=g)]))['text'];n=Chem.MolFromMolBlock(text.split('$$$$')[0]);assert n is not None;assert core.name_identity(n)==identity(g),(action,smi)
  clean=core.run(dict(action='normalizeLayout',graph=g,length=40))['graph'];assert identity(clean)==identity(g)
  record('struktur-austausch',smi,'Valenz, Formel, MOL/SDF-Rundlauf und Anordnung erhalten vollständige Identität')
 templates=core.bonding.templates(core)
 for row in templates:
  g=row['graph'];v=core.validate_graph(g);assert v['valid'],v;assert all(b['kind']=='coordinate' for b in g['bonds']);assert v['charge']==sum(a.get('charge',0) for a in g['atoms'])
  for a in g['atoms']:
   if a['element']=='N':assert v['hydrogensById'][a['id']]==3
  clean=core.run(dict(action='normalizeLayout',graph=g,length=40))['graph'];assert identity(clean)==identity(g)
  for a,b in zip(g['atoms'][1:],clean['atoms'][1:]):assert a['x']*b['y']-a['y']*b['x']==0
  reread=core.to_graph(Chem.MolFromSmiles(identity(g)));assert identity(reread)==identity(g)
  if not g['atoms'][0].get('chiral'):
   text=core.run(dict(action='molfile',graph=g))['text'];n=Chem.MolFromMolBlock(text);assert core.name_identity(n)==identity(g);assert all(b['kind']=='coordinate' for b in core.to_graph(n)['bonds'])
  else:
   for action in ['molfile','exportSDF']:
    try:core.run(dict(action=action,graph=g,items=[row]));raise AssertionError('Stereoverlust nicht abgefangen')
    except ValueError as e:assert 'nicht verlustfrei' in str(e)
  record('komplexe',row['name'],'Donor-H, Gesamtladung, Koordinationsart, Geometrieerhalt, SMILES und CTAB-Grenzen')
 assert identity(templates[0]['graph'])!=identity(templates[1]['graph'])
 for smi,formula,hs in [('c1cccn->2c1-c1n->3cccc1.[Cu]23(Cl)Cl','C10H8Cl2CuN2',0),('[NH2]1CC[NH2]->[Cu+2]<-1','C2H8CuN2+2',2)]:
  g=graph(smi);v=core.validate_graph(g);assert v['valid'],v;assert v['formula']==formula;edges=[b for b in g['bonds'] if b.get('kind')=='coordinate'];assert len(edges)==2;assert all(v['hydrogensById'][b['a']]==hs for b in edges);n=Chem.MolFromMolBlock(core.run(dict(action='molfile',graph=g))['text']);assert core.name_identity(n)==identity(g);record('chelatkomplexe',smi,'Zwei Donoratome und Ligandenvalenz im allgemeinen Graphen, kein spezieller Baustein nötig')
 for g in [templates[0]['graph'],templates[4]['graph']]:
  r=core.run(dict(action='aiStructureContext',graph=g));assert any(c['id']=='coordination' for c in r['knowledge']['cards']);assert r['description']['bonds'][0]['kind']=='coordinate';assert r['description']['bonds'][0]['donor']==g['bonds'][0]['a'];assert any(a['explicitHs']==3 for a in r['description']['atoms']);record('ki-bindungskontext',g['atoms'][0]['element'],'Bindungsarten, Donor und explizite H im Kontext; keine erfundene Ligandenfeldrechnung')
 exported=core.run(dict(action='exportSDF',items=[dict(name='Leerer Entwurf',graph=dict(atoms=[],bonds=[])),dict(name='Ethanol',graph=graph('CCO')),dict(name='Natriumchlorid',graph=graph('[Na+].[Cl-]'))]));assert exported['count']==2 and exported['skippedEmpty']==1
 supplier=Chem.SDMolSupplier();supplier.SetData(exported['text'],sanitize=True,removeHs=False);assert len(list(supplier))==2;record('sdf-projekt','Ethanol, NaCl und leerer Entwurf','Zwei vollständige Datensätze; leere Zeichnung ausdrücklich gezählt')
 for smi in ['[Na+].[Cl-]','[Mg+2].[Cl-].[Cl-]','[K+].CC(=O)[O-]']:
  g=graph(smi);before=core.information(core.from_graph(g));positive=next(a for a in g['atoms'] if a.get('charge',0)>0);negative=next(a for a in g['atoms'] if a.get('charge',0)<0);g['bonds'].append(dict(id='ionic',a=positive['id'],b=negative['id'],kind='ionic',order=1))
  v=core.validate_graph(g);assert v['valid'],v;assert v['componentKind']=='ionic';assert v['formula']==before['formula'];assert v['componentCount']==before['componentCount'];assert identity(g)==before['identity']
  n=Chem.MolFromMolBlock(core.run(dict(action='molfile',graph=g))['text']);gg=core.to_graph(n);assert any(b.get('kind')=='ionic' for b in gg['bonds']);assert core.information(n)['formula']==before['formula']
  record('ionische-kontakte',smi,'Kontakt verbraucht keine Valenz; Formel, getrennte Ionen und MOL-Zero-Bond erhalten')
 for smi in ['O.O','CO.O']:
  m=Chem.AddHs(Chem.MolFromSmiles(smi));g=core.to_graph(m);parts=Chem.GetMolFrags(m);h=next(i for i in parts[0] if m.GetAtomWithIdx(i).GetAtomicNum()==1);acceptor=next(i for i in parts[1] if m.GetAtomWithIdx(i).GetAtomicNum()==8)
  before=identity(g);g['bonds'].append(dict(id='hb',a=g['atoms'][h]['id'],b=g['atoms'][acceptor]['id'],kind='hydrogen',order=1));v=core.validate_graph(g);assert v['valid'],v;assert identity(g)==before;assert v['componentCount']==2
  n=Chem.MolFromMolBlock(core.run(dict(action='molfile',graph=g))['text'],removeHs=False);gg=core.to_graph(n);assert any(b.get('kind')=='hydrogen' for b in gg['bonds']);assert identity(gg)==before
  record('wasserstoffbruecken',smi,'Expliziter H-Kontakt ohne zusätzliche kovalente Valenz; MOL-Rundlauf')
 for action in ['conformer','variants','specialProjection','oxidationNumbers']:
  try:core.run(dict(action=action,graph=templates[0]['graph'],kind='stereo'));raise AssertionError('Nicht abgesichertes Verfahren akzeptiert')
  except ValueError:pass
  record('fachliche-grenzen',action,'Keine erfundene Übergangsmetall-/Kontaktberechnung')
 for smi in ['CCO','CCCO','c1ccccc1','CC(=O)Oc1ccccc1C(=O)O','[Na+].[Cl-]','[Cu+2].[O-]S(=O)(=O)[O-]']:
  g=graph(smi);r=core.run(dict(action='identify',graph=g,online=False));assert r['verified'];assert r['identity']==identity(g);assert isinstance(r.get('systematicNames'),list)
  record('namen',smi,r['name'])
 for smi,expected in [('CCO',[-3,-1,-2]),('O',[-2]),('[Na+].[Cl-]',[1,-1]),('O=S(=O)(O)O',[-2,6,-2,-2,-2])]:
  r=core.run(dict(action='oxidationNumbers',graph=graph(smi)));assert [a['value'] for a in r['atoms']]==expected,(smi,r);assert r['sum']==r['charge']
  record('oxidationszahlen',smi,'IUPAC-Elektronenbilanz und Ladungssumme')
 # Incorrect typed edges must fail before sanitization instead of silently becoming single bonds.
 for kind,order in [('arbitrary',1),('coordinate',2),('ionic',3),('hydrogen',2)]:
  g=copy.deepcopy(templates[2]['graph']);g['bonds'][0].update(kind=kind,order=order);assert not core.validate_graph(g)['valid']
  record('fehleingaben',kind+' / '+str(order),'Unbekannte oder widersprüchliche Bindungsart abgewiesen')
if __name__=='__main__':
 start=time.time();success=False
 try:
  with tempfile.TemporaryDirectory(prefix='audit49-',dir=OUT) as work:
   os.environ['MOLECULE_STUDIO_WORK']=work;os.environ['TEMP']=work;os.environ['TMP']=work;run()
  success=True
 finally:
  (OUT/'report.json').write_text(json.dumps(dict(success=success,seconds=time.time()-start,checks=checks),ensure_ascii=False,indent=2),encoding='utf-8')
