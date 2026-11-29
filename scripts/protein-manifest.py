# Writes desktop/protein-manifest.json: what the local protein structure model (ESMFold) downloads, each file pinned
# to its exact address, size and SHA-256 (read from PyPI, the PyTorch index and Hugging Face; nothing is downloaded
# here except the four small text files of the model, which go into the manifest itself).
#   runtime\python\python.exe -I scripts\protein-manifest.py
import json, re, sys, urllib.request

UA = {'User-Agent': 'MoleculeStudio-build'}
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()

# Python packages for transformers' ESMFold on the CPU (numpy comes with the program's own Python).
PACKAGES = [
    ('transformers', '4.46.3', 'py3-none-any'),
    ('huggingface-hub', '0.26.5', 'py3-none-any'),
    ('safetensors', '0.4.5', 'cp312-none-win_amd64'),
    ('tokenizers', '0.20.3', 'cp312-none-win_amd64'),
    ('accelerate', '1.1.1', 'py3-none-any'),
    ('psutil', '6.1.0', 'cp37-abi3-win_amd64'),
    ('regex', '2024.11.6', 'cp312-cp312-win_amd64'),
    ('PyYAML', '6.0.2', 'cp312-cp312-win_amd64'),
    ('tqdm', '4.67.1', 'py3-none-any'),
    ('colorama', '0.4.6', 'py2.py3-none-any'),
    ('requests', '2.32.3', 'py3-none-any'),
    ('urllib3', '2.2.3', 'py3-none-any'),
    ('idna', '3.10', 'py3-none-any'),
    ('certifi', '2024.8.30', 'py3-none-any'),
    ('charset-normalizer', '3.4.0', 'py3-none-any'),
    ('packaging', '24.2', 'py3-none-any'),
    ('filelock', '3.16.1', 'py3-none-any'),
    ('fsspec', '2024.10.0', 'py3-none-any'),
    ('typing-extensions', '4.12.2', 'py3-none-any'),
    ('sympy', '1.13.1', 'py3-none-any'),
    ('mpmath', '1.3.0', 'py3-none-any'),
    ('networkx', '3.4.2', 'py3-none-any'),
    ('Jinja2', '3.1.4', 'py3-none-any'),
    ('MarkupSafe', '3.0.2', 'cp312-cp312-win_amd64'),
]
files = []
for name, version, tag in PACKAGES:
    data = json.loads(get(f'https://pypi.org/pypi/{name}/{version}/json'))
    wheel = [u for u in data['urls'] if u['packagetype'] == 'bdist_wheel' and u['filename'].endswith(tag + '.whl')]
    if not wheel:
        sys.exit(f'no wheel {name} {version} {tag}: ' + ', '.join(u['filename'] for u in data['urls']))
    w = wheel[0]
    files.append(dict(kind='wheel', file=w['filename'], url=w['url'], bytes=w['size'], sha256=w['digests']['sha256']))
    print(w['filename'], w['size'])

# PyTorch for the CPU (the build the program's reaction models use too).
index = get('https://download.pytorch.org/whl/cpu/torch/').decode()
name = 'torch-2.6.0%2Bcpu-cp312-cp312-win_amd64.whl'
m = re.search(r'href="([^"]*' + re.escape(name) + r')#sha256=([0-9a-f]{64})"', index)
if not m:
    sys.exit('torch wheel not in the index')
url = m.group(1) if m.group(1).startswith('http') else 'https://download.pytorch.org' + m.group(1)
head = urllib.request.urlopen(urllib.request.Request(url, method='HEAD', headers=UA), timeout=60)
files.append(dict(kind='wheel', file=name.replace('%2B', '+'), url=url, bytes=int(head.headers['Content-Length']), sha256=m.group(2)))
print('torch', files[-1]['bytes'])

# The model: facebook/esmfold_v1 at a fixed revision; the weights by their LFS checksum, the small files inline.
info = json.loads(get('https://huggingface.co/api/models/facebook/esmfold_v1'))
revision = info['sha']
tree = json.loads(get(f'https://huggingface.co/api/models/facebook/esmfold_v1/tree/{revision}'))
weights = next(x for x in tree if x['path'] == 'pytorch_model.bin')
files.append(dict(kind='model', file='pytorch_model.bin', bytes=weights['size'], sha256=weights['lfs']['oid'],
                  url=f'https://huggingface.co/facebook/esmfold_v1/resolve/{revision}/pytorch_model.bin'))
inline = {}
for small in ['config.json', 'vocab.txt', 'tokenizer_config.json', 'special_tokens_map.json']:
    inline[small] = get(f'https://huggingface.co/facebook/esmfold_v1/resolve/{revision}/{small}').decode('utf-8')
manifest = dict(
    version=1,
    name='ESMFold v1 (facebook/esmfold_v1)',
    revision=revision,
    license='MIT (ESMFold, Meta Platforms); packages under their own licences (Apache-2.0, BSD, MIT, PSF)',
    licenses=['https://github.com/facebookresearch/esm/blob/main/LICENSE',
              f'https://huggingface.co/facebook/esmfold_v1/blob/{revision}/README.md'],
    files=files,
    inline=inline,
)
open('desktop/protein-manifest.json', 'w', encoding='utf-8', newline='\n').write(json.dumps(manifest, indent=1, ensure_ascii=False) + '\n')
print('total bytes', sum(f['bytes'] for f in files))
