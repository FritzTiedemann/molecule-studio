from pathlib import Path
import json,shutil,math,hashlib
from PIL import Image,ImageDraw
root=Path(__file__).resolve().parents[1]
build=root/'build';build.mkdir(exist_ok=True)
im=Image.new('RGBA',(256,256),(17,108,114,255));d=ImageDraw.Draw(im)
points=[(128+76*math.cos(math.radians(30+i*60)),128+76*math.sin(math.radians(30+i*60))) for i in range(6)]
d.line(points+[points[0]],fill='white',width=13,joint='curve')
for i in [0,2,4]:
 x,y=points[i];d.ellipse((x-13,y-13,x+13,y+13),fill=(142,224,213))
im.save(build/'icon.ico',sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
im.save(build/'icon.png')
licenses=root/'licenses';packages=[]
for name in ['react','react-dom','lucide-react','3dmol','electron']:
 source=root/'node_modules'/name;meta=json.loads((source/'package.json').read_text())
 target=licenses/'javascript'/name;target.mkdir(parents=True,exist_ok=True)
 for file in source.iterdir():
  if file.is_file() and any(x in file.name.lower() for x in ['license','copying','notice']):shutil.copy2(file,target/file.name)
 packages.append(dict(name=name,version=meta['version'],license=meta.get('license'),repository=meta.get('repository')))
electron=root/'node_modules/electron/dist'
for name in ['LICENSE','LICENSES.chromium.html']:
 if (electron/name).exists():shutil.copy2(electron/name,licenses/name)
conda=[]
for p in (root/'runtime/quantum/conda-meta').glob('*.json'):
 data=json.loads(p.read_text());conda.append({k:data.get(k) for k in ['name','version','build','license','url','sha256','md5']})
cache=root/'.downloads/mamba/pkgs'
copied=0
for folder in cache.rglob('info'):
 if not folder.is_dir():continue
 target=licenses/'conda'/folder.parent.name
 for file in folder.rglob('*'):
  if file.is_file() and ('licenses' in file.parts or any(x in file.name.lower() for x in ['license','copying','notice']) or file.name in ['meta.yaml','recipe.yaml']):
   dest=target/file.relative_to(folder);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(file,dest);copied+=1
metadata=dict(javascript=packages,quantum=conda,archives=json.loads((root/'runtime/downloads.json').read_text()),condaLicenseFiles=copied)
(licenses/'components.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf-8')
(licenses/'LIESMICH.txt').write_text('Molecule Studio 4 – Komponenten und Herkunft\n\nDie enthaltenen Fremdkomponenten behalten ihre jeweiligen Lizenzen.\ncomponents.json nennt installierte Versionen, Paket-URLs und Prüfsummen.\nJava: runtime/java/legal; Python: runtime/python/LICENSE.txt.\nRDKit/NumPy/SciPy/Pillow: runtime/python/Lib/site-packages/*dist-info.\nPsi4 und Abhängigkeiten: conda/ und runtime/quantum/Library/share.\nDie Psi4-Anbindung in chemistry/quantum.py und qm_worker.py ist ein eigener Adapter.\nPsi4-Quellcode: https://github.com/psi4/psi4/tree/v1.11\nPaketrezepte und Quellverweise stehen in den mitgelieferten conda/*/recipe-Dateien.\nDie vollständigen Laufzeiten sind austauschbar; keine Systeminstallation wird benötigt.\nFür die Rechte am übernommenen Erstprojekt gelten dessen bestehende Rechte.\nEs wird keine Lizenz an fremden Marken oder kommerziellen Zeichenprogrammen beansprucht.\n',encoding='utf-8')
config=json.loads((root/'package.json').read_text(encoding='utf-8-sig'))
config['devDependencies'].update(config.pop('dependencies',{}))
config['build']['win']['icon']='build/icon.ico'
config['build']['nsis'].update(installerIcon='build/icon.ico',uninstallerIcon='build/icon.ico',shortcutName='Molecule Studio')
config['build']['compression']='normal'
config['build']['asar']=True
(root/'package.json').write_text(json.dumps(config,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(condaPackages=len(conda),licenseFiles=copied)))
