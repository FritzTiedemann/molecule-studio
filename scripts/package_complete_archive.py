"""Create and verify a complete application handover without personal test profiles."""
from pathlib import Path
import ast
import hashlib
import html
import json
import os
import re
import time
import zipfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
DEST = ROOT.parent / f'MoleculeStudio-{VERSION}-Komplettpaket-2026-11-18.zip'
DOCS = ROOT / 'Dokumentation'
EXCLUDED = {'.git', '__pycache__', '.pytest_cache', '.vite', '.cache'}
entries = []
links = []

def collect(folder, archive_prefix):
    for base, dirs, files in os.walk(folder, followlinks=False):
        base = Path(base)
        for name in list(dirs):
            item = base / name
            if name in EXCLUDED:
                dirs.remove(name)
            elif item.is_symlink() or item.is_junction():
                dirs.remove(name)
                target = item.resolve()
                if not target.is_relative_to(ROOT):
                    raise ValueError(f'External dependency link: {item}')
                links.append({'path': item.relative_to(ROOT).as_posix(), 'target': target.relative_to(ROOT).as_posix(), 'directory': True})
        for name in sorted(files):
            item = base / name
            if name.endswith(('.pyc', '.pyo')) or name in {'.DS_Store'}:
                continue
            if item.is_symlink():
                target = item.resolve()
                if not target.is_relative_to(ROOT):
                    raise ValueError(f'External file link: {item}')
            entries.append((item, archive_prefix + '/' + item.relative_to(folder).as_posix()))

def write_docs():
    reference = ['# Modulreferenz 5.3.5', '', 'Automatisch aus dem gesicherten Quellstand erzeugt. Funktionsnamen dienen der Navigation im Code.', '']
    for folder in ['src', 'desktop', 'chemistry', 'build', 'research/octet']:
        reference += ['## ' + folder, '']
        for item in sorted((ROOT / folder).glob('*')):
            if not item.is_file() or item.suffix not in {'.py', '.ts', '.tsx', '.js', '.cjs', '.json', '.ps1', '.nsh'}:
                continue
            text = item.read_text(encoding='utf-8', errors='replace')
            reference += ['### ' + item.relative_to(ROOT).as_posix(), '']
            if item.suffix == '.py':
                try:
                    module = ast.parse(text)
                    summary = ast.get_docstring(module)
                    if summary:
                        reference += [summary, '']
                    names = [f'`{node.name}` (Zeile {node.lineno})' for node in module.body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))]
                except SyntaxError:
                    names = []
            else:
                names = [f'`{m.group(1)}`' for m in re.finditer(r'(?:export\s+)?(?:async\s+)?function\s+(\w+)|(?!)', text)]
            reference += [', '.join(names) if names else 'Konfiguration, deklarative Oberfläche oder Modulimplementierung; die Datei ist im Projektordner enthalten.', '']
    main = (DOCS / 'PROGRAMMDOKUMENTATION-5.3.5.md').read_text(encoding='utf-8')
    (DOCS / 'MODULREFERENZ-5.3.5.md').write_text('\n'.join(reference), encoding='utf-8')
    body = []
    for line in main.splitlines():
        if line.startswith('#'):
            level = len(line) - len(line.lstrip('#'))
            body.append(f'<h{level}>{html.escape(line[level:].strip())}</h{level}>')
        else:
            body.append('<div class="line">' + (html.escape(line) or '&nbsp;') + '</div>')
    (DOCS / 'PROGRAMMDOKUMENTATION-5.3.5.html').write_text('<!doctype html><html lang="de"><meta charset="utf-8"><title>Molecule Studio 5.3.5 – Dokumentation</title><style>body{max-width:1000px;margin:40px auto;padding:0 24px;font:16px/1.6 Segoe UI,Arial;color:#20303a}h1,h2,h3{line-height:1.25;color:#087582}h2{margin-top:2em}.line{white-space:pre-wrap;overflow-wrap:anywhere}@media print{body{font-size:11pt;margin:0}h2{break-after:avoid}}</style>' + '\n'.join(body) + '</html>', encoding='utf-8')

