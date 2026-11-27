"""What each orbital is and where it sits: the names in the energy diagram and the atom selection (src/OrbitalLadder.tsx,
src/OrbitalAtoms.tsx).

Per orbital:
- its type from the symmetry of the whole orbital, as textbooks name it: π when it changes sign on reflection in the
  plane of a planar framework (methyl hydrogens may stick out), σ when it does not; for a linear molecule from its
  angular momentum around the axis. Without double or triple bonds every orbital is σ (water, ethanol); a non-planar
  framework with multiple bonds (cyclohexenone) gets no σ/π, as the names are not exact there.
  n for an occupied orbital that sits on heteroatoms (O, N …) without bonding (a lone pair);
- whether it is bonding or antibonding as a whole: the sum of the Mulliken overlap populations over all bonds
  (Hoffmann's crystal-orbital overlap population, COOP); π* and σ* are the antibonding ones;
- each atom's Löwdin share.
Per bond, for each orbital: its effect there, from the overlap population of the two atoms relative to the orbital's
share on them. This is local: butadiene's HOMO (ψ2) is a bonding π orbital that is antibonding between C2 and C3.

Before 5.6.3 a name such as π* described one chosen bond only, so the same orbital was called π at one bond and π* at
the next.

Degenerate orbitals are analysed as one set: each alone depends on an arbitrary rotation inside the set (benzene's two
HOMOs put different weight on equivalent carbons: 20 % on C1 but 32 % on C2 before 5.6.3), the set as a whole does not.
Core orbitals (1s of C, N, O …) are marked. Checked against textbook cases in tests/orbitals563.py.
"""
import numpy as np
import psi4

DEGENERATE_EV = .01  # as src/OrbitalLadder.tsx
BOHR = .529177210903
# Overlap population per share on the two atoms below which an orbital counts as nonbonding at a bond. Ethene π
# +0.19, π* −0.31; benzene π +0.09 to +0.15, π* −0.15; water lone pair at O–H −0.03 (tests/orbitals563.py).
NONBONDING = .05
# The same for the whole orbital (sum over all bonds, one electron). Ethene π +0.27, π* −0.89; N2 2σu (σ*) −0.20;
# CO2 4σg −0.07 and the empty p orbital of trimethylborane +0.07 count as nonbonding.
OVERALL = .1
# A lone pair n: occupied, at least LONE of it on heteroatoms, no clear bonding as a whole (below LONE_BONDING), and
# little on the atoms those heteroatoms are bonded to (at most LONE_PARTNERS of the heteroatoms' share). Formaldehyde
# HOMO in 6-31G(d): 67 % on O, 10 % on C, +0.07 – n. CO2's 3σu (+0.12) and 4σg (35 % on C) are the σ orbitals of the
# textbook diagram, not lone pairs. Not spread over two bonded heteroatoms (each at least SHARED): N2's 3σg is σ(2p);
# acetate's two O are not bonded, so its HOMO is n.
SHARED = .2
LONE = .6
LONE_BONDING = .1
LONE_PARTNERS = .35
# A localized orbital with at least this share on one non-hydrogen atom is a lone pair there.
LONE_PAIR = .85
# Share of the odd (or even) part on reflection, or of one angular momentum, that makes an orbital π (or σ).
CLEAR = .85
# An unoccupied orbital reaching this far (Å) beyond the outermost nucleus is diffuse (Rydberg-like), as the lowest
# empty orbitals of anions in a basis with diffuse functions (acetate in def2-SVPD: 3.1–3.8 Å spread at 1.8 Å
# molecular radius); it describes a barely bound extra electron, not π* or σ*.
DIFFUSE = 1.
# Core electrons by atomic number: the previous noble gas, and filled inner d and f shells.
CORE = ((2, 0), (10, 2), (18, 10), (30, 18), (36, 28), (48, 36), (54, 46), (70, 54), (80, 68), (86, 78), (200, 100))
# Sample directions around each nucleus: the 26 neighbours of a cube's centre.
DIRECTIONS = np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z], dtype=float)
DIRECTIONS /= np.linalg.norm(DIRECTIONS, axis=1)[:, None]
PHI = np.arange(12) * 2 * np.pi / 12


def core_electrons(z):
    return next(core for last, core in CORE if z <= last)


def degenerate_sets(energies_ev):
    """Consecutive orbitals within DEGENERATE_EV of the set's first one; localized orbitals (no energy) stand alone."""
    sets, i = [], 0
    while i < len(energies_ev):
        group = [i]
        e = energies_ev[i]
        while e is not None and np.isfinite(e) and i + len(group) < len(energies_ev):
            other = energies_ev[i + len(group)]
            if other is None or not np.isfinite(other) or abs(other - e) >= DEGENERATE_EV:
                break
            group.append(i + len(group))
        sets.append(group)
        i += len(group)
    return sets


def over_sets(values, sets):
    """Each orbital's value (last axis) replaced by the mean over its degenerate set."""
    values = np.array(values, dtype=float)
    for group in sets:
        if len(group) > 1:
            values[..., group] = values[..., group].mean(axis=-1, keepdims=True)
    return values


