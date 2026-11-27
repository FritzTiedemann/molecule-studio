// The bar over the drawing while a tool started from a menu is in hand (Analyse → Mehr: mass spectrum and
// fragmentation; Reaktion → Mehr: synthesis and retrosynthesis; Reaktion → Atomzuordnung: mapping by hand).
// The palette holds drawing tools only, so this bar says what to do and ends the tool ("Fertig").
// The editor reports the tool in hand as DrawingView.mode (octet/src/Editor.tsx).
import { label as t } from '../app-language';

/** Title and instruction for each tool: [German title, English title, German text, English text]. */
const MODE_TEXT: Record<string, [string, string, string, string]> = {
  massspec: [
    'Massenspektrum',
    'Mass spectrum',
    'Ziehe eine Linie quer durch die Bindungen, an denen das Molekül zerfällt; Fragmente, m/z und Isotopenmuster erscheinen daneben.',
    'Draw a line across the bonds where the molecule breaks; fragments, m/z and isotope pattern appear alongside.',
  ],
  fragment: [
    'Massenfragmentierung',
    'Mass fragmentation',
    'Ziehe eine Linie quer durch eine Bindung; die Fragmentmassen werden in die Zeichnung geschrieben.',
    'Draw a line across a bond; the fragment masses are written on the drawing.',
  ],
  map: [
    'Atomzuordnung von Hand',
    'Atom mapping by hand',
    'Ziehe von einem Atom der Edukte zum passenden Atom der Produkte; beide bekommen dieselbe Nummer.',
    'Drag from a reactant atom to the matching product atom; both get the same number.',
  ],
  synthesis: [
    'Synthese',
    'Synthesis',
    'Ziehe eine Linie durch die Bindungen, die bei der Synthese entstehen; die Bruchstücke werden als Edukte davor gesetzt.',
    'Draw a line through the bonds the synthesis forms; the pieces are placed before it as reactants.',
  ],
  retro: [
    'Retrosynthese',
    'Retrosynthesis',
    'Ziehe eine Linie durch die Bindungen, die getrennt werden sollen; die Vorstufen erscheinen hinter einem Retrosynthesepfeil.',
    'Draw a line through the bonds to disconnect; the precursors appear after a retrosynthesis arrow.',
  ],
};

export function DrawingModeBar({ mode, onDone }: { mode?: string; onDone: () => void }) {
  if (!mode) return null;
  const text = MODE_TEXT[mode];
  return (
    <div className="drawing-mode-bar" role="status">
      <b>{text ? t(text[0], text[1]) : mode}</b>
      <span>{text ? t(text[2], text[3]) : ''}</span>
      <button onClick={onDone}>{t('Fertig', 'Done')}</button>
    </div>
  );
}
