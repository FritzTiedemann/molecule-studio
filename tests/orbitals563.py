"""Orbital types and the atom selection (5.6.3, chemistry/orbital_atoms.py) against textbook MO diagrams, with a real
Psi4 calculation in the automatic orbital basis (6-31G(d)):
- ethene: HOMO π, LUMO π*;
- formaldehyde: HOMO n (the oxygen's lone pair, nonbonding at C=O), HOMO−1 π, LUMO π* – the n → π* transition;
- butadiene: ψ2 (HOMO) a bonding π orbital, bonding at C1–C2 and antibonding at C2–C3, ψ3 (LUMO) the other way round;
- HCN: the nitrogen's lone pair n, π/π* degenerate pairs; N2: 3σg is σ, not n;
- benzene: equivalent carbons get equal shares (degenerate orbitals as one set), the π orbitals are bonding at every
  ring bond and the π* antibonding; pyridine: n(N) among the π orbitals;
- CO2: πg n, πu π, 3σu σ; saturated molecules (ammonia, ethanol): σ, n, σ*;
- core orbitals are marked (one 1s per C, N, O);
- electron pairs (localized valence orbitals): formaldehyde's O has two lone pairs, the upper one mostly the HOMO;
  water two, ammonia one (HOMO), pyridine's N one (mostly the n orbital HOMO−2), carbon none;
- acetate in def2-SVPD (diffuse functions): its lowest empty orbitals are marked diffuse, not named σ*/π*.
Slow (a few seconds per molecule): run with check.cjs --release."""
import pathlib, sys, os, json
ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'chemistry'))
OUT = pathlib.Path(os.environ.get('STUDIO_QUANTUM_TEST_DIR', ROOT / '.test-data/orbitals563'))
(OUT / 'work').mkdir(parents=True, exist_ok=True)
os.environ.update(MOLECULE_STUDIO_CACHE=str(OUT / 'cache'), MOLECULE_STUDIO_WORK=str(OUT / 'work'), PYTHONDONTWRITEBYTECODE='1')
import chemistry as c


def calculate(smiles, basis='auto', localized=False):
    graph = c.run(dict(action='import', text=smiles))['graph']
    model = c.run(dict(action='conformer', graph=graph))
    manifest = c.run(dict(action='molecularOrbitals', model=model, basis=basis, orbitalSet='localized' if localized else 'canonical'))
    elements = [a['element'] for a in model['atoms']]
    return manifest, elements


def lone_pairs(manifest, atom):
    """The electron pairs (src/ElectronPairs.tsx) that are lone pairs at `atom`, lowest energy first."""
    return sorted((r['pair'] for r in manifest['orbitals'] if r.get('pair') and r['pair']['kind'] == 'n' and r['pair']['atoms'] == [atom]),
                  key=lambda p: p['fockEV'])