def spreads(basis, coeff):
    """Each orbital's spatial extent (Å): the root-mean-square distance from its centroid."""
    mints = psi4.core.MintsHelper(basis)
    expect = lambda m: -np.einsum('mi,mn,ni->i', coeff, np.asarray(m), coeff)  # Psi4's integrals carry the charge −1
    dipole, quadrupole = [expect(m) for m in mints.ao_dipole()], [expect(m) for m in mints.ao_quadrupole()]
    square = quadrupole[0] + quadrupole[3] + quadrupole[5] - sum(d ** 2 for d in dipole)
    return np.sqrt(np.maximum(square, 0)) * BOHR


def values(basis, coeff, points):
    """The orbitals at the points (point × orbital)."""
    return np.array([np.asarray(basis.compute_phi(*p)).ravel() for p in points]) @ coeff


def symmetry_types(basis, coeff, xyz, heavy, sets):
    """σ or π (or '') for each orbital, from the symmetry of the framework of non-hydrogen atoms (bohr coordinates);
    and the framework's plane when it is planar (centre and normal in Å, for leaving it out of the nodal surfaces of π
    orbitals, src/orbital-nodes.ts)."""
    count = coeff.shape[1]
    frame = xyz[heavy] if len(heavy) >= 3 else xyz
    if len(frame) < 2:
        return [''] * count, None  # an atom alone: s, p, d … rather than σ/π
    centre = frame.mean(axis=0)
    _, singular, axes = np.linalg.svd(frame - centre, full_matrices=False)
    if singular[1] < .1:
        # Linear (HCN, N2, ethyne): rings around the axis; angular momentum 0 is σ, 1 is π.
        axis = axes[0]
        u = np.cross(axis, np.eye(3)[np.argmin(abs(axis))])
        u /= np.linalg.norm(u)
        v = np.cross(axis, u)
        rings = np.asarray([values(basis, coeff, [c + r * (np.cos(t) * u + np.sin(t) * v) for t in PHI]) for c in xyz for r in (.7, 1.4)])
        power = (np.abs(np.fft.rfft(rings, axis=1)) ** 2).sum(axis=0)
        power[1:-1] *= 2
        power = over_sets(power, sets)
        total = power.sum(axis=0) + 1e-30
        return ['σ' if power[0, i] >= CLEAR * total[i] else 'π' if power[1, i] >= CLEAR * total[i] else '' for i in range(count)], None
    if len(frame) < 3 or np.max(np.abs((frame - centre) @ axes[-1])) > .2:
        return [''] * count, None  # not planar: no exact σ/π
    normal = axes[-1]
    points = np.array([c + r * d for c in xyz for r in (1., 2.) for d in DIRECTIONS])
    mirror = points - 2 * ((points - centre) @ normal)[:, None] * normal
    psi, image = values(basis, coeff, points), values(basis, coeff, mirror)
    odd = over_sets((((psi - image) / 2) ** 2).sum(axis=0), sets)
    even = over_sets((((psi + image) / 2) ** 2).sum(axis=0), sets)
    fraction = odd / (odd + even + 1e-30)
    plane = dict(centre=(centre * BOHR).round(5).tolist(), normal=normal.round(6).tolist())
    return ['π' if f >= CLEAR else 'σ' if f <= 1 - CLEAR else '' for f in fraction], plane


def electron_pairs(coeff, overlap, level, raw, numbers, core, types, occupied, canonical):
    """The occupied localized orbitals as electron pairs (src/ElectronPairs.tsx): a lone pair n on one atom (at least
    LONE_PAIR of it there), else a bond pair between its two largest atoms, or a core pair; its energy as the Fock
    expectation value (a localized orbital has no eigenvalue); and the canonical MOs it is spread over (squared
    overlaps, degenerate MOs together, those of at least 5 %). Formaldehyde's oxygen lone pairs lie mostly in the HOMO
    and HOMO−2."""
    vectors, energies = canonical
    weights = (vectors.T @ overlap @ coeff[:, :occupied]) ** 2  # canonical MO × localized orbital
    sets = degenerate_sets(energies)
    result = []
    for i in range(occupied):
        order = np.argsort(-raw[:, i])
        first, second = int(order[0]), int(order[1]) if len(order) > 1 else int(order[0])
        if i in core:
            kind, atoms = 'core', [first]
        elif raw[first, i] >= LONE_PAIR and numbers[first] > 1:
            kind, atoms = 'n', [first]
        else:
            kind, atoms = 'bond', sorted((first, second))
        parts = sorted(({'indices': g, 'weight': round(float(sum(weights[j, i] for j in g)), 4)} for g in sets),
                       key=lambda p: -p['weight'])
        result.append(dict(kind=kind, atoms=atoms, type=types[i], fockEV=round(float(level[i]) * 27.211386245988, 4),
                           canonical=[p for p in parts if p['weight'] >= .05]))
    return result


