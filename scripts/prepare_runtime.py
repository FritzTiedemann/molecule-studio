"""Build isolated Windows runtimes; never modifies the user's Python/Java installation."""
from pathlib import Path
import hashlib, json, shutil, subprocess, sys, tarfile, urllib.request, zipfile

ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'.downloads'
CACHE.mkdir(exist_ok=True)

def download(url,name):
    target=CACHE/name
    if not target.exists():
        print('Download:',name,flush=True)
        request=urllib.request.Request(url,headers={'User-Agent':'MoleculeStudio/4.0 build'})
        with urllib.request.urlopen(request,timeout=120) as response,target.with_suffix(target.suffix+'.part').open('wb') as out:
            shutil.copyfileobj(response,out)
        target.with_suffix(target.suffix+'.part').replace(target)
    return target

def unpack_zip(archive,destination,strip=False):
    destination.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(archive) as z:
        for entry in z.infolist():
            parts=Path(entry.filename).parts
            if strip: parts=parts[1:]
            if not parts:continue
            target=destination.joinpath(*parts).resolve()
            if not target.is_relative_to(destination.resolve()):raise ValueError('Unsafe ZIP entry')
            if entry.is_dir():target.mkdir(parents=True,exist_ok=True)
            else:
                target.parent.mkdir(parents=True,exist_ok=True)
                with z.open(entry) as src,target.open('wb') as out:shutil.copyfileobj(src,out)

def reference():
    archive=ROOT.parent/'MoleculeStudio-Windows-Neustart-3.7.0-2026-10-26.zip'
    prefix='MoleculeStudio-Windows-Neustart-3.7.0/Referenzprojekt/Resources/'
    core={'geometry.js','presentation.js','engine.js','scene-joints.js','flow-geometry.js','projection-renderer.js','electron-view.js','colors.js'}
    with zipfile.ZipFile(archive) as z:
        for entry in z.infolist():
            if entry.is_dir() or not entry.filename.startswith(prefix):continue
            rel=entry.filename[len(prefix):]
            target=None
            if '/' not in rel and (rel.endswith('.py') or rel.endswith('.jar')):target=ROOT/'chemistry'/rel
            elif rel.startswith('naming/') and '__pycache__' not in rel:target=ROOT/'chemistry'/rel
            elif rel.startswith('Licenses/'):target=ROOT/'licenses/reference'/rel[9:]
            elif rel.startswith('web/') and rel[4:] in core:target=ROOT/'src/vendor'/rel[4:]
            if target and not target.exists():
                target.parent.mkdir(parents=True,exist_ok=True)
                target.write_bytes(z.read(entry))
    print('Referenzmodule gezielt kopiert.',flush=True)

def python_runtime():
    runtime=ROOT/'runtime/python'
    if not (runtime/'python.exe').exists():unpack_zip(download('https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip','python-3.12.10-embed-amd64.zip'),runtime)
    (runtime/'python312._pth').write_text('python312.zip\n.\nLib/site-packages\n../../chemistry\nimport site\n',encoding='utf-8')
    packages=runtime/'Lib/site-packages'
    packages.mkdir(parents=True,exist_ok=True)
    if not (packages/'rdkit').exists():
        subprocess.run([sys.executable,'-m','pip','install','--disable-pip-version-check','--only-binary=:all:','--target',str(packages),'rdkit>=2025.9','numpy','scipy','Pillow'],check=True)
    result=subprocess.run([str(runtime/'python.exe'),'-c','import rdkit,numpy,scipy;print(rdkit.__version__,numpy.__version__,scipy.__version__)'],capture_output=True,text=True,check=True)
    print('Chemiepakete:',result.stdout.strip(),flush=True)

def java_runtime():
    runtime=ROOT/'runtime/java'
    if not (runtime/'bin/java.exe').exists():
        unpack_zip(download('https://cdn.azul.com/zulu/bin/zulu21.54.107-ca-jre21.0.13-win_x64.zip','zulu21-jre-windows.zip'),runtime,strip=True)
    subprocess.run([str(runtime/'bin/java.exe'),'-version'],check=True)

def qm_runtime():
    runtime=ROOT/'runtime/quantum'
    if (runtime/'python.exe').exists():return
    archive=download('https://micro.mamba.pm/api/micromamba/win-64/latest','micromamba-win.tar.bz2')
    with tarfile.open(archive) as t:
        item=next(m for m in t.getmembers() if m.name.endswith('micromamba.exe'))
        (CACHE/'micromamba.exe').write_bytes(t.extractfile(item).read())
    subprocess.run([str(CACHE/'micromamba.exe'),'--root-prefix',str(CACHE/'mamba'), 'create','--yes','--prefix',str(runtime),'--channel','conda-forge','--strict-channel-priority','psi4','python=3.12','numpy','scipy'],check=True)

if __name__=='__main__':
    if '--qm' in sys.argv:qm_runtime()
    else:
        reference();python_runtime();java_runtime()
    hashes={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in CACHE.iterdir() if p.is_file() and not p.name.endswith('.part')}
    (ROOT/'runtime/downloads.json').write_text(json.dumps(hashes,indent=2),encoding='utf-8')
