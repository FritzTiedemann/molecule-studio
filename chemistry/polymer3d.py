# The polymer editor's chemistry in the worker (since 5.8.0):
# - polymerUnit: a repeat unit of the user's own – from SMILES with two attachment points (*) or from a drawn monomer
#   whose C=C double bond opens – checked, as the plain head-to-tail SMILES the editor joins, with formula, mass and a
#   picture;
# - polymerChain3D: one possible 3D conformation of a stretch of a synthetic polymer (ETKDGv3 + MMFF94, as molecules get
#   theirs), with the repeat unit of every atom so the view can colour the units apart.
import random
from rdkit import Chem
from rdkit.Chem import AllChem, rdMolDescriptors
from rdkit.Chem.Draw import rdMolDraw2D
from i18n import tr

MAX_UNIT_ATOMS = 60
MAX_CHAIN_ATOMS = 900


def _problem(de, en):
    return dict(problem=tr(de, en))


def _plain(m, head_dummy, tail_dummy):
    """SMILES of the unit that starts at its head atom and ends at its tail atom outside any branch (the editor joins
    units as strings): random SMILES rooted at the head dummy until one ends with the tail dummy on the main chain."""
    for map_no, idx in ((1, head_dummy), (2, tail_dummy)):
        m.GetAtomWithIdx(idx).SetAtomMapNum(map_no)
    for attempt in range(400):
        s = Chem.MolToSmiles(m, rootedAtAtom=head_dummy, canonical=attempt == 0, doRandom=attempt > 0, isomericSmiles=True)
        if s.startswith('[*:1]') and s.endswith('[*:2]'):
            body = s[len('[*:1]'):-len('[*:2]')]
            if body and not body.startswith('(') and Chem.MolFromSmiles('*' + body + '*'):
                return body
    return None


def _picture(m):
    d = rdMolDraw2D.MolDraw2DSVG(260, 170)
    o = d.drawOptions()
    o.clearBackground = False
    o.padding = 0.12
    rdMolDraw2D.PrepareAndDrawMolecule(d, Chem.Mol(m))
    d.FinishDrawing()
    return d.GetDrawingText()


def unit(req):
    """{smiles} with two * or {monomer: SMILES of a monomer with one C=C}: the repeat unit or a problem."""
    if req.get('monomer'):
        mono = Chem.MolFromSmiles(str(req['monomer']))
        if not mono:
            return _problem('Das Monomer ist keine lesbare Struktur.', 'The monomer is not a readable structure.')
        # The polymerisable C=C: not aromatic, not in a ring; a terminal CH2= first (vinyl and acrylic monomers).
        doubles = [b for b in mono.GetBonds() if b.GetBondType() == Chem.BondType.DOUBLE and not b.IsInRing()
                   and b.GetBeginAtom().GetSymbol() == 'C' and b.GetEndAtom().GetSymbol() == 'C']
        if not doubles:
            return _problem('Das Monomer hat keine C=C-Doppelbindung, die sich öffnen lässt. Für Kondensationspolymere die Einheit als SMILES mit zwei * eingeben.',
                            'The monomer has no C=C double bond that can open. For condensation polymers, enter the unit as SMILES with two *.')
        if len(doubles) > 1 and not any(b.GetBeginAtom().GetTotalNumHs() == 2 or b.GetEndAtom().GetTotalNumHs() == 2 for b in doubles):
            return _problem('Das Monomer hat mehrere C=C-Doppelbindungen; welche sich öffnet, ist nicht eindeutig. Die Einheit als SMILES mit zwei * eingeben.',
                            'The monomer has several C=C double bonds; which one opens is not clear. Enter the unit as SMILES with two *.')
        b = sorted(doubles, key=lambda x: -max(x.GetBeginAtom().GetTotalNumHs(), x.GetEndAtom().GetTotalNumHs()))[0]
        a1, a2 = b.GetBeginAtom(), b.GetEndAtom()
        head, tail = (a1, a2) if a1.GetTotalNumHs() >= a2.GetTotalNumHs() else (a2, a1)
        rw = Chem.RWMol(mono)
        rw.GetBondWithIdx(b.GetIdx()).SetBondType(Chem.BondType.SINGLE)
        d1 = rw.AddAtom(Chem.Atom(0)); d2 = rw.AddAtom(Chem.Atom(0))
        rw.AddBond(head.GetIdx(), d1, Chem.BondType.SINGLE); rw.AddBond(tail.GetIdx(), d2, Chem.BondType.SINGLE)
        for a in (head, tail):
            rw.GetAtomWithIdx(a.GetIdx()).SetNoImplicit(False)
            rw.GetAtomWithIdx(a.GetIdx()).SetNumExplicitHs(0)
        m = rw.GetMol()
        try:
            Chem.SanitizeMol(m)
        except Exception:
            return _problem('Aus diesem Monomer entsteht keine gültige Einheit.', 'This monomer gives no valid unit.')
        monomer_formula = rdMolDescriptors.CalcMolFormula(mono)
    else:
        text = str(req.get('smiles') or '').strip()
        if not text:
            return _problem('SMILES der Einheit eingeben, mit zwei * für die Anknüpfungspunkte.', 'Enter the unit as SMILES, with two * for the attachment points.')
        m = Chem.MolFromSmiles(text)
        if not m:
            return _problem('Die SMILES lässt sich nicht lesen.', 'The SMILES cannot be read.')
        monomer_formula = None
    dummies = [a.GetIdx() for a in m.GetAtoms() if a.GetAtomicNum() == 0]
    if len(dummies) != 2:
        return _problem('Eine Wiederholungseinheit braucht genau zwei Anknüpfungspunkte (*), Kopf und Schwanz.',
                        'A repeat unit needs exactly two attachment points (*), head and tail.')
    if any(m.GetAtomWithIdx(i).GetDegree() != 1 for i in dummies) or any(
            m.GetAtomWithIdx(i).GetBonds()[0].GetBondType() != Chem.BondType.SINGLE for i in dummies):
        return _problem('Jeder Anknüpfungspunkt (*) hängt mit einer Einfachbindung an genau einem Atom.',
                        'Each attachment point (*) is bonded to exactly one atom by a single bond.')
    if len(Chem.GetMolFrags(m)) != 1:
        return _problem('Die Einheit muss zusammenhängen.', 'The unit must be connected.')
    if m.GetNumAtoms() - 2 > MAX_UNIT_ATOMS:
        return _problem(f'Höchstens {MAX_UNIT_ATOMS} Atome (ohne H) je Einheit.', f'At most {MAX_UNIT_ATOMS} atoms (without H) per unit.')
    if Chem.GetFormalCharge(m) != 0:
        return _problem('Geladene Einheiten werden noch nicht unterstützt.', 'Charged units are not supported yet.')
    heavy = Chem.RWMol(m)
    for i in sorted(dummies, reverse=True):
        heavy.RemoveAtom(i)
    core = heavy.GetMol()
    Chem.SanitizeMol(core)
    # The formula of the unit in the chain: the atoms between the two bonds (the bonds replace two hydrogens).
    formula = _minus_two_h(core)
    body = _plain(Chem.Mol(m), dummies[0], dummies[1])
    if body is None:
        return _problem('Die Einheit lässt sich nicht als Kette schreiben.', 'The unit cannot be written as a chain.')
    shown = Chem.MolFromSmiles('*' + body + '*')
    return dict(smiles=body, formula=formula, mass=_unit_mass(formula), svg=_picture(shown), monomer=monomer_formula,
                display=Chem.MolToSmiles(shown))


