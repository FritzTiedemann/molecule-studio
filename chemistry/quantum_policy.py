"""Basis coverage is read from the shipped data, not a periodic-table cutoff."""
import re
from i18n import tr
from functools import lru_cache
from runtime_support import QUANTUM_DEPS

LABELS={'sto-3g':'STO-3G','6-31g(d)':'6-31G(d)','6-31+g(d)':'6-31+G(d)','def2-svp':'def2-SVP','def2-svpd':'def2-SVPD'}
MAX_ATOMS=96
MAX_BASIS=256
MAX_POTENTIAL_BASIS=384

@lru_cache(maxsize=8)
def elements(basis):
    # Psi4 stores the Pople star spelling using _st_.
    name={'6-31g(d)':'6-31g_d_','6-31+g(d)':'6-31pg_d_'}.get(basis,basis)
    paths=[QUANTUM_DEPS/'Library/share/psi4/basis'/f'{name}.gbs']
    if basis=='6-31g(d)':paths+=[QUANTUM_DEPS/'Library/share/psi4/basis/6-31gs.gbs']
    file=next((p for p in paths if p.exists()),None)
    if file is None:raise ValueError(tr('Die Basisdatei fehlt: ','The basis file is missing: ')+basis)
    return frozenset(re.findall(r'^\s*([A-Z][a-z]?)\s+0\s*$',file.read_text(encoding='utf-8'),re.M))

def choose(atoms,charge,requested='auto',action='manifest'):
    if requested not in ('auto',*LABELS):raise ValueError(tr('Unbekannte Quantenchemie-Basis.','Unknown quantum chemistry basis.'))
    symbols={a['element'] for a in atoms}
    if requested=='auto' and action!='potential' and symbols<=elements('6-31g(d)'):
        # Orbitals (5.6.3): split valence with polarisation. STO-3G gave the right shapes but empty orbitals far too high
        # (butadiene LUMO +6.6 instead of +3.5 eV); caffeine takes 4.6 s instead of 1.9 s. Also for anions: diffuse
        # functions turn their lowest empty orbitals into Rydberg-like clouds (acetate in def2-SVPD: LUMO to LUMO+8)
        # instead of π*. Larger molecules fall back to STO-3G (orbital_fallback).
        basis='6-31g(d)'
    elif requested=='auto':
        # The surface potential: diffuse functions matter for anions. def2 covers heavy atoms with ECPs. 6-31G(d)
        # would take three times as long (caffeine 35 s instead of 13 s).
        light={'H','He','Li','Be','B','C','N','O','F','Ne','Na','Mg','Al','Si','P','S','Cl','Ar'}
        basis='def2-svpd' if charge<0 else 'sto-3g' if symbols<=light and symbols<=elements('sto-3g') else 'def2-svp'
    else:basis=requested
    missing=sorted(symbols-elements(basis))
    if missing:raise ValueError(tr(f'{LABELS[basis]} enthält keine Basis für ', f'{LABELS[basis]} contains no basis for ')+', '.join(missing)+tr('. Automatisch oder def2-SVP wählen; für nicht abgedeckte Elemente ist eine gesonderte Fachrechnung nötig.','. Choose automatic or def2-SVP; elements not covered need a separate specialist calculation.'))
    return basis

def potential_alternative(atoms,charge,basis):
    if charge<0 and basis=='def2-svpd' and {a['element'] for a in atoms}<=elements('6-31+g(d)'):
        return '6-31+g(d)'
    return None

def orbital_fallback(atoms,basis,requested):
    """The minimal basis an automatic orbital calculation falls back to when 6-31G(d) exceeds MAX_BASIS."""
    if requested=='auto' and basis=='6-31g(d)' and {a['element'] for a in atoms}<=elements('sto-3g'):
        return 'sto-3g'
    return None
