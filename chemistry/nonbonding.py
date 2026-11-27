"""Local Lewis bookkeeping, not an orbital or electron-density calculation."""
from rdkit import Chem
from i18n import tr


def calculate(core, request):
    graph = request['graph']
    validation = core.validate_graph(graph)
    if not validation.get('valid'):
        raise ValueError(tr('Zuerst die Strukturfehler korrigieren; freie Elektronen werden erst danach zugeordnet.','Fix the structure errors first; lone electrons are assigned only after that.'))
    import bonding
    mol = bonding.molecular(core.from_graph(graph))
    # Integral bond orders avoid fractional aromatic valences, e.g. pyrrole N.
    lewis = Chem.Mol(mol)
    Chem.Kekulize(lewis, clearAromaticFlags=True)
    table = Chem.GetPeriodicTable()
    main_group = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18,
                  19, 20, 31, 32, 33, 34, 35, 36, 37, 38, 49, 50, 51, 52, 53, 54,
                  55, 56, 81, 82, 83, 84, 85, 86}
    result = {}
    for index, atom in enumerate(lewis.GetAtoms()):
        aid = graph['atoms'][index]['id']
        if atom.GetAtomicNum() not in main_group or any(b.GetBondType() not in
                (Chem.BondType.SINGLE, Chem.BondType.DOUBLE, Chem.BondType.TRIPLE, Chem.BondType.DATIVE)
                for b in atom.GetBonds()):
            result[aid] = dict(supported=False, reason=tr('Für dieses Element oder diesen Bindungstyp ist keine sichere Lewis-Zuordnung verfügbar.','No reliable Lewis assignment is available for this element or bond type.'))
            continue
        # Covalent bonds use one electron of this atom per bond order. In the
        # declared dative convention both electrons belong to the donor; the
        # donated pair must not also be drawn as a FREE pair. Incoming dative
        # bonds consume no acceptor electrons. Graphical contacts were removed.
        used = atom.GetNumImplicitHs() + atom.GetNumExplicitHs()
        donated = 0
        for bond in atom.GetBonds():
            if bond.GetBondType() == Chem.BondType.DATIVE:
                if bond.GetBeginAtomIdx() == index:
                    used += 2
                    donated += 1
            else:
                used += int(bond.GetBondTypeAsDouble())
        electrons = table.GetNOuterElecs(atom.GetAtomicNum()) - atom.GetFormalCharge() - used
        unpaired = atom.GetNumRadicalElectrons()
        if electrons < unpaired or (electrons - unpaired) % 2 or electrons > 8:
            result[aid] = dict(supported=False, reason=tr('Valenz, Ladung und Radikalzahl ergeben keine eindeutige Lewis-Paarbelegung.','Valence, charge and number of radicals give no unique Lewis pair occupation.'))
            continue
        result[aid] = dict(supported=True, electrons=electrons, pairs=(electrons-unpaired)//2, unpaired=unpaired, donatedPairs=donated)
    return dict(atoms=result, local=True, method=tr('Lewis-Zuordnung aus Valenz, formaler Ladung und Radikalzahl','Lewis assignment from valence, formal charge and number of radicals'),
                note=tr('Formale freie Lewis-Elektronen; koordinativ abgegebene Paare werden nicht doppelt als frei gezählt. Ionische Kontakte und H-Brücken ändern die Belegung nicht. Bei delokalisierten Systemen sind dies keine lokalisierten Molekülorbitale.','Formal lone Lewis electrons; pairs donated in coordinate bonds are not counted twice as free. Ionic contacts and hydrogen bonds do not change the occupation. In delocalised systems these are not localised molecular orbitals.'))