def _minus_two_h(core):
    """Formula of the unit as it sits in the chain: the core with two hydrogens fewer (one per bond to a neighbour)."""
    counts = {}
    for a in Chem.AddHs(core).GetAtoms():
        counts[a.GetSymbol()] = counts.get(a.GetSymbol(), 0) + 1
    counts['H'] = counts.get('H', 0) - 2
    order = (['C', 'H'] if 'C' in counts else []) + sorted(k for k in counts if not ('C' in counts and k in 'CH'))
    return ''.join(k + (str(counts[k]) if counts[k] != 1 else '') for k in order if counts.get(k, 0) > 0)


def _unit_mass(formula):
    import re
    from rdkit.Chem import GetPeriodicTable
    table = GetPeriodicTable()
    return round(sum(table.GetAtomicWeight(e) * (int(n) if n else 1) for e, n in re.findall(r'([A-Z][a-z]?)(\d*)', formula)), 3)


def chain(req):
    """parts: [start group, unit, unit, …, end group] as SMILES pieces joined as strings; returns a mol block with
    hydrogens, the unit (0, 1, …; -1 for end groups) of every atom and how the conformation was made."""
    parts = [str(p) for p in req.get('parts') or []]
    if len(parts) < 3:
        return _problem('Zu wenige Einheiten.', 'Too few units.')
    keep = Chem.SmilesParserParams()
    keep.removeHs = False  # an [H] end group stays an atom, so the atoms keep the order of the pieces
    m = Chem.MolFromSmiles(''.join(parts), keep)
    if not m:
        return _problem('Die Kette lässt sich nicht bauen.', 'The chain cannot be built.')
    # Which unit each heavy atom belongs to: parsing keeps the SMILES order of the atoms.
    owner = []
    for k, p in enumerate(parts):
        raw = Chem.SmilesParserParams()
        raw.removeHs, raw.sanitize = False, False
        n = Chem.MolFromSmiles(p, raw).GetNumAtoms() if p else 0
        owner += [(-1 if k in (0, len(parts) - 1) else k - 1)] * n
    if len(owner) != m.GetNumAtoms():
        owner = [0] * m.GetNumAtoms()
    mh = Chem.AddHs(m)
    if mh.GetNumAtoms() > MAX_CHAIN_ATOMS:
        return _problem(f'Der Ausschnitt hätte mehr als {MAX_CHAIN_ATOMS} Atome; weniger Einheiten wählen.',
                        f'The stretch would have more than {MAX_CHAIN_ATOMS} atoms; choose fewer units.')
    p = AllChem.ETKDGv3(); p.randomSeed = int(req.get('seed') or 7); p.maxIterations = 2000
    if AllChem.EmbedMolecule(mh, p) != 0:
        p.useRandomCoords = True
        if AllChem.EmbedMolecule(mh, p) != 0:
            return _problem('Für diesen Ausschnitt ließ sich keine 3D-Struktur erzeugen.', 'No 3D structure could be made for this stretch.')
    method = 'ETKDGv3'
    if AllChem.MMFFHasAllMoleculeParams(mh):
        AllChem.MMFFOptimizeMolecule(mh, maxIters=4000); method = 'ETKDGv3 + MMFF94'
    elif AllChem.UFFHasAllMoleculeParams(mh):
        AllChem.UFFOptimizeMolecule(mh, maxIters=4000); method = 'ETKDGv3 + UFF'
    units = []
    for a in mh.GetAtoms():
        units.append(owner[a.GetIdx()] if a.GetIdx() < len(owner) else owner[a.GetNeighbors()[0].GetIdx()])
    return dict(molblock=Chem.MolToMolBlock(mh), units=units, method=method, atoms=mh.GetNumAtoms())
