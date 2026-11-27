"""Recreate the optional local reaction expansion assets inside this project.

Run with runtime/quantum/python.exe (provides pip), after reading the license
notices. Never installs into a system-wide Python environment.
"""
import hashlib
import json
import pathlib
import subprocess
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
PACKAGES = ['onnxruntime==1.23.2', 'rdchiral==1.1.0', 'coloredlogs==15.0.1', 'humanfriendly==10.0',
            'flatbuffers==25.9.23', 'packaging==25.0', 'protobuf==6.33.5']
TARGET = ROOT/'runtime/reaction-deps'
if not (TARGET/'onnxruntime').is_dir() or not (TARGET/'rdchiral').is_dir():
    subprocess.run([str(ROOT/'runtime/quantum/python.exe'), '-m', 'pip', 'install', '--no-deps', '--target', str(TARGET), *PACKAGES], check=True)
assets = json.loads((ROOT/'licenses/reaction-models.json').read_text(encoding='utf-8'))
folder = ROOT/'runtime/reaction-models'
folder.mkdir(exist_ok=True)
for asset in assets:
    target = folder/asset['file']
    if not target.exists() or hashlib.sha256(target.read_bytes()).hexdigest() != asset['sha256']:
        record = asset['doi'].split('.')[-1]
        url = 'https://zenodo.org/records/'+record+'/files/'+asset['file']+'?download=1'
        part = target.with_suffix(target.suffix+'.part')
        with urllib.request.urlopen(url, timeout=90) as response, part.open('wb') as stream:
            while block := response.read(1024*1024):
                stream.write(block)
        if hashlib.sha256(part.read_bytes()).hexdigest() != asset['sha256']:
            raise ValueError('Unexpected checksum: '+asset['file'])
        part.replace(target)
    print('Verified:', asset['file'])
(folder/'manifest.json').write_text(json.dumps(dict(version=1, models=assets), indent=2), encoding='utf-8')
