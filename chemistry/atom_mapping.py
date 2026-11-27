"""Bounded, local graph matching. Results are proposals, not mechanistic evidence."""
import copy
from i18n import tr
import sys
from collections import Counter
from rdkit import Chem
from runtime_support import QUANTUM_DEPS


def automatic(core, request):
    if str(QUANTUM_DEPS) not in sys.path:
        sys.path.append(str(QUANTUM_DEPS))
    import numpy as np
    from scipy.optimize import milp, Bounds, LinearConstraint
    from scipy.sparse import coo_matrix
    import expansion

    items = copy.deepcopy(request.get('items', []))
    if not items or len(items) > 100:
        raise ValueError(tr('Ein Reaktionsschema mit höchstens 100 Komponenten verwenden.','Use a reaction scheme with at most 100 components.'))
    audit = expansion.mapping(core, dict(items=items))
    if not audit['valid']:
        raise ValueError(tr('Vorhandene Atomnummern zuerst korrigieren: ','Correct the existing atom numbers first: ') + '; '.join(audit['errors']))
    sides = {'reactant': [], 'product': []}
    bonds = {'reactant': {}, 'product': {}}
    for row in items:
        if row.get('role') in ('reagent','catalyst'):
            continue
        role = row.get('role')
        if role not in sides:
            raise ValueError(tr('Vor der Atomzuordnung Edukte und Produkte zuweisen oder an einen Reaktionspfeil andocken.','Before atom mapping, assign starting materials and products or dock them to a reaction arrow.'))
        mol = core.from_graph(row['graph'])
        offset = len(sides[role])
        for index, atom in enumerate(mol.GetAtoms()):
            original = row['graph']['atoms'][index]
            sides[role].append(dict(row=row, original=original, key=(atom.GetAtomicNum(), atom.GetIsotope()),
                                    charge=atom.GetFormalCharge(), degree=atom.GetDegree(),
                                    aromatic=atom.GetIsAromatic(), h=atom.GetTotalNumHs(),
                                    number=original.get('atomMap', 0)))
        for bond in mol.GetBonds():
            bonds[role][tuple(sorted((offset+bond.GetBeginAtomIdx(), offset+bond.GetEndAtomIdx())))] = 1.5 if bond.GetIsAromatic() else bond.GetBondTypeAsDouble()
    left, right = sides.values()
    n = len(left)
    if not n or n != len(right) or Counter(a['key'] for a in left) != Counter(a['key'] for a in right):
        raise ValueError(tr('Automatische Zuordnung benötigt auf beiden Seiten dieselben gezeichneten Atome und Isotope. Fehlende Reaktionspartner ergänzen; explizite H auf beiden Seiten gleich behandeln.','Automatic mapping needs the same drawn atoms and isotopes on both sides. Add missing reaction partners; treat explicit H the same on both sides.'))
    if n > 80:
        raise ValueError(tr('Die lokale automatische Zuordnung ist auf 80 gezeichnete Atome je Seite begrenzt. Größere Schemata schrittweise zuordnen.','The local automatic mapping is limited to 80 drawn atoms per side. Map larger schemes step by step.'))
    lp = {a['number']: i for i, a in enumerate(left) if a['number']}
    rp = {a['number']: i for i, a in enumerate(right) if a['number']}
    variables, costs, pairs = [], [], {}
    for i, a in enumerate(left):
        for j, b in enumerate(right):
            if a['key'] != b['key'] or a['number'] in rp and rp[a['number']] != j or b['number'] in lp and lp[b['number']] != i:
                continue
            if a['number'] and b['number'] and a['number'] != b['number']:
                continue
            pairs[i, j] = len(costs)
            variables.append((i, j))
            costs.append(.15*abs(a['charge']-b['charge'])+.08*abs(a['degree']-b['degree'])+.02*abs(a['h']-b['h'])+.04*(a['aromatic'] != b['aromatic']))
    rows, cols, vals, lower, upper = [], [], [], [], []
    def constraint(entries, lo, hi):
        row = len(lower)
        for col, value in entries:
            rows.append(row); cols.append(col); vals.append(value)
        lower.append(lo); upper.append(hi)
    for i in range(n):
        constraint([(v, 1) for (a, b), v in pairs.items() if a == i], 1, 1)
    for j in range(n):
        constraint([(v, 1) for (a, b), v in pairs.items() if b == j], 1, 1)
    # Reward conserved adjacency before local environment similarities. Bond order
    # changes are allowed (oxidation, reduction, resonance); aromatic order is 1.5.
    for (i, k), order in bonds['reactant'].items():
        for (j, l), other in bonds['product'].items():
            for a, b in [(j, l), (l, j)]:
                if (i, a) not in pairs or (k, b) not in pairs:
                    continue
                y = len(costs); costs.append(-100-2*(order == other))
                constraint([(y, 1), (pairs[i, a], -1)], -np.inf, 0)
                constraint([(y, 1), (pairs[k, b], -1)], -np.inf, 0)
    if len(costs) > 60000:
        raise ValueError(tr('Zu viele gleichartige Atome für eine begrenzte lokale Suche. Einige Atompaare zunächst manuell festlegen.','Too many atoms of the same kind for a limited local search. Fix some atom pairs by hand first.'))
    matrix = coo_matrix((vals, (rows, cols)), shape=(len(lower), len(costs))).tocsc()
    result = milp(np.array(costs), integrality=np.ones(len(costs)), bounds=Bounds(0, 1),
                  constraints=LinearConstraint(matrix, lower, upper), options={'time_limit': 8, 'mip_rel_gap': 0})
    if result.x is None:
        raise ValueError(tr('Innerhalb der Rechenzeit wurde keine vollständige Zuordnung gefunden. Einige Atompaare manuell festlegen und erneut versuchen.','No complete mapping was found within the calculation time. Fix some atom pairs by hand and try again.'))
    chosen = [(i, j) for (i, j), v in pairs.items() if result.x[v] > .99]
    if len(chosen) != n or len({i for i, j in chosen}) != n or len({j for i, j in chosen}) != n:
        raise ValueError(tr('Die lokale Suche lieferte keine gültige ganzzahlige Zuordnung.','The local search did not give a valid whole-number mapping.'))
    used = set(lp) | set(rp); assignments = []; next_number = 1
    for i, j in sorted(chosen):
        a, b = left[i], right[j]
        number = a['number'] or b['number']
        if not number:
            while next_number in used:
                next_number += 1
            number = next_number; used.add(number)
        for atom in (a, b):
            atom['original']['atomMap'] = number
            assignments.append(dict(object=atom['row']['id'], atom=atom['original']['id'], number=number))
    checked = expansion.mapping(core, dict(items=items))
    if not checked['valid'] or not checked['complete']:
        raise ValueError(tr('Der automatische Vorschlag hat die unabhängige Atomprüfung nicht bestanden.','The automatic suggestion failed the independent atom check.'))
    return dict(**checked, assignments=assignments, local=True, optimal=result.status == 0, proposal=True,
                note=tr('Lokaler Zuordnungsvorschlag aus Elementen, Isotopen und möglichst vielen erhaltenen Bindungen. Bei Symmetrie oder Umlagerungen sind andere Zuordnungen möglich. Kein Nachweis eines Reaktionsmechanismus.','Local mapping suggestion from elements, isotopes and as many kept bonds as possible. With symmetry or rearrangements, other mappings are possible. Not a proof of a reaction mechanism.'))
