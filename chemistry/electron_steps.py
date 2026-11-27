"""Independent, executable electron bookkeeping for mapped elementary steps.

No reaction-family edits are read here. Arrow operations must reproduce the
entire before/after electron inventory, including every nonbonding electron.
This is a formal certificate, not a prediction of barriers or reaction rates.
"""
import collections
from i18n import tr
import hashlib
import json
from rdkit import Chem


def _state(molecule):
    m = Chem.Mol(molecule)
    Chem.Kekulize(m, clearAromaticFlags=True)
    atoms = {}
    values = collections.Counter()
    table = Chem.GetPeriodicTable()
    for a in m.GetAtoms():
        n = a.GetAtomMapNum()
        if n <= 0 or n in atoms:
            raise ValueError(tr('Ein Elementarschritt benötigt eindeutige Identitäten für alle Atome einschließlich H.','An elementary step needs unique identities for all atoms including H.'))
        atoms[n] = (a.GetAtomicNum(), a.GetIsotope())
        value = table.GetNOuterElecs(a.GetAtomicNum()) - a.GetFormalCharge() - sum(b.GetBondTypeAsDouble() for b in a.GetBonds())
        if abs(value-round(value)) > 1e-6 or value < 0:
            raise ValueError(tr('Elektronenbelegung ist in diesem Zustandsmodell nicht darstellbar.','The electron occupation cannot be shown in this state model.'))
        values[('atom', n)] = round(value)
    for b in m.GetBonds():
        site = ('bond', *sorted((b.GetBeginAtom().GetAtomMapNum(), b.GetEndAtom().GetAtomMapNum())))
        values[site] = round(2*b.GetBondTypeAsDouble())
    return m, atoms, values


def validate(before, after, moves):
    old_m, old_atoms, old = _state(before)
    new_m, new_atoms, new = _state(after)
    if old_atoms != new_atoms or Chem.GetFormalCharge(old_m) != Chem.GetFormalCharge(new_m):
        raise ValueError(tr('Atomidentitäten, Isotope oder Gesamtladung ändern sich im Elementarschritt.','Atom identities, isotopes or the total charge change in the elementary step.'))
    if sum(old.values()) != sum(new.values()):
        raise ValueError(tr('Die Gesamtzahl der Valenzelektronen ändert sich.','The total number of valence electrons changes.'))
    delta = {key: new[key]-old[key] for key in old.keys() | new.keys()}
    operations = []
    for source, end, amount in moves:
        if amount not in (1, 2):
            raise ValueError(tr('Ein Schiebepfeil muss ein oder zwei Elektronen bewegen.','A curved arrow must move one or two electrons.'))
        source = tuple(source)
        end = tuple(end)
        donor = ('atom', source[1]) if source[0] in ('atom', 'electron') else ('bond', *sorted(source[1:]))
        if old[donor] < amount:
            raise ValueError(tr('Am Pfeilursprung sind nicht genügend Elektronen vorhanden.','There are not enough electrons at the arrow\'s origin.'))
        options = []
        if end[0] == 'bond':
            sink = ('bond', *sorted(end[1:]))
            if set(donor[1:]) & set(sink[1:]):
                options.append(sink)
        else:
            n = end[1]
            if n not in old_atoms:
                raise ValueError(tr('Pfeilziel gehört nicht zum Ausgangszustand.','The arrow target does not belong to the starting state.'))
            if donor[0] == 'atom':
                pair = ('bond', *sorted((donor[1], n)))
                if donor[1] != n and new[pair] > old[pair]:
                    options.append(pair)
            elif donor[0] == 'bond':
                if n in donor[1:] and delta.get(('atom', n), 0) > 0:
                    options.append(('atom', n))
                # A fishhook from a breaking bond can feed the other half of
                # a forming bond (H abstraction). Its drawing ends at H.
                options.extend(key for key, value in delta.items() if key[0] == 'bond' and n in key[1:] and set(donor[1:]) & set(key[1:]) and value > 0)
        options = list(dict.fromkeys(key for key in options if key != donor))
        if not options:
            raise ValueError(tr('Der Schiebepfeil hat kein zur Folgestruktur passendes Elektronenziel.','The curved arrow has no electron target matching the following structure.'))
        operations.append((donor, options, amount))
    if len(operations) > 24:
        raise ValueError(tr('Zu viele Elektronenoperationen für einen geprüften Elementarschritt.','Too many electron operations for a checked elementary step.'))
    expected = {key: value for key, value in delta.items() if value}
    chosen = []
    attempts = 0

    def solve(index, change):
        nonlocal attempts
        attempts += 1
        if attempts > 4096:
            return False
        if index == len(operations):
            return {k: v for k, v in change.items() if v} == expected
        donor, sinks, amount = operations[index]
        for sink in sinks:
            trial = change.copy()
            trial[donor] -= amount
            trial[sink] += amount
            chosen.append(dict(source=list(donor), sink=list(sink), electrons=amount))
            if solve(index+1, trial):
                return True
            chosen.pop()
        return False

    if not solve(0, collections.Counter()):
        raise ValueError(tr('Die Schiebepfeile erzeugen nicht genau die angegebene Folgestruktur.','The curved arrows do not produce exactly the given following structure.'))
    # Reapply the resolved operations independently, rather than trusting the
    # search's residual comparison or the template's graph-edit declarations.
    applied = old.copy()
    for op in chosen:
        applied[tuple(op['source'])] -= op['electrons']
        applied[tuple(op['sink'])] += op['electrons']
    if any(applied[key] < 0 or applied[key] != new[key] for key in applied.keys() | new.keys()):
        raise ValueError(tr('Unabhängige Anwendung der Elektronenoperationen fehlgeschlagen.','Independent application of the electron operations failed.'))
    states = dict(before=Chem.MolToSmiles(old_m, allHsExplicit=True), after=Chem.MolToSmiles(new_m, allHsExplicit=True))
    digest = hashlib.sha256(json.dumps(dict(states=states, operations=chosen), sort_keys=True).encode()).hexdigest()
    return dict(valid=True, atoms=True, isotopes=True, charge=True, electrons=True,
                arrowsReproduceState=True, operations=chosen, states=states,
                certificate=digest, spin='not-calculated', method='electron-operations-v1')


def from_drawings(before, after, flows):
    """Decode stable drawing anchors; no geometry or object position is used."""
    def ref(value):
        if value.get('bond'):
            return ('bond', *[int(n[1:]) for n in value['bond'][2:].split('_')])
        return ('electron' if value.get('electron') else 'atom', int(value['atom'][1:]))
    result=validate(before, after, [(ref(f['start']), ref(f['end']), f.get('electrons', 2)) for f in flows])
    for flow,op in zip(flows,result['operations']):flow['electrons']=op['electrons']
    return result


def visible_part(core, molecule, original, prefix, participating):
    from mechanisms import visible
    m = Chem.Mol(molecule)
    for a in m.GetAtoms():
        if a.GetAtomicNum() == 1 and a.GetAtomMapNum() not in participating and a.GetAtomMapNum() not in original:
            a.SetAtomMapNum(0)
    row=visible(core, m, original, prefix)
    for atom in row['graph']['atoms']:
        neighbours=[b['b'] if b['a']==atom['id'] else b['a'] for b in row['graph']['bonds'] if atom['id'] in (b['a'],b['b'])]
        if atom['element']=='C' and neighbours and all(next(a for a in row['graph']['atoms'] if a['id']==n)['element']=='H' for n in neighbours):
            row['graph'].setdefault('presentation',{}).setdefault('atomLabels',{})[atom['id']]='show'
    return row
