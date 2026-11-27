// Text of the structure field in the status bar: formula, molar mass and check state of the open drawing.
import type { Graph } from './types';

type Translate = (de: string, en: string) => string;

const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';
/** C9H8O4 → C₉H₈O₄ (charges such as 2+ stay on the line). */
export function formulaText(formula: string) {
  return formula.replace(
    /([A-Za-z\)\]])(\d+)/g,
    (_m, head: string, digits: string) => head + [...digits].map(d => SUBSCRIPT[Number(d)]).join(''),
  );
}

/** scheme: number of structures when a reaction scheme is open. */
export function structureStatus(
  validation: any,
  graph: Graph | undefined,
  language: 'de' | 'en',
  t: Translate,
  scheme?: { structures: number },
) {
  if (!graph && scheme)
    return scheme.structures
      ? t('Reaktionsschema · ', 'Reaction scheme · ') +
          scheme.structures +
          t(
            scheme.structures === 1 ? ' Struktur' : ' Strukturen',
            scheme.structures === 1 ? ' structure' : ' structures',
          )
      : t('Leeres Reaktionsschema', 'Empty reaction scheme');
  if (!graph) return '';
  if (!graph.atoms.length) return t('Keine Struktur gezeichnet', 'No structure drawn');
  if (!validation) return t('Struktur wird geprüft …', 'Checking structure…');
  const parts: string[] = [];
  if (typeof validation.formula === 'string' && validation.formula) parts.push(formulaText(validation.formula));
  if (Number.isFinite(validation.mass))
    parts.push(
      new Intl.NumberFormat(language === 'en' ? 'en-GB' : 'de-DE', { maximumFractionDigits: 2 }).format(
        validation.mass,
      ) + ' g/mol',
    );
  const state = validation.formulaOnly
    ? t('Summenformel geprüft', 'Formula checked')
    : validation.valid
      ? validation.issues?.length
        ? t('Prüfung mit Hinweisen', 'Check with notices')
        : t('Formal geprüft ✓', 'Checked ✓')
      : t('Struktur unvollständig oder fehlerhaft', 'Structure incomplete or invalid');
  return [...parts, state].join(' · ');
}
