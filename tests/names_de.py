"""German names in the structure search, offline: common trivial and textbook names (school, first semesters) must give
the right structure without the online search. Run: runtime\\python\\python.exe tests\\names_de.py"""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'chemistry'))
sys.stdout.reconfigure(encoding='utf-8')
import chemistry
from rdkit import Chem

GLUCOSE = ('OCC1OC(O)C(O)C(O)C1O', 'O=CC(O)C(O)C(O)C(O)CO')
NAMES = [
    # trivial names
    ('Essigsäure', 'CC(=O)O'), ('Ameisensäure', 'OC=O'), ('Propionsäure', 'CCC(=O)O'), ('Buttersäure', 'CCCC(=O)O'),
    ('Benzoesäure', 'OC(=O)c1ccccc1'), ('Salicylsäure', 'OC(=O)c1ccccc1O'), ('Milchsäure', 'CC(O)C(=O)O'),
    ('Zitronensäure', 'OC(=O)CC(O)(CC(=O)O)C(=O)O'), ('Citronensäure', 'OC(=O)CC(O)(CC(=O)O)C(=O)O'),
    ('Oxalsäure', 'OC(=O)C(=O)O'), ('Weinsäure', 'OC(C(O)C(=O)O)C(=O)O'), ('Brenztraubensäure', 'CC(=O)C(=O)O'),
    ('Ethanol', 'CCO'), ('Methanol', 'CO'), ('Isopropanol', 'CC(C)O'), ('Glycerin', 'OCC(O)CO'), ('Glykol', 'OCCO'),
    ('Ethylenglykol', 'OCCO'), ('Aceton', 'CC(C)=O'), ('Formaldehyd', 'C=O'), ('Acetaldehyd', 'CC=O'),
    ('Benzaldehyd', 'O=Cc1ccccc1'), ('Benzol', 'c1ccccc1'), ('Toluol', 'Cc1ccccc1'), ('Xylol', 'Cc1ccccc1C'),
    ('Phenol', 'Oc1ccccc1'), ('Anilin', 'Nc1ccccc1'), ('Styrol', 'C=Cc1ccccc1'), ('Naphthalin', 'c1ccc2ccccc2c1'),
    ('Anthracen', 'c1ccc2cc3ccccc3cc2c1'), ('Pyridin', 'c1ccncc1'), ('Pyrrol', 'c1cc[nH]c1'), ('Furan', 'c1ccoc1'),
    ('Harnstoff', 'NC(N)=O'), ('Coffein', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C'), ('Koffein', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C'),
    ('Aspirin', 'CC(=O)Oc1ccccc1C(=O)O'), ('Paracetamol', 'CC(=O)Nc1ccc(O)cc1'), ('Ibuprofen', 'CC(C)Cc1ccc(C(C)C(=O)O)cc1'),
    ('Nikotin', 'CN1CCCC1c1cccnc1'), ('Vanillin', 'COc1cc(C=O)ccc1O'), ('Menthol', 'CC(C)C1CCC(C)CC1O'),
    ('Glycin', 'NCC(=O)O'), ('Alanin', 'CC(N)C(=O)O'), # Glucose: open chain (Fischer) or ring (Haworth) – both are glucose.
    ('Glucose', GLUCOSE), ('Traubenzucker', GLUCOSE),
    ('Chloroform', 'ClC(Cl)Cl'), ('Dichlormethan', 'ClCCl'), ('Tetrachlorkohlenstoff', 'ClC(Cl)(Cl)Cl'),
    ('Diethylether', 'CCOCC'), ('Tetrahydrofuran', 'C1CCOC1'), ('Acetonitril', 'CC#N'), ('Essigsäureethylester', 'CCOC(C)=O'),
    ('Ethylacetat', 'CCOC(C)=O'), ('Ammoniak', 'N'), ('Wasser', 'O'), ('Kohlendioxid', 'O=C=O'), ('Methan', 'C'),
    ('Ethan', 'CC'), ('Propan', 'CCC'), ('Butan', 'CCCC'), ('Hexan', 'CCCCCC'), ('Cyclohexan', 'C1CCCCC1'),
    ('Ethen', 'C=C'), ('Ethylen', 'C=C'), ('Propen', 'CC=C'), ('Ethin', 'C#C'), ('Acetylen', 'C#C'),
    ('Schwefelsäure', 'OS(=O)(=O)O'), ('Salpetersäure', 'O=[N+]([O-])O'), ('Phosphorsäure', 'OP(=O)(O)O'),
    # German systematic names
    ('Propan-2-ol', 'CC(C)O'), ('2-Methylpropan-2-ol', 'CC(C)(C)O'), ('Butan-2-on', 'CCC(C)=O'), ('Propanon', 'CC(C)=O'),
    ('Ethanal', 'CC=O'), ('Propanal', 'CCC=O'), ('Ethansäure', 'CC(=O)O'), ('Propansäure', 'CCC(=O)O'),
    ('Butansäure', 'CCCC(=O)O'), ('Methansäure', 'OC=O'), ('2-Hydroxypropansäure', 'CC(O)C(=O)O'),
    ('Methylbenzol', 'Cc1ccccc1'), ('Chlorbenzol', 'Clc1ccccc1'), ('Brombenzol', 'Brc1ccccc1'), ('Nitrobenzol', 'O=[N+]([O-])c1ccccc1'),
    ('Chlorethan', 'CCCl'), ('Bromethan', 'CCBr'), ('1,2-Dichlorethan', 'ClCCCl'), ('2-Brompropan', 'CC(C)Br'),
    ('2-Chlor-2-methylpropan', 'CC(C)(C)Cl'), ('But-2-en', 'CC=CC'), ('Buta-1,3-dien', 'C=CC=C'), ('Prop-1-in', 'CC#C'),
    ('Ethylamin', 'CCN'), ('Diethylamin', 'CCNCC'), ('Triethylamin', 'CCN(CC)CC'), ('Ethandiol', 'OCCO'),
    ('Propan-1,2,3-triol', 'OCC(O)CO'), ('Cyclohexanol', 'OC1CCCCC1'), ('Cyclohexanon', 'O=C1CCCCC1'),
    ('Ethansäureethylester', 'CCOC(C)=O'), ('Ethylethanoat', 'CCOC(C)=O'), ('Methylmethanoat', 'COC=O'),
    ('2-Methylbutan', 'CCC(C)C'), ('2,2-Dimethylpropan', 'CC(C)(C)C'), ('3-Methylbut-1-en', 'C=CC(C)C'),
    ('Pentan-3-on', 'CCC(=O)CC'), ('Hexan-1-ol', 'CCCCCCO'), ('Benzylalkohol', 'OCc1ccccc1'), ('Phenylethen', 'C=Cc1ccccc1'),
]


def key(smiles):
    m = Chem.MolFromSmiles(smiles)
    return Chem.MolToSmiles(Chem.RemoveStereochemistry(m) or m) if m else None


def flat(smiles):
    m = Chem.MolFromSmiles(smiles)
    Chem.RemoveStereochemistry(m)
    return Chem.MolToSmiles(m)


failed = []
for name, smiles in NAMES:
    try:
        hits = chemistry.resolve_name(name, False)
        got = [flat(Chem.MolToSmiles(chemistry.from_graph(h['graph']))) for h in hits]
        ok = any(flat(s) in got for s in (smiles if isinstance(smiles, tuple) else (smiles,)))
        if not ok:
            failed.append(f'{name}: falsche Struktur {got[:2]}')
    except Exception as e:
        failed.append(f'{name}: {str(e)[:90]}')
print(f'{len(NAMES) - len(failed)} von {len(NAMES)} deutschen Namen gefunden')
for f in failed:
    print('  fehlt', f)
sys.exit(1 if failed else 0)
