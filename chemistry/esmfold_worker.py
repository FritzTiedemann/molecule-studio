# Local protein structure prediction with ESMFold (Meta, MIT licence) for the polymer editor (since 5.8.0).
# Run by desktop/protein-model.cjs with the model's folder as the only argument; reads {"sequence": …} on stdin and
# writes one JSON line: {"ok": true, "text": <PDB>, "seconds": …} or {"ok": false, "error": …}.
# The packages (PyTorch for the CPU, transformers) and the weights were downloaded by the program into that folder.
import json, os, sys, time

# Started with -I (isolated): the chemistry folder is added by hand for the language helper.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from i18n import tr, set_language


def main():
    root = os.path.abspath(sys.argv[1])
    sys.path.insert(0, os.path.join(root, 'p'))
    request = json.load(sys.stdin)
    set_language(request.get('language'))
    sequence = str(request.get('sequence') or '').upper()
    if not sequence or any(c not in 'ACDEFGHIKLMNPQRSTVWY' for c in sequence):
        raise ValueError(tr('Ungültige Sequenz.', 'Invalid sequence.'))
    os.environ.setdefault('HF_HUB_OFFLINE', '1')
    os.environ.setdefault('TRANSFORMERS_OFFLINE', '1')
    os.environ.setdefault('TRANSFORMERS_NO_ADVISORY_WARNINGS', '1')
    import torch
    from transformers import EsmForProteinFolding, EsmTokenizer
    torch.set_num_threads(max(1, min(16, (os.cpu_count() or 4) - 1)))
    start = time.time()
    model_dir = os.path.join(root, 'm')
    tokenizer = EsmTokenizer.from_pretrained(model_dir)
    model = EsmForProteinFolding.from_pretrained(model_dir, low_cpu_mem_usage=True)
    # The language model in bfloat16 halves its memory on the CPU; the folding trunk stays in float32.
    model.esm = model.esm.to(torch.bfloat16)
    model.trunk.set_chunk_size(64)
    model.eval()
    inputs = tokenizer([sequence], return_tensors='pt', add_special_tokens=False)
    with torch.no_grad():
        output = model(**inputs)
    text = model.output_to_pdb(output)[0]
    print(json.dumps(dict(ok=True, text=text, seconds=round(time.time() - start, 1))))


if __name__ == '__main__':
    try:
        main()
    except MemoryError:
        print(json.dumps(dict(ok=False, error=tr('Der Arbeitsspeicher reicht für diese Sequenz nicht.', 'There is not enough memory for this sequence.'))))
    except Exception as e:
        print(json.dumps(dict(ok=False, error=tr('Die lokale Vorhersage ist fehlgeschlagen: ', 'The local prediction failed: ') + str(e))))
