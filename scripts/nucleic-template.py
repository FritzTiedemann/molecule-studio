# Builds the backbone templates for the polymer editor's atom models of DNA (B form) and RNA (A form):
# src/polymer/nucleic-template.ts. Run once by a developer (the result is checked in):
#   runtime\python\python.exe -I scripts\nucleic-template.py
#
# Method. The bases sit in their standard reference frames (Olson et al., J. Mol. Biol. 313 (2001) 229; the base
# coordinates of 3DNA), each base pair one helical step further: B-DNA twist 36 deg and rise 3.38 A; A-RNA twist
# 32.7 deg, rise 2.81 A, x-displacement -4.5 A and inclination 16 deg (fibre-model values). The sugar-phosphate backbone
# of one nucleotide comes from RDKit (standard bond lengths and angles, the sugar pucker of the form: C2'-endo for
# B-DNA, C3'-endo for A-RNA); its torsions (alpha, beta, gamma, epsilon, zeta, chi) are then fitted so that the chain
# closes: the next nucleotide, one helical step on, must sit exactly where this one's 3'-phosphate points. The second
# strand follows from the pair's two-fold symmetry. Checks at the end: O3'-P bond lengths, the closest contacts between
# atoms that are not bonded, and the phosphorus radius.
import math, sys, json
import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, rdMolTransforms as T
from scipy.optimize import minimize

BASES = {
    'A': [("C1'", -2.479, 5.346, 0.0), ('N9', -1.291, 4.498, 0.0), ('C8', 0.024, 4.897, 0.0), ('N7', 0.877, 3.902, 0.0),
          ('C5', 0.071, 2.771, 0.0), ('C6', 0.369, 1.398, 0.0), ('N6', 1.611, 0.909, 0.0), ('N1', -0.668, 0.532, 0.0),
          ('C2', -1.912, 1.023, 0.0), ('N3', -2.320, 2.290, 0.0), ('C4', -1.267, 3.124, 0.0)],
    'G': [("C1'", -2.477, 5.399, 0.0), ('N9', -1.289, 4.551, 0.0), ('C8', 0.023, 4.962, 0.0), ('N7', 0.870, 3.969, 0.0),
          ('C5', 0.071, 2.833, 0.0), ('C6', 0.424, 1.460, 0.0), ('O6', 1.554, 0.955, 0.0), ('N1', -0.700, 0.641, 0.0),
          ('C2', -1.999, 1.087, 0.0), ('N2', -2.949, 0.139, -0.001), ('N3', -2.342, 2.364, 0.001), ('C4', -1.265, 3.177, 0.0)],
    'C': [("C1'", -2.477, 5.402, 0.0), ('N1', -1.285, 4.542, 0.0), ('C2', -1.472, 3.158, 0.0), ('O2', -2.628, 2.709, 0.001),
          ('N3', -0.391, 2.344, 0.0), ('C4', 0.837, 2.868, 0.0), ('N4', 1.875, 2.027, 0.001), ('C5', 1.056, 4.275, 0.0),
          ('C6', -0.023, 5.068, 0.0)],
    'T': [("C1'", -2.481, 5.354, 0.0), ('N1', -1.284, 4.500, 0.0), ('C2', -1.462, 3.135, 0.0), ('O2', -2.562, 2.608, 0.0),
          ('N3', -0.298, 2.407, 0.0), ('C4', 0.994, 2.897, 0.0), ('O4', 1.944, 2.119, 0.0), ('C5', 1.106, 4.338, 0.0),
          ('C7', 2.466, 4.961, 0.001), ('C6', -0.024, 5.057, 0.0)],
    'U': [("C1'", -2.481, 5.354, 0.0), ('N1', -1.284, 4.500, 0.0), ('C2', -1.462, 3.131, 0.0), ('O2', -2.563, 2.608, 0.0),
          ('N3', -0.302, 2.397, 0.0), ('C4', 0.989, 2.884, 0.0), ('O4', 1.935, 2.094, -0.001), ('C5', 1.089, 4.311, 0.0),
          ('C6', -0.024, 5.053, 0.0)],
}
BONDS = {
    'A': ["C1'-N9", 'N9-C8', 'C8-N7', 'N7-C5', 'C5-C6', 'C6-N6', 'C6-N1', 'N1-C2', 'C2-N3', 'N3-C4', 'C4-C5', 'C4-N9'],
    'G': ["C1'-N9", 'N9-C8', 'C8-N7', 'N7-C5', 'C5-C6', 'C6-O6', 'C6-N1', 'N1-C2', 'C2-N2', 'C2-N3', 'N3-C4', 'C4-C5', 'C4-N9'],
    'C': ["C1'-N1", 'N1-C2', 'C2-O2', 'C2-N3', 'N3-C4', 'C4-N4', 'C4-C5', 'C5-C6', 'C6-N1'],
    'T': ["C1'-N1", 'N1-C2', 'C2-O2', 'C2-N3', 'N3-C4', 'C4-O4', 'C4-C5', 'C5-C7', 'C5-C6', 'C6-N1'],
    'U': ["C1'-N1", 'N1-C2', 'C2-O2', 'C2-N3', 'N3-C4', 'C4-O4', 'C4-C5', 'C5-C6', 'C6-N1'],
}
# Check the base coordinates: every bond 1.2-1.55 A, Watson-Crick contacts 2.8-3.1 A.
for b, atoms in BASES.items():
    xyz = {n: np.array(p) for n, *p in atoms}
    for bond in BONDS[b]:
        a, c = bond.split('-')
        d = np.linalg.norm(xyz[a] - xyz[c])
        assert 1.2 < d < 1.56, (b, bond, d)