def analyze(basis, molecule, coeff, overlap, fock, energies_ev, occupied, bonds, canonical=None):
    natom, count = molecule.natom(), coeff.shape[1]
    centers = np.array([basis.function_to_center(m) for m in range(coeff.shape[0])])
    atoms = [np.flatnonzero(centers == a) for a in range(natom)]
    numbers = [molecule.true_atomic_number(a) for a in range(natom)]
    heavy = [a for a in range(natom) if numbers[a] > 1]
    hetero = [a for a in heavy if numbers[a] != 6]
    sets = degenerate_sets(energies_ev)
    # Löwdin shares: orbital in the symmetrically orthogonalised AO basis, squared and summed per atom (sum 1).
    eig, u = np.linalg.eigh(overlap)
    lowdin = (u * np.sqrt(np.maximum(eig, 0))) @ u.T @ coeff
    raw = np.array([np.sum(lowdin[atoms[a], :] ** 2, axis=0) for a in range(natom)])  # atom × orbital
    shares = over_sets(raw, sets)
    # Core orbitals: the lowest by orbital energy (for localized orbitals the Fock expectation value).
    core_count = max(0, (sum(core_electrons(z) for z in numbers) - basis.n_ecp_core()) // 2)
    level = np.einsum('mi,mn,ni->i', coeff, fock, coeff)
    core = set(np.argsort(level)[:core_count].tolist())
    xyz = np.asarray(molecule.geometry())
    radius = np.sqrt(((xyz - xyz.mean(axis=0)) ** 2).sum(axis=1)).max() * BOHR
    diffuse = (spreads(basis, coeff) > radius + DIFFUSE) & (np.arange(count) >= occupied)
    # Overlap population of each bond (bond × orbital), averaged over degenerate sets.
    population = np.array([over_sets(2 * np.einsum('mi,mn,ni->i', coeff[atoms[b['a']]], overlap[np.ix_(atoms[b['a']], atoms[b['b']])], coeff[atoms[b['b']]]), sets)
                           for b in bonds]).reshape(len(bonds), count)
    overall = population.sum(axis=0)
    types, plane = symmetry_types(basis, coeff, xyz, heavy, sets)
    # Without double or triple bonds every bonding orbital is σ (water, methane, ethanol), planar or not; a non-planar
    # framework would otherwise get no type at all.
    if not any(b.get('order', 1) >= 2 for b in bonds):
        types = ['σ'] * count
    bonded = {a: {b['b'] if b['a'] == a else b['a'] for b in bonds if a in (b['a'], b['b'])} for a in range(natom)}

    def lone_pair(i):
        lone = [a for a in hetero if shares[a, i] >= .1]
        partners = set().union(*[bonded[a] for a in lone]) - set(lone) if lone else set()
        on_hetero = sum(shares[a, i] for a in hetero)
        return (i < occupied and on_hetero >= LONE and abs(overall[i]) < LONE_BONDING
                and sum(shares[a, i] for a in partners if numbers[a] > 1) <= LONE_PARTNERS * on_hetero
                and not any(shares[b['a'], i] >= SHARED and shares[b['b'], i] >= SHARED
                            for b in bonds if b['a'] in hetero and b['b'] in hetero))
    orbitals = []
    for i in range(count):
        effect = 'bindend' if overall[i] >= OVERALL else 'antibindend' if overall[i] <= -OVERALL else 'nichtbindend'
        if i in core:
            name, effect = '', 'Kern'
        elif diffuse[i]:
            name, effect = '', 'diffus'
        elif lone_pair(i):
            name, effect = 'n', 'nichtbindend'
        else:
            name = types[i] + ('*' if types[i] and effect == 'antibindend' else '')
        orbitals.append(dict(name=name, effect=effect, overlap=round(float(overall[i]), 4)))
    result = []
    for k, bond in enumerate(bonds):
        a, b = bond['a'], bond['b']
        rows = []
        for i in range(count):
            share = shares[a, i] + shares[b, i]
            if i in core or share < .05:
                continue
            relative = population[k, i] / share
            # A lone pair counts as nonbonding up to the limit it was recognised with (formaldehyde's n is slightly
            # C–O antibonding, −0.10; drawn red it would contradict its name).
            limit = LONE_BONDING if orbitals[i]['name'] == 'n' else NONBONDING
            effect = 'diffus' if diffuse[i] else 'bindend' if relative >= limit else 'antibindend' if relative <= -limit else 'nichtbindend'
            rows.append(dict(index=i, share=round(float(share), 4), overlap=round(float(relative), 4), effect=effect))
        result.append(dict(a=a, b=b, rows=rows))
    pairs = electron_pairs(coeff, overlap, level, raw, numbers, core, types, occupied, canonical) if canonical else []
    return dict(coreOrbitals=sorted(core), diffuse=np.flatnonzero(diffuse).tolist(), orbitals=orbitals, plane=plane, pairs=pairs,
                atomShares=np.round(shares.T, 4).tolist(), atomWeights=np.round(raw.T, 4).tolist(), bondOrbitals=result)
