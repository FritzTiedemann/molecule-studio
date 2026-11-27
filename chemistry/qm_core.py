"""Native SCF and surface grids (Psi4) for the supplied, chemically assigned geometry.

Used two ways: qm_worker.py answers one request per process; qm_server.py is one process per program session that
keeps the last wavefunctions (`state`), so showing another orbital of the same calculation needs no new SCF.
Runs in the quantum runtime (runtime/quantum), not in the program's main Python; import it before numpy.
"""
import os, sys, math, pathlib
from i18n import tr
from collections import OrderedDict

prefix = pathlib.Path(os.environ['MOLECULE_STUDIO_QM_PREFIX'])
_handles = [os.add_dll_directory(str(d)) for d in (prefix / 'Library/bin', prefix) if hasattr(os, 'add_dll_directory') and d.exists()]
THREADS = min(4, max(1, (os.cpu_count() or 1) // 2))
for _variable in ('OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'OPENBLAS_NUM_THREADS'):
    os.environ[_variable] = str(THREADS)

import numpy as np
import psi4

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from quantum_policy import LABELS, MAX_BASIS, MAX_POTENTIAL_BASIS

ESP_GRID_TARGET = 480_000
ESP_GRID_MAX = 520_000
MO_GRID_TARGET = 750_000
KEEP = 3  # wavefunctions kept by a long-lived process (each a few MB for the molecules allowed here)


def setup(folder):
    psi4.core.set_output_file(str(pathlib.Path(folder) / 'psi4.log'), False)
    psi4.set_num_threads(THREADS)
    psi4.set_memory('1 GB')


def new_state():
    return OrderedDict()


def scf(req):
    """The converged, checked wavefunction for one request (geometry, charge, spin, basis, canonical or localized)."""
    multiplicity = req['multiplicity']; reference = 'rhf' if multiplicity == 1 else 'uhf'
    geometry = f"{req['charge']} {multiplicity}\n" + '\n'.join(a['element'] + ' ' + ' '.join(format(a[k], '.12g') for k in ('x', 'y', 'z')) for a in req['atoms']) + '\nunits angstrom\nsymmetry c1\nno_reorient\nno_com'
    molecule = psi4.geometry(geometry)
    potential = req['action'] == 'potential'
    max_basis = MAX_POTENTIAL_BASIS if potential else MAX_BASIS
    basis_name = req['basis']; orbital_set = req.get('orbitalSet', 'canonical')
    if basis_name not in LABELS or orbital_set not in ('canonical', 'localized'): raise ValueError(tr('Unbekanntes Orbitalverfahren.','Unknown orbital method.'))
    basis = psi4.core.BasisSet.build(molecule, 'BASIS', basis_name)
    initial_basis = basis_name
    if basis.nbf() > MAX_BASIS and req.get('alternativeBasis'):
        candidate = req['alternativeBasis']; compact = psi4.core.BasisSet.build(molecule, 'BASIS', candidate)
        if compact.nbf() < basis.nbf(): basis_name, basis = candidate, compact
    if basis.nbf() > max_basis: raise ValueError(tr(f'Diese Struktur benötigt {basis.nbf()} Basisfunktionen. Die Grenze für diese Ansicht liegt bei {max_basis}. Wähle unter „Rechenqualität“ eine kleinere Basis.', f'This structure needs {basis.nbf()} basis functions. The limit for this view is {max_basis}. Choose a smaller basis under “Calculation quality”.'))
    method = reference.upper() + '/' + LABELS[basis_name]
    core_electrons = basis.n_ecp_core(); all_electrons = sum(molecule.true_atomic_number(i) for i in range(molecule.natom())) - req['charge']
    psi4.set_options({'basis': basis_name, 'reference': reference, 'scf_type': 'df' if basis.nbf() > 120 else 'pk', 'e_convergence': 1e-9, 'd_convergence': 1e-8, 'maxiter': 160})
    try:
        total, wfn = psi4.energy('scf', molecule=molecule, return_wfn=True)
    except psi4.driver.p4util.exceptions.SCFConvergenceError as error:
        raise ValueError(tr('Die Elektronendichte ist mit dieser Geometrie und Basis nicht konvergiert. Prüfe Struktur und Ladung oder wähle eine andere Basis.','The electron density did not converge with this geometry and basis. Check the structure and charge or choose another basis.')) from error
    finally:
        psi4.core.clean()  # scratch files; the wavefunction stays in memory
    coeff = np.asarray(wfn.Ca()); overlap = np.asarray(wfn.S()); energy = np.asarray(wfn.epsilon_a()); n = wfn.nalpha(); electrons = wfn.nalpha() + wfn.nbeta()
    if coeff.shape[0] > max_basis: raise ValueError(tr('Die Grenze der Basisgröße wurde überschritten.','The limit of the basis size was exceeded.'))
    if electrons + core_electrons != all_electrons: raise ValueError(tr('Elektronenzahl und Kernersatz stimmen nicht überein.','The number of electrons and the core replacement do not match.'))
    if wfn.nalpha() - wfn.nbeta() != multiplicity - 1: raise ValueError(tr('Die berechnete Besetzung entspricht nicht dem gewählten Spinzustand.','The calculated occupation does not match the chosen spin state.'))
    error = float(np.max(np.abs(coeff.T @ overlap @ coeff - np.eye(coeff.shape[1]))))
    if not math.isfinite(total) or error > 1e-6: raise ValueError(tr('Die Wellenfunktion besteht die Normierungsprüfung nicht.','The wave function fails the normalisation check.'))
    density_error = 0.; canonical = None
    if orbital_set == 'localized':
        # Only the valence orbitals are localized; the core orbitals (1s …) stay as they are. Mixed into a lone pair they
        # pulled its energy far down (pyridine's nitrogen lone pair at −35 eV instead of about −17 eV).
        from orbital_atoms import core_electrons as core_of  # not `core_electrons`: that name is the ECP count here
        ncore = min(n - 1, max(0, (sum(core_of(molecule.true_atomic_number(i)) for i in range(molecule.natom())) - basis.n_ecp_core()) // 2))
        occupied = psi4.core.Matrix.from_array(coeff[:, ncore:n].copy())
        localizer = psi4.core.Localizer.build('PIPEK_MEZEY', wfn.basisset(), occupied); localizer.localize()
        if not localizer.converged: raise ValueError(tr('Die Orbital-Lokalisierung ist nicht konvergiert. Kanonische Orbitale bleiben verfügbar.','The orbital localisation did not converge. Canonical orbitals remain available.'))
        localized = np.hstack([coeff[:, :ncore], np.asarray(localizer.L)]); density_error = float(np.max(np.abs(localized @ localized.T - coeff[:, :n] @ coeff[:, :n].T)))
        # The canonical orbitals they come from: which MOs an electron pair is spread over (orbital_atoms.py, pairs).
        canonical = (coeff[:, :n].copy(), [float(e) * 27.211386245988 for e in energy[:n]])
        error = float(np.max(np.abs(localized.T @ overlap @ localized - np.eye(n))))
        if density_error > 1e-6 or error > 1e-6: raise ValueError(tr('Die Lokalisierung erhält Dichte oder Normierung nicht zuverlässig.','The localisation does not reliably keep density or normalisation.'))
        wfn.Ca().np[:, :n] = localized; wfn.Cb().np[:, :n] = localized; coeff = localized; energy = np.full(n, np.nan)
    return dict(wfn=wfn, molecule=molecule, basis=wfn.basisset(), basis_name=basis_name, initial_basis=initial_basis, method=method,
                core_electrons=core_electrons, all_electrons=all_electrons, total=total, coeff=coeff, overlap=overlap, energy=energy,
                n=n, electrons=electrons, error=error, density_error=density_error, orbital_set=orbital_set, multiplicity=multiplicity,
                canonical=canonical)


def wavefunction(req, state):
    """The request's wavefunction, from `state` when this process has computed it already. quantum.py's key covers
    geometry, charge, basis, orbital set and (for the potential) its settings."""
    key = req['key']
    if key in state:
        state.move_to_end(key)
        return state[key]
    found = scf(req)
    state[key] = found
    while len(state) > KEEP:
        state.popitem(last=False)
    return found


def manifest(req, s):
    coeff, overlap, n, orbital_set, molecule, basis = s['coeff'], s['overlap'], s['n'], s['orbital_set'], s['molecule'], s['basis']
    canonical = orbital_set == 'canonical'
    energies = [float(e) * 27.211386245988 if canonical else None for e in s['energy']]
    from orbital_atoms import analyze
    atoms = analyze(basis, molecule, coeff, overlap, np.asarray(s['wfn'].Fa()), energies, n, req.get('bonds', []), s.get('canonical'))
    rows = [dict(index=i, energyHartree=float(e) if canonical else None, energyEV=energies[i],
                 occupancy=2 if i < n else 0, label='HOMO' if i == n - 1 else 'LUMO' if i == n else 'MO ' + str(i + 1),
                 core=i in atoms['coreOrbitals'], diffuse=i in atoms['diffuse'], **atoms['orbitals'][i], atomWeights=atoms['atomWeights'][i], atomShares=atoms['atomShares'][i],
                 **({'pair': atoms['pairs'][i]} if i < len(atoms['pairs']) else {})) for i, e in enumerate(s['energy'])]
    method = s['method']
    return dict(bondOrbitals=atoms['bondOrbitals'], coreOrbitals=len(atoms['coreOrbitals']), plane=atoms['plane'], method=method + ' · Psi4 ' + psi4.__version__, basis=s['basis_name'], orbitalSet=orbital_set, localizationDensityError=s['density_error'],
                converged=True, geometryKey=req['key'], totalEnergyHartree=float(s['total']), electrons=s['electrons'], homo=n - 1 if orbital_set == 'canonical' else -1,
                orbitals=rows, orthonormalityError=s['error'],
                note=(tr('Pipek–Mezey-Lokalisierung der besetzten RHF-Orbitale; Gesamt-Elektronendichte unverändert. Lokalisierte Orbitale haben keine kanonischen HOMO-/LUMO-Eigenenergien. ','Pipek–Mezey localisation of the occupied RHF orbitals; total electron density unchanged. Localised orbitals have no canonical HOMO/LUMO energies. ') if orbital_set == 'localized' else tr('Kanonische RHF-Orbitale an der angezeigten Geometrie. ','Canonical RHF orbitals at the displayed geometry. '))
                + method + tr('; keine HF-Geometrieoptimierung. Atomanteile sind eine basisabhängige Löwdin-Zerlegung, keine eindeutige Bindungszuweisung.','; no HF geometry optimisation. Atom contributions are a basis-dependent Löwdin decomposition, not a unique bond assignment.'),
                basisRemark=basis_remark(s, req['charge']), automaticBasisChanged=s['basis_name'] != s['initial_basis'])


def basis_remark(s, charge):
    """What the basis means for reading the orbitals (shown with them)."""
    if s['basis_name'] == 'sto-3g':
        return (tr('Minimalbasis STO-3G','Minimal basis STO-3G') + (tr(' (6-31G(d) wäre für diese Struktur zu groß)',' (6-31G(d) would be too large for this structure)') if s['initial_basis'] != 'sto-3g' else '')
                + tr(': Orbitalformen qualitativ richtig, Energien der unbesetzten Orbitale deutlich zu hoch.',': orbital shapes qualitatively right, energies of the unoccupied orbitals clearly too high.'))
    if charge < 0 and s['basis_name'] in ('6-31g(d)', 'def2-svp'):
        return tr('Ohne diffuse Funktionen: Formen der Valenzorbitale wie im Lehrbuch, Orbitalenergien des Anions zu hoch.','Without diffuse functions: valence orbital shapes as in the textbook, orbital energies of the anion too high.')
    if s['basis_name'] in ('def2-svpd', '6-31+g(d)'):
        return tr('Mit diffusen Funktionen: als „diffus“ markierte leere Orbitale beschreiben ein kaum gebundenes Elektron, nicht π* oder σ*.','With diffuse functions: empty orbitals marked “diffuse” describe a barely bound electron, not π* or σ*.')
    return ''


def potential(req, s):
    # Surface accuracy needs resolution at the outer density boundary, not a huge uniform near-nuclear quadrature.
    # Normalize the underlying wavefunction analytically; report the coarse grid integral separately.
    from potential_scale import LEVELS, surface_band, surface_statistics
    wfn, method, electrons = s['wfn'], s['method'], s['electrons']
    coordinates = np.array([[a[k] for k in ('x', 'y', 'z')] for a in req['atoms']])
    extent = np.ptp(coordinates, axis=0) / .529177210903
    density = pathlib.Path.cwd() / 'Dt.cube'
    for padding in (6., 9., 13.):
        grid_spacing = .22
        while np.prod(np.ceil((extent + 2 * padding) / grid_spacing) + 2) > ESP_GRID_TARGET: grid_spacing += .01
        density.unlink(missing_ok=True)
        psi4.set_options({'cubeprop_tasks': ['DENSITY'], 'cubic_grid_spacing': [grid_spacing] * 3, 'cubic_grid_overage': [padding] * 3})
        psi4.cubeprop(wfn)
        density_text = density.read_text(encoding='utf-8'); lines = density_text.splitlines()
        atom_count = abs(int(lines[2].split()[0]))
        origin = np.array([float(x) for x in lines[2].split()[1:4]])
        shape = tuple(abs(int(lines[i].split()[0])) for i in (3, 4, 5))
        vectors = np.array([[float(x) for x in lines[i].split()[1:4]] for i in (3, 4, 5)])
        rho = np.fromstring(' '.join(lines[6 + atom_count:]), sep=' ')
        if rho.size != math.prod(shape) or not np.isfinite(rho).all(): raise ValueError(tr('Das berechnete Dichtegitter ist unvollständig.','The calculated density grid is incomplete.'))
        if rho.size > ESP_GRID_MAX: continue
        grid = rho.reshape(shape)
        boundary_max = float(max(np.max(grid[0]), np.max(grid[-1]), np.max(grid[:, 0]), np.max(grid[:, -1]), np.max(grid[:, :, 0]), np.max(grid[:, :, -1])))
        if boundary_max < LEVELS[0] * .65: break
    else: raise ValueError(tr('Die Dichtefläche passt auch mit erweitertem Rand nicht vollständig auf das lokale Gitter.','The density surface does not fit completely on the local grid, even with an enlarged margin.'))
    band = surface_band(grid)
    points = (np.column_stack(np.nonzero(band)) @ vectors + origin) * .529177210903
    calc = psi4.core.ESPPropCalc(wfn)
    def esp(points):
        return np.asarray(calc.compute_esp_over_grid_in_memory(psi4.core.Matrix.from_array(points)))
    samples = np.concatenate([esp(points[i:i + 12000]) for i in range(0, len(points), 12000)]) if len(points) else np.empty(0)
    far_points = coordinates.mean(axis=0) + np.eye(3) * 100.; far_values = esp(far_points)
    if not np.isfinite(samples).all() or not np.isfinite(far_values).all(): raise ValueError(tr('Das Potential enthält nicht endliche Werte.','The potential contains non-finite values.'))
    # Values beyond the surface band are outside the supported rendering domain.
    potential_grid = np.full(shape, np.nan)
    potential_grid[band] = samples
    ranges = {format(level, '.4f'): surface_statistics(grid, potential_grid, level) for level in LEVELS}
    values = np.nan_to_num(potential_grid.ravel())
    potential_text = f'Electrostatic potential near density contours\n{method}, Hartree/e\n' + '\n'.join(lines[2:6 + atom_count]) + '\n' + '\n'.join(' '.join('0' if v == 0 else f'{v:.7E}' for v in values[i:i + 6]) for i in range(0, len(values), 6)) + '\n'
    grid_integrated = float(np.sum(rho) * abs(np.linalg.det(vectors)))
    integrated = float(np.trace((np.asarray(wfn.Da()) + np.asarray(wfn.Db())) @ s['overlap']))
    if abs(integrated - electrons) > 1e-5: raise ValueError(tr('Die analytische Elektronenzahl der Wellenfunktion stimmt nicht.','The analytical electron count of the wave function is wrong.'))
    return dict(surfaceStatisticsByLevel=ranges, surfaceStatistics=ranges['0.0020'], potentialCube=potential_text, densityCube=density_text, geometryKey=req['key'],
                method=method + ' · Psi4 ' + psi4.__version__, basis=s['basis_name'], automaticBasisChanged=s['basis_name'] != s['initial_basis'], multiplicity=s['multiplicity'],
                potentialMethod=tr('Direkte Ein-Elektronen-Integrale nahe der Dichtefläche','Direct one-electron integrals near the density surface'), converged=True, electrons=electrons, charge=req['charge'],
                farField=dict(distanceAngstrom=100, points=far_points.tolist(), potential=far_values.tolist(), monopoleExpectation=req['charge'] * .529177210903 / 100),
                integratedElectrons=integrated, gridIntegratedElectrons=grid_integrated, gridSpacingBohr=grid_spacing, gridPoints=int(rho.size), evaluatedPoints=int(samples.size),
                boundaryDensityMax=boundary_max, electronCheck=tr('Analytische Dichtematrix mit AO-Überlappung','Analytical density matrix with AO overlap'), totalEnergyHartree=float(s['total']), units='Hartree / e',
                densityUnits='e / bohr³', densityIsovalue=LEVELS[0], colorRange=[-.05, .05],
                note=tr(f'Elektrostatisches Gesamtpotential aus Elektronendichte und Kernen. {method} an der dargestellten Konformergeometrie ist eine qualitative Näherung.', f'Total electrostatic potential from electron density and nuclei. {method} at the displayed conformer geometry is a qualitative approximation.'))


def surface(req, s):
    index = req.get('index')
    if not isinstance(index, int) or index < 0 or index >= len(s['energy']): raise ValueError(tr('Ungültiger Orbitalindex.','Invalid orbital index.'))
    extent = np.ptp(np.array([[a[k] for k in ('x', 'y', 'z')] for a in req['atoms']]), axis=0) / .529177210903 + 12.
    spacing = .16
    while np.prod(np.ceil(extent / spacing) + 2) > MO_GRID_TARGET: spacing += .01
    psi4.set_options({'cubeprop_tasks': ['ORBITALS'], 'cubeprop_orbitals': [index + 1], 'cubic_grid_spacing': [spacing] * 3, 'cubic_grid_overage': [6., 6., 6.]})
    psi4.cubeprop(s['wfn'])
    cubes = list(pathlib.Path.cwd().glob('Psi_a_' + str(index + 1) + '*.cube')) or list(pathlib.Path.cwd().glob('Psi*' + str(index + 1) + '*.cube'))
    if not cubes: raise ValueError(tr('Das berechnete MO-Gitter fehlt.','The calculated MO grid is missing.'))
    from orbital_grid import inspect_cube
    cube = cubes[0].read_text(encoding='utf-8'); diagnostics = inspect_cube(cube)
    return dict(index=index, cube=cube, geometryKey=req['key'], isovalue=float(req['isovalue']), method=s['method'] + ' · Psi4', basis=s['basis_name'],
                orbitalSet=s['orbital_set'], converged=True, gridSpacingBohr=spacing, **diagnostics)


def run(req, state):
    """One request (action manifest, surface or potential); `state` keeps wavefunctions between requests."""
    s = wavefunction(req, state)
    result = manifest(req, s) if req['action'] == 'manifest' else potential(req, s) if req['action'] == 'potential' else surface(req, s)
    nbf = s['basis'].nbf(); core_electrons = s['core_electrons']
    result.update(coreElectrons=core_electrons, totalElectrons=s['all_electrons'], basisFunctions=nbf, scfType='density-fitted' if nbf > 120 else 'direct-integrals',
                  basisNote=(tr('SCF mit Dichteanpassung (RI/DF). ','SCF with density fitting (RI/DF). ') if nbf > 120 else '') + (tr(f'{core_electrons} innere Elektronen werden durch das zur Basis gehörende effektive Kernpotential ersetzt; dargestellt sind die explizit berechneten Orbitale und die zugehörige Dichte.', f'{core_electrons} inner electrons are replaced by the effective core potential belonging to the basis; shown are the explicitly calculated orbitals and their density.') if core_electrons else tr('Alle Elektronen werden explizit berechnet.','All electrons are calculated explicitly.')))
    return result