def main_orbital(manifest, pair):
    """The canonical MO a pair lies in most, relative to the HOMO (0 HOMO, −1 HOMO−1 …)."""
    return pair['canonical'][0]['indices'][-1] - (manifest['electrons'] // 2 - 1)


def name(manifest, k):
    """The type of the orbital k places above the HOMO (0: HOMO, 1: LUMO, −1: HOMO−1)."""
    return manifest['orbitals'][manifest['homo'] + k]['name']


def effect(manifest, a, b, k):
    """The effect of orbital HOMO+k at the bond between atoms a and b."""
    bond = next(x for x in manifest['bondOrbitals'] if {x['a'], x['b']} == {a, b})
    return next(r['effect'] for r in bond['rows'] if r['index'] == manifest['homo'] + k)


checks = []
def check(name, condition, detail=''):
    assert condition, name + ' ' + str(detail)
    checks.append(name)
    print('ok', name, flush=True)


m, el = calculate('C=C')
check('Ethen in 6-31G(d)', m['basis'] == '6-31g(d)', m['basis'])
check('Ethen: HOMO π, LUMO π*', (name(m, 0), name(m, 1)) == ('π', 'π*'), (name(m, 0), name(m, 1)))
check('Ethen: zwei 1s-Kernorbitale', m['coreOrbitals'] == 2 and m['orbitals'][0]['core'] and not m['orbitals'][2]['core'])

m, el = calculate('C=O')
check('Formaldehyd: HOMO n, HOMO−1 π, LUMO π*', (name(m, 0), name(m, -1), name(m, 1)) == ('n', 'π', 'π*'))
check('Formaldehyd: n an C=O nichtbindend', effect(m, 0, 1, 0) == 'nichtbindend', effect(m, 0, 1, 0))

m, el = calculate('C=CC=C')
check('Butadien: ψ2 bindendes π, ψ3 π*', (name(m, 0), m['orbitals'][m['homo']]['effect'], name(m, 1)) == ('π', 'bindend', 'π*'))
check('Butadien ψ2: C1–C2 bindend, C2–C3 antibindend', (effect(m, 0, 1, 0), effect(m, 1, 2, 0)) == ('bindend', 'antibindend'))
check('Butadien ψ3: C1–C2 antibindend, C2–C3 bindend', (effect(m, 0, 1, 1), effect(m, 1, 2, 1)) == ('antibindend', 'bindend'))

m, el = calculate('C#N')
check('HCN: n am N, π und π* je zweifach', [name(m, k) for k in (-2, -1, 0, 1, 2)] == ['n', 'π', 'π', 'π*', 'π*'])
m, el = calculate('N#N')
check('N2: 3σg ist σ, kein n; 2σu σ*', (name(m, -2), name(m, -3)) == ('σ', 'σ*'), (name(m, -2), name(m, -3)))
m, el = calculate('O=C=O')
check('CO2: HOMO n (πg), HOMO−2 π (πu), HOMO−4 σ (3σu), LUMO π*', [name(m, k) for k in (0, -2, -4, 1)] == ['n', 'π', 'σ', 'π*'],
      [name(m, k) for k in (0, -2, -4, 1)])
m, el = calculate('CCO')
check('Ethanol (gesättigt, nicht eben): HOMO n(O), sonst σ, LUMO σ*', name(m, 0) == 'n' and all(name(m, k) == 'σ' for k in (-1, -2, -3)) and name(m, 1) == 'σ*')

m, el = calculate('c1ccccc1')
carbons = [i for i, e in enumerate(el) if e == 'C']
homo = m['orbitals'][m['homo']]['atomShares']
check('Benzol: gleiche Anteile an allen C (entartetes HOMO)', max(homo[i] for i in carbons) - min(homo[i] for i in carbons) < .005, homo)
check('Benzol: HOMO π, LUMO π*', (name(m, 0), name(m, 1)) == ('π', 'π*'))
rings = [(b['a'], b['b']) for b in m['bondOrbitals'] if el[b['a']] == el[b['b']] == 'C']
check('Benzol: π an jeder Ringbindung bindend, π* antibindend', all(effect(m, a, b, 0) == 'bindend' and effect(m, a, b, 1) == 'antibindend' for a, b in rings))
m, el = calculate('c1ccncc1')
check('Pyridin: n(N) unter den besetzten Orbitalen', 'n' in [name(m, k) for k in (-3, -2, -1, 0)])
m, el = calculate('N')
check('Ammoniak: HOMO n, N–H-Orbitale σ', name(m, 0) == 'n' and name(m, -1) == 'σ')

m, el = calculate('CC(=O)[O-]', 'def2-svpd')
check('Acetat (def2-SVPD): tiefste leere Orbitale diffus', all(m['orbitals'][m['homo'] + k]['diffuse'] for k in (1, 2, 3)))
check('Acetat (def2-SVPD): Hinweis zur Basis', 'diffus' in m['basisRemark'])
m, el = calculate('CC(=O)[O-]')
check('Acetat automatisch ohne diffuse Funktionen, HOMO n', m['basis'] == '6-31g(d)' and not m['orbitals'][m['homo'] + 1]['diffuse'] and name(m, 0) == 'n')

# Electron pairs (localized valence orbitals): lone pairs per atom as in the Lewis structure, and the MOs they lie in.
m, el = calculate('C=O', localized=True)
o = el.index('O')
pairs = lone_pairs(m, o)
check('Formaldehyd: zwei freie Paare am O, das obere vor allem im HOMO',
      len(pairs) == 2 and main_orbital(m, pairs[1]) == 0 and pairs[1]['canonical'][0]['weight'] > .6, pairs)
check('Formaldehyd: am C kein freies Paar', not lone_pairs(m, el.index('C')))
m, el = calculate('O', localized=True)
check('Wasser: zwei freie Paare am O', len(lone_pairs(m, 0)) == 2)
m, el = calculate('N', localized=True)
pairs = lone_pairs(m, 0)
check('Ammoniak: ein freies Paar am N, vor allem im HOMO', len(pairs) == 1 and main_orbital(m, pairs[0]) == 0)
m, el = calculate('c1ccncc1', localized=True)
pairs = lone_pairs(m, el.index('N'))
check('Pyridin: ein freies Paar am N, vor allem im n-Orbital HOMO−2, Energie über −20 eV',
      len(pairs) == 1 and main_orbital(m, pairs[0]) == -2 and pairs[0]['fockEV'] > -20, pairs)

(OUT / 'report.json').write_text(json.dumps(checks, ensure_ascii=False, indent=2), encoding='utf-8')
