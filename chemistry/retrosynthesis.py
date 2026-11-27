"""Local ONNX expansion using the published AiZynth/USPTO policy and RDChiral.

This adapter produces precursor hypotheses, not elementary mechanisms. The
model, templates and software retain their separate upstream license notices.
"""
import collections
from i18n import tr
import csv
import gzip
import hashlib
import itertools
import json
import os
import pathlib
import sys
import time
from rdkit import Chem, DataStructs
from rdkit.Chem import AllChem
from runtime_support import RUNTIME, ML_RUNTIME


def identity(mol):
    m = Chem.Mol(mol)
    for a in m.GetAtoms():
        a.SetAtomMapNum(0)
    return Chem.MolToSmiles(Chem.RemoveHs(m), isomericSmiles=True)


def available():
    return (ML_RUNTIME/'reaction-models/uspto_model.onnx').is_file() and (ML_RUNTIME/'reaction-models/uspto_unique_templates.csv.gz').is_file()


def forward_check(template, reactants, target):
    """Apply the reversed graph template; this is not a second neural model."""
    lhs, rhs = template.split('>>')
    try:
        reaction = AllChem.ReactionFromSmarts(rhs+'>>'+lhs)
        if reaction.GetNumReactantTemplates() != len(reactants) or len(reactants) > 4:
            return False
        molecules = [Chem.MolFromSmiles(s) for s in reactants]
        for ordering in itertools.permutations(molecules):
            if not all(m.HasSubstructMatch(reaction.GetReactantTemplate(i)) for i, m in enumerate(ordering)):
                continue
            for products in reaction.RunReactants(ordering, maxProducts=24):
                for product in products:
                    try:
                        Chem.SanitizeMol(product)
                        if identity(product) == target:
                            return True
                    except Exception:
                        pass
    except Exception:
        pass
    return False


def suggest(smiles, limit=20, seconds=12):
    if not available():
        return dict(candidates=[], available=False, note=tr('Das optionale lokale Vorläufermodell fehlt.','The optional local precursor model is missing.'))
    started = time.monotonic()
    sys.path.insert(0, str(ML_RUNTIME/'reaction-deps'))
    import numpy as np
    dll_handle=os.add_dll_directory(str(RUNTIME/'quantum/Library/bin')) if os.name=='nt' and (RUNTIME/'quantum/Library/bin').is_dir() else None
    import onnxruntime as ort
    from rdchiral.main import rdchiralRunText
    product = Chem.MolFromSmiles(smiles)
    if product is None or product.GetNumHeavyAtoms() > 100:
        return dict(candidates=[], available=True, note=tr('Vorläufersuche: Zielstruktur ungültig oder größer als 100 schwere Atome.','Precursor search: target structure invalid or larger than 100 heavy atoms.'))
    target = identity(product)
    settings = ort.SessionOptions()
    settings.intra_op_num_threads = 2
    settings.inter_op_num_threads = 1
    model = ort.InferenceSession(str(ML_RUNTIME/'reaction-models/uspto_model.onnx'), sess_options=settings, providers=['CPUExecutionProvider'])
    with gzip.open(ML_RUNTIME/'reaction-models/uspto_unique_templates.csv.gz', 'rt', encoding='utf-8') as stream:
        templates = list(csv.DictReader(stream, delimiter='\t'))
    size = int(model.get_inputs()[0].shape[1])
    fingerprint = AllChem.GetMorganFingerprintAsBitVect(product, 2, nBits=size, useChirality=False)
    vector = np.zeros(size, dtype=np.float32)
    DataStructs.ConvertToNumpyArray(fingerprint, vector)
    scores = model.run(None, {model.get_inputs()[0].name: vector[None]})[0][0]
    if len(scores) != len(templates):
        raise ValueError(tr('Modell und Vorlagenbibliothek haben unterschiedliche Versionen.','Model and template library have different versions.'))
    candidates = []
    seen = set()
    evaluated = 0
    for index in np.argsort(scores)[::-1][:100]:
        if time.monotonic()-started > seconds:
            break
        row = templates[int(index)]
        if int(row['template_code']) != index:
            raise ValueError(tr('Die Vorlagenreihenfolge stimmt nicht mit dem Modell überein.','The order of the templates does not match the model.'))
        template = row['retro_template']
        evaluated += 1
        try:
            outcomes = rdchiralRunText(template, target)
        except Exception:
            continue
        for outcome in outcomes[:12]:
            try:
                parts = [identity(m) for m in Chem.GetMolFrags(Chem.MolFromSmiles(outcome), asMols=True)]
                key = tuple(sorted(parts))
                if not parts or key in seen or target in parts:
                    continue
                seen.add(key)
                # Exclude carbon disappearance; a product-only dataset may
                # still omit leaving groups, catalysts and coproducts.
                if sum(Chem.MolFromSmiles(s).GetNumHeavyAtoms() for s in parts) < product.GetNumHeavyAtoms():
                    continue
                checked = forward_check(template, parts, target)
                candidates.append(dict(reactants=parts, score=float(scores[index]), templateRank=evaluated,
                                       templateHash=row['template_hash'], forwardTemplateVerified=checked,
                                       source='AiZynth/USPTO · ONNX + RDChiral', classification=row.get('classification', '')))
            except Exception:
                continue
        if len(candidates) >= limit*2:
            break
    candidates.sort(key=lambda r: (not r['forwardTemplateVerified'], r['templateRank']))
    return dict(candidates=candidates[:limit], available=True, evaluated=evaluated,
                seconds=round(time.monotonic()-started, 2), device='CPU',
                note=tr('Vorläuferhypothesen aus Patentvorlagen. Die Vorlagen-Rückprüfung ist kein unabhängiges Vorwärtsmodell und kein Nachweis eines Elementarmechanismus.','Precursor hypotheses from patent templates. The template back-check is not an independent forward model and not a proof of an elementary mechanism.'))