def partner(xyz):  # the base on strand II: two-fold rotation about the pair's x axis
    return {n: p * np.array([1, -1, -1]) for n, p in xyz.items()}
def base(b):
    return {n: np.array(p) for n, *p in BASES[b]}
for a, c, contacts in [('A', 'T', [('N1', 'N3'), ('N6', 'O4')]), ('G', 'C', [('N1', 'N3'), ('O6', 'N4'), ('N2', 'O2')])]:
    x, y = base(a), partner(base(c))
    for i, j in contacts:
        d = np.linalg.norm(x[i] - y[j])
        assert 2.75 < d < 3.15, (a, c, i, j, d)

FORMS = {
    'B': dict(twist=36.0, rise=3.38, dx=0.0, incl=0.0, pucker=(140, 185),
              torsions=dict(chi=-105, alpha=-47, beta=-146, gamma=36, epsilon=-170, zeta=-95, alpha_n=-47),
              smiles='Nc1ncnc2c1ncn2[C@H]1C[C@H](OP(=O)(O)OC)[C@@H](COP(=O)(O)OC)O1', rna=False),
    'A': dict(twist=32.7, rise=2.81, dx=-4.5, incl=16.0, pucker=(0, 36),
              torsions=dict(chi=-158, alpha=-68, beta=178, gamma=54, epsilon=-153, zeta=-71, alpha_n=-68),
              smiles='Nc1ncnc2c1ncn2[C@@H]1O[C@H](COP(=O)(O)OC)[C@@H](OP(=O)(O)OC)[C@H]1O', rna=True),
}