def main():
    if DEST.exists():
        raise FileExistsError(DEST)
    write_docs()
    for name in ['src', 'desktop', 'chemistry', 'runtime', 'licenses', 'build', 'dist', 'scripts', 'tests', 'research', 'node_modules', 'Anleitung']:
        collect(ROOT / name, 'Projekt/' + name)
    for item in sorted(ROOT.iterdir()):
        if item.is_file() and (item.suffix in {'.md', '.json', '.yaml', '.ts', '.html'} or item.name == '.gitignore'):
            entries.append((item, 'Projekt/' + item.name))
    collect(DOCS, 'Dokumentation')
    collect(ROOT / '.test-data/ui535/release-build/win-unpacked', 'Programm')
    installer = ROOT / 'release' / f'MoleculeStudio-Setup-{VERSION}-x64.exe'
    entries.append((installer, 'Installation/' + installer.name))
    for name in ['package-report.json', 'unit.log', 'build.log']:
        item = ROOT / '.test-data/ui535' / name
        if item.exists():
            entries.append((item, 'Dokumentation/Pruefbelege-5.3.5/' + name))
    inventory = []
    total = sum(f.stat().st_size for f, _ in entries)
    print(json.dumps({'files': len(entries), 'uncompressedGB': round(total / 1e9, 3), 'links': len(links), 'destination': str(DEST)}), flush=True)
    started = time.monotonic()
    with zipfile.ZipFile(DEST, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=1, allowZip64=True) as archive:
        for i, (item, name) in enumerate(entries):
            digest = hashlib.sha256()
            with item.open('rb') as source, archive.open(name, 'w', force_zip64=True) as target:
                while chunk := source.read(4 * 1024 * 1024):
                    digest.update(chunk)
                    target.write(chunk)
            inventory.append({'path': name, 'bytes': item.stat().st_size, 'sha256': digest.hexdigest()})
            if i % 10000 == 0:
                print(f'Packed {i}/{len(entries)} files ({time.monotonic()-started:.0f}s)', flush=True)
        archive.writestr('DATEIEN-SHA256.json', json.dumps(inventory, ensure_ascii=False, indent=2))
        archive.writestr('ENTWICKLUNGSVERKNUEPFUNGEN.json', json.dumps(links, ensure_ascii=False, indent=2))
        restore = '''$ErrorActionPreference='Stop'
$projectRoot=Join-Path $PSScriptRoot 'Projekt'
$prefix=[IO.Path]::GetFullPath($projectRoot).TrimEnd('\\')+'\\'
$links=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'ENTWICKLUNGSVERKNUEPFUNGEN.json') -Raw | ConvertFrom-Json
foreach($link in $links){
  $name=[IO.Path]::GetFullPath((Join-Path $projectRoot $link.path))
  $target=[IO.Path]::GetFullPath((Join-Path $projectRoot $link.target))
  if(!$name.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase) -or !$target.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){throw 'Ungültiger Abhängigkeitspfad'}
  if(!(Test-Path -LiteralPath $target)){throw "Abhängigkeit fehlt: $target"}
  if(!(Test-Path -LiteralPath $name)){
    New-Item -ItemType Directory -Path (Split-Path $name) -Force | Out-Null
    New-Item -ItemType Junction -Path $name -Target $target | Out-Null
  }
}
Write-Output 'Entwicklungsverknüpfungen wiederhergestellt.'
'''
        archive.writestr('Entwicklungsverknuepfungen-wiederherstellen.ps1', '\ufeff' + restore)
        archive.writestr('START-HIER.txt', 'Molecule Studio ' + VERSION + '\n\nInstallieren: Installation/MoleculeStudio-Setup-' + VERSION + '-x64.exe\nDirekt starten: Programm/Molecule Studio.exe\nDokumentation: Dokumentation/PROGRAMMDOKUMENTATION-5.3.5.html\nQuelltext und Laufzeiten: Projekt/\nEntwicklung: zuerst Entwicklungsverknuepfungen-wiederherstellen.ps1 ausführen oder pnpm install --frozen-lockfile im Projektordner verwenden.\nHistorische Berichte tragen frühere Versionsnummern.\nKeine persönlichen Projekte oder Zugangsdaten im Paket.\n')
    print('Checking archive CRC and file inventory...', flush=True)
    with zipfile.ZipFile(DEST) as archive:
        assert len(archive.namelist()) == len(set(archive.namelist()))
        assert archive.testzip() is None
        assert len(archive.infolist()) == len(inventory) + 4
        for entry in inventory:
            assert archive.getinfo(entry['path']).file_size == entry['bytes']
        required = ['Programm/Molecule Studio.exe', 'Programm/resources/app.asar', 'Projekt/src/App.tsx', 'Projekt/runtime/python/python.exe', 'Projekt/package.json', 'Dokumentation/PROGRAMMDOKUMENTATION-5.3.5.html']
        for name in required:
            archive.getinfo(name)
    digest = hashlib.file_digest(DEST.open('rb'), 'sha256').hexdigest()
    DEST.with_suffix('.zip.sha256').write_text(digest + '  ' + DEST.name + '\n', encoding='utf-8')
    print(json.dumps({'archive': str(DEST), 'bytes': DEST.stat().st_size, 'sha256': digest, 'files': len(inventory), 'crc': 'passed', 'elapsedSeconds': round(time.monotonic()-started)}), flush=True)

if __name__ == '__main__':
    main()
