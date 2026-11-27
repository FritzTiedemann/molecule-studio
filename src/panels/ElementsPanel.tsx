// Elemente: the periodic table for choosing the element of the next atom.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { appLanguage, label as ui } from '../app-language';
import { useEffect, useState } from 'react';
import { chem } from '../core';
import type { PanelProps } from './shared';

const periodicRows = [
  ['H', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'He'],
  ['Li', 'Be', '', '', '', '', '', '', '', '', '', '', 'B', 'C', 'N', 'O', 'F', 'Ne'],
  ['Na', 'Mg', '', '', '', '', '', '', '', '', '', '', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar'],
  ['K', 'Ca', 'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn', 'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr'],
  ['Rb', 'Sr', 'Y', 'Zr', 'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn', 'Sb', 'Te', 'I', 'Xe'],
  ['Cs', 'Ba', 'La', 'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg', 'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn'],
  ['Fr', 'Ra', 'Ac', 'Rf', 'Db', 'Sg', 'Bh', 'Hs', 'Mt', 'Ds', 'Rg', 'Cn', 'Nh', 'Fl', 'Mc', 'Lv', 'Ts', 'Og'],
  ['', '', 'Ce', 'Pr', 'Nd', 'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb', 'Lu', '', ''],
  ['', '', 'Th', 'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm', 'Md', 'No', 'Lr', '', ''],
];

/** German element names (IUPAC spelling as in German textbooks: Silicium, Iod, Bismut). The chemistry engine names them in English. */
const GERMAN_NAMES: Record<string, string> = {
  H: 'Wasserstoff',
  He: 'Helium',
  Li: 'Lithium',
  Be: 'Beryllium',
  B: 'Bor',
  C: 'Kohlenstoff',
  N: 'Stickstoff',
  O: 'Sauerstoff',
  F: 'Fluor',
  Ne: 'Neon',
  Na: 'Natrium',
  Mg: 'Magnesium',
  Al: 'Aluminium',
  Si: 'Silicium',
  P: 'Phosphor',
  S: 'Schwefel',
  Cl: 'Chlor',
  Ar: 'Argon',
  K: 'Kalium',
  Ca: 'Calcium',
  Sc: 'Scandium',
  Ti: 'Titan',
  V: 'Vanadium',
  Cr: 'Chrom',
  Mn: 'Mangan',
  Fe: 'Eisen',
  Co: 'Cobalt',
  Ni: 'Nickel',
  Cu: 'Kupfer',
  Zn: 'Zink',
  Ga: 'Gallium',
  Ge: 'Germanium',
  As: 'Arsen',
  Se: 'Selen',
  Br: 'Brom',
  Kr: 'Krypton',
  Rb: 'Rubidium',
  Sr: 'Strontium',
  Y: 'Yttrium',
  Zr: 'Zirconium',
  Nb: 'Niob',
  Mo: 'Molybdän',
  Tc: 'Technetium',
  Ru: 'Ruthenium',
  Rh: 'Rhodium',
  Pd: 'Palladium',
  Ag: 'Silber',
  Cd: 'Cadmium',
  In: 'Indium',
  Sn: 'Zinn',
  Sb: 'Antimon',
  Te: 'Tellur',
  I: 'Iod',
  Xe: 'Xenon',
  Cs: 'Caesium',
  Ba: 'Barium',
  La: 'Lanthan',
  Ce: 'Cer',
  Pr: 'Praseodym',
  Nd: 'Neodym',
  Pm: 'Promethium',
  Sm: 'Samarium',
  Eu: 'Europium',
  Gd: 'Gadolinium',
  Tb: 'Terbium',
  Dy: 'Dysprosium',
  Ho: 'Holmium',
  Er: 'Erbium',
  Tm: 'Thulium',
  Yb: 'Ytterbium',
  Lu: 'Lutetium',
  Hf: 'Hafnium',
  Ta: 'Tantal',
  W: 'Wolfram',
  Re: 'Rhenium',
  Os: 'Osmium',
  Ir: 'Iridium',
  Pt: 'Platin',
  Au: 'Gold',
  Hg: 'Quecksilber',
  Tl: 'Thallium',
  Pb: 'Blei',
  Bi: 'Bismut',
  Po: 'Polonium',
  At: 'Astat',
  Rn: 'Radon',
  Fr: 'Francium',
  Ra: 'Radium',
  Ac: 'Actinium',
  Th: 'Thorium',
  Pa: 'Protactinium',
  U: 'Uran',
  Np: 'Neptunium',
  Pu: 'Plutonium',
  Am: 'Americium',
  Cm: 'Curium',
  Bk: 'Berkelium',
  Cf: 'Californium',
  Es: 'Einsteinium',
  Fm: 'Fermium',
  Md: 'Mendelevium',
  No: 'Nobelium',
  Lr: 'Lawrencium',
  Rf: 'Rutherfordium',
  Db: 'Dubnium',
  Sg: 'Seaborgium',
  Bh: 'Bohrium',
  Hs: 'Hassium',
  Mt: 'Meitnerium',
  Ds: 'Darmstadtium',
  Rg: 'Roentgenium',
  Cn: 'Copernicium',
  Nh: 'Nihonium',
  Fl: 'Flerovium',
  Mc: 'Moscovium',
  Lv: 'Livermorium',
  Ts: 'Tenness',
  Og: 'Oganesson',
};

export function ElementsPanel(p: PanelProps) {
  const [query, setQuery] = useState(''),
    [elements, setElements] = useState<any[]>([]);
  useEffect(() => {
    chem('periodicTable').then(setElements).catch(p.onError);
  }, []);
  return (
    <>
      <input
        aria-label={ui('Element suchen', 'Find an element')}
        placeholder={ui('Symbol, Name oder Ordnungszahl …', 'Symbol, name or atomic number…')}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      <p className="hint">
        {ui(
          'Element anklicken oder in die Zeichnung ziehen. Auf einem Atom wird es ersetzt, im äußeren Bereich wird es mit einer Einfachbindung verbunden. Esc beendet die Elementwahl.',
          'Click an element or drag it into the drawing. On an atom it replaces the atom; elsewhere it is joined with a single bond. Esc ends the element choice.',
        )}
      </p>
      <div className="periodic-scroll">
        <div className="periodic-table">
          {periodicRows.flat().map((symbol, i) => {
            const element = elements.find(e => e.symbol === symbol);
            const name = (appLanguage() === 'en' ? element?.name : GERMAN_NAMES[symbol]) || element?.name || symbol;
            const match =
              !query ||
              // Found by symbol, German or English name, or atomic number.
              [symbol, GERMAN_NAMES[symbol], element?.name, String(element?.number)].some(v =>
                String(v).toLowerCase().includes(query.toLowerCase()),
              );
            return symbol ? (
              <button
                key={i}
                className={match ? '' : 'dim'}
                draggable
                onDragStart={e => {
                  e.dataTransfer.setData('application/x-molstudio-element', symbol);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                aria-label={'Element ' + symbol}
                title={name}
                onClick={() => {
                  p.octet?.current?.element(symbol);
                }}
              >
                <small>{element?.number}</small>
                <b>{symbol}</b>
              </button>
            ) : (
              <span key={i} />
            );
          })}
        </div>
      </div>
    </>
  );
}