def rot_z(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def rot_x(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def frame(form, k):
    """Rotation and origin of base pair k (strand I's frame)."""
    f = FORMS[form]
    R = rot_z(math.radians(f['twist'] * k))
    return R @ rot_x(math.radians(f['incl'])), R @ np.array([f['dx'], 0.0, 0.0]) + np.array([0, 0, f['rise'] * k])

def kabsch(P, Q):
    """R, t with R @ p + t ~ q."""
    pc, qc = P.mean(0), Q.mean(0)
    H = (P - pc).T @ (Q - qc)
    U, S, Vt = np.linalg.svd(H)
    d = np.sign(np.linalg.det(Vt.T @ U.T))
    D = np.diag([1, 1, d])
    R = Vt.T @ D @ U.T
    return R, qc - R @ pc

def name_atoms(m, rna):
    """Names of the unit's atoms by matching a pattern; returns {name: index}."""
    patt = Chem.MolFromSmarts(
        '[CH3:1][O:2][P:3](=[O:4])([O:5])[O:6][CH2:7][C:8]1[O:9][C:10]([n:11]2[c:17][n:16][c:15]3[c:19]([N:20])[n:18][c:14][n:13][c:12]23)[C:21][C:22]1[O:23][P:24](=O)(O)[O:25][CH3:26]'
        if not rna else
        '[CH3:1][O:2][P:3](=[O:4])([O:5])[O:6][CH2:7][C:8]1[O:9][C:10]([n:11]2[c:17][n:16][c:15]3[c:19]([N:20])[n:18][c:14][n:13][c:12]23)[C:21]([O:27])[C:22]1[O:23][P:24](=O)(O)[O:25][CH3:26]')
    hit = m.GetSubstructMatch(patt)
    assert hit, 'pattern'
    names = {1: 'Cp', 2: "O3p", 3: 'P', 4: 'OP1', 5: 'OP2', 6: "O5'", 7: "C5'", 8: "C4'", 9: "O4'", 10: "C1'", 11: 'N9',
             12: 'C4', 13: 'N3', 14: 'C2', 15: 'C5', 16: 'N7', 17: 'C8', 18: 'N1', 19: 'C6', 20: 'N6', 21: "C2'",
             22: "C3'", 23: "O3'", 24: 'Pn', 25: 'O5n', 26: 'C5n', 27: "O2'"}
    out = {}
    for a, idx in zip(patt.GetAtoms(), hit):
        n = a.GetAtomMapNum()
        if n: out[names[n]] = idx
    return out

def pseudorotation(conf, at):
    ring = ["C1'", "C2'", "C3'", "C4'", "O4'"]
    def tor(a, b, c, d): return T.GetDihedralDeg(conf, at[a], at[b], at[c], at[d])
    v = [tor("C4'", "O4'", "C1'", "C2'"), tor("O4'", "C1'", "C2'", "C3'"), tor("C1'", "C2'", "C3'", "C4'"),
         tor("C2'", "C3'", "C4'", "O4'"), tor("C3'", "C4'", "O4'", "C1'")]
    s36, s72 = math.sin(math.radians(36)), math.sin(math.radians(72))
    P = math.degrees(math.atan2((v[4] + v[1]) - (v[3] + v[0]), 2 * v[2] * (s36 + s72)))
    return P % 360

TORSIONS = [('chi', ['C4', 'N9', "C1'", "O4'"]), ('alpha', ['O3p', 'P', "O5'", "C5'"]), ('beta', ['P', "O5'", "C5'", "C4'"]),
            ('gamma', ["O5'", "C5'", "C4'", "C3'"]), ('epsilon', ["C4'", "C3'", "O3'", 'Pn']), ('zeta', ["C3'", "O3'", 'Pn', 'O5n']),
            ('alpha_n', ["O3'", 'Pn', 'O5n', 'C5n'])]
BASE_NAMES = ["C1'", 'N9', 'C8', 'N7', 'C5', 'C6', 'N6', 'N1', 'C2', 'N3', 'C4']

def fit(form):
    f = FORMS[form]
    m = Chem.AddHs(Chem.MolFromSmiles(f['smiles']))
    at = name_atoms(m, f['rna'])
    p = AllChem.ETKDGv3(); p.randomSeed = 7
    ids = list(AllChem.EmbedMultipleConfs(m, 400, p))
    AllChem.MMFFOptimizeMoleculeConfs(m, maxIters=2000)
    lo, hi = f['pucker']
    good = [c for c in ids if lo <= pseudorotation(m.GetConformer(c), at) <= hi]
    print(form, len(ids), 'conformers,', len(good), 'with the pucker')
    std = base('A')
    R0, o0 = frame(form, 0)
    target = np.array([R0 @ std[n] + o0 for n in BASE_NAMES])
    R1, o1 = frame(form, 1)
    step = (R1 @ R0.T, o1 - R1 @ R0.T @ o0)  # maps frame 0 to frame 1
    inv = (step[0].T, -step[0].T @ step[1])
    def place(conf):
        X = np.array(conf.GetPositions())
        R, t = kabsch(np.array([X[at[n]] for n in BASE_NAMES]), target)
        return (R @ X.T).T + t
    def cost(conf):
        X = place(conf)
        S = lambda v, tr: tr[0] @ v + tr[1]
        pairs = [(X[at['Pn']], S(X[at['P']], step)), (X[at['O5n']], S(X[at["O5'"]], step)),
                 (X[at['C5n']], S(X[at["C5'"]], step)), (X[at['O3p']], S(X[at["O3'"]], inv)),
                 (X[at['Cp']], S(X[at["C3'"]], inv))]
        return sum(float(np.sum((a - b) ** 2)) for a, b in pairs)
    best = None
    for cid in good[:40]:
        conf = Chem.Conformer(m.GetConformer(cid))
        # Start at the textbook torsions of the form and stay near them (a soft pull: 30 deg off costs about as much
        # as 0.1 A of closure), so the backbone looks like the form and not only closes.
        start = [f['torsions'][n] for n, _ in TORSIONS]
        def f_(v):
            for (_, names), val in zip(TORSIONS, v):
                T.SetDihedralDeg(conf, *[at[n] for n in names], float(val))
            off = sum(((val - f['torsions'][n] + 180) % 360 - 180) ** 2 for (n, _), val in zip(TORSIONS, v))
            return cost(conf) + 1.2e-5 * off
        for trial in range(6):
            x0 = np.array(start, dtype=float) + (np.random.default_rng(trial).normal(0, 20, len(start)) if trial else 0)
            r = minimize(f_, x0, method='Powell', options=dict(maxiter=20000, xtol=1e-3, ftol=1e-8))
            if best is None or r.fun < best[0]:
                f_(r.x)
                best = (r.fun, Chem.Conformer(conf), r.x)
        if best[0] < 1e-3: break
    print(form, 'cost:', round(best[0], 5), 'closure:', round(cost(best[1]), 5),
          dict(zip([n for n, _ in TORSIONS], [round(((v + 180) % 360) - 180, 1) for v in best[2]])))
    X = place(best[1])
    # Back into the pair's frame 0 (the coordinates the program stores).
    local = {n: R0.T @ (X[at[n]] - o0) for n in ["P", "OP1", "OP2", "O5'", "C5'", "C4'", "O4'", "C3'", "O3'", "C2'", "C1'"] + (["O2'"] if f['rna'] else [])}
    return local

def build(form, seq, paired):
    """Atoms of a chain (and its complement) from the template: (residue, strand, name, element, xyz)."""
    out = []
    comp = {'A': 'T', 'T': 'A', 'G': 'C', 'C': 'G', 'U': 'A'}
    for k, b in enumerate(seq):
        R, o = frame(form, k)
        for strand, code, flip in [(0, b, False)] + ([(1, comp[b], True)] if paired else []):
            atoms = {**TEMPLATES[form], **{n: v for n, v in base(code).items() if n != "C1'"}}
            for n, v in atoms.items():
                if strand == 0 and k == 0 and n in ('P', 'OP1', 'OP2'): continue
                if strand == 1 and k == len(seq) - 1 and n in ('P', 'OP1', 'OP2'): continue
                v = v * np.array([1, -1, -1]) if flip else v
                out.append((k, strand, n, R @ v + o))
    return out

TEMPLATES = {form: fit(form) for form in FORMS}
# Checks on a 12-mer duplex (B) and a 12-mer single strand (A).
for form, seq, paired in [('B', 'CGCGAATTCGCG', True), ('A', 'GGCAUCGAUGCC', False)]:
    atoms = build(form, seq, paired)
    pos = {(k, s, n): v for k, s, n, v in atoms}
    links = []
    for k in range(len(seq) - 1):
        links.append(np.linalg.norm(pos[(k, 0, "O3'")] - pos[(k + 1, 0, 'P')]))
        if paired: links.append(np.linalg.norm(pos[(k + 1, 1, "O3'")] - pos[(k, 1, 'P')]))
    rP = [math.hypot(v[0], v[1]) for (k, s, n), v in pos.items() if n == 'P']
    X = np.array([v for *_, v in atoms]); keys = [(k, s) for k, s, *_ in atoms]
    d = np.linalg.norm(X[:, None] - X[None], axis=2)
    close = min(d[i, j] for i in range(len(X)) for j in range(i + 1, len(X))
                if (keys[i][1] == keys[j][1] and abs(keys[i][0] - keys[j][0]) > 1) or keys[i][1] != keys[j][1])
    print(form, "O3'-P: %.2f-%.2f A" % (min(links), max(links)), '| P radius %.1f-%.1f A' % (min(rP), max(rP)),
          '| closest contact between residues two apart or across: %.2f A' % close)
    assert 1.45 < min(links) and max(links) < 1.75

def ts(v): return '[' + ', '.join('%.3f' % x for x in v) + ']'
lines = ['// Generated by scripts/nucleic-template.py – do not edit by hand. The backbone of one nucleotide in its base',
         "// pair's frame, fitted so that the chain closes (see the script for the method and its checks).",
         'export type Xyz = [number, number, number];',
         'export const BASE_ATOMS: Record<string, [string, number, number, number][]> = {']
for b, atoms in BASES.items():
    lines.append('  %s: [%s],' % (b, ', '.join("['%s', %.3f, %.3f, %.3f]" % (n, x, y, z) for n, x, y, z in atoms if n != "C1'")))
lines.append('};')
for form in FORMS:
    f = FORMS[form]
    lines.append('export const %s_FORM = { twist: %s, rise: %s, dx: %s, incl: %s };' % (form, f['twist'], f['rise'], f['dx'], f['incl']))
    lines.append('export const %s_BACKBONE: Record<string, Xyz> = {' % form)
    for n, v in TEMPLATES[form].items():
        lines.append("  \"%s\": %s," % (n, ts(v)))
    lines.append('};')
open('src/polymer/nucleic-template.ts', 'w', encoding='utf-8', newline='\n').write('\n'.join(lines) + '\n')
print('written src/polymer/nucleic-template.ts')
