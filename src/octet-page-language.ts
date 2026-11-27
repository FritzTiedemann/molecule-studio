// Text the drawing editor writes onto the page (Octet 1.1.2): an experiment page's details and headings
// (octet/src/experiment.ts) and the risk assessment (octet/src/riskassess.ts). In German the page is written in German.
// The editor reads an experiment page's details back by their names, so it knows both languages' names
// (pageNameVariants). A text a user typed is kept as typed.
import { appLanguage } from './app-language';

const german: Record<string, string> = {
  // Experiment page: its details (experiment.ts FIELDS and PROPERTIES) and headings.
  Title: 'Titel',
  'Exp. number': 'Versuchsnr.',
  Date: 'Datum',
  Notebook: 'Laborjournal',
  Project: 'Projekt',
  Author: 'Autor',
  Temperature: 'Temperatur',
  Time: 'Zeit',
  Pressure: 'Druck',
  Solvent: 'Lösungsmittel',
  Atmosphere: 'Atmosphäre',
  Keywords: 'Schlagwörter',
  'Reaction scheme': 'Reaktionsschema',
  Procedure: 'Durchführung',
  // Risk assessment.
  'Risk assessment': 'Gefährdungsbeurteilung',
  Substance: 'Stoff',
  Formula: 'Formel',
  'CAS number': 'CAS-Nummer',
  Hazards: 'Gefahren',
  'Exposure route': 'Aufnahmeweg',
  'Significant chemical hazards': 'Erhebliche chemische Gefahren',
  'Category 1 or 2 carcinogen, mutagen or reproductive toxin, or respiratory or skin sensitiser (H317, H334, H340, H341, H350, H351, H360, H361, H362)':
    'Karzinogen, mutagen oder reproduktionstoxisch der Kategorie 1 oder 2, oder sensibilisierend für Atemwege oder Haut (H317, H334, H340, H341, H350, H351, H360, H361, H362)',
  'Found: ': 'Gefunden: ',
  Yes: 'Ja',
  'Not classified': 'Nicht eingestuft',
  'Safety and risk': 'Sicherheit und Risiko',
  'Fire or explosion risk': 'Brand- oder Explosionsgefahr',
  'Thermal runaway or gas release': 'Durchgehende Reaktion oder Gasentwicklung',
  'Malodorous substances': 'Geruchsintensive Stoffe',
  Prevention: 'Vermeidung',
  Control: 'Beherrschung',
  Containment: 'Einschluss',
  'Additional safety implications': 'Weitere Sicherheitsaspekte',
  'Control measures': 'Schutzmaßnahmen',
  'Fume cupboard': 'Abzug',
  'Powder cabinet': 'Pulverwaage-Abzug',
  'Glovebox or isolator': 'Glovebox oder Isolator',
  'Local exhaust ventilation': 'Punktabsaugung',
  'Lab coat': 'Laborkittel',
  'Eye protection': 'Schutzbrille',
  Gloves: 'Handschuhe',
  'Gas monitoring': 'Gaswarnanlage',
  'Glove type': 'Handschuhart',
  'Additional controls and special procedures': 'Weitere Schutzmaßnahmen und besondere Verfahren',
  'Waste disposal': 'Entsorgung',
  Chlorinated: 'Halogenhaltig',
  'Non-chlorinated': 'Halogenfrei',
  'Waste store': 'Abfalllager',
  'Aqueous (non-hazardous)': 'Wässrig (ungefährlich)',
  Other: 'Sonstiges',
  'Emergency procedures': 'Verhalten im Notfall',
  'Fire extinguisher': 'Feuerlöscher',
  'Dry powder': 'Pulverlöscher',
  'L2 D-metal': 'Metallbrandlöscher (Klasse D)',
  'Spill kit': 'Bindemittel-Set',
  'Evacuate area': 'Bereich räumen',
  'Wash down area': 'Bereich abspülen',
  'Who might be exposed': 'Wer betroffen sein kann',
  'Emergency treatment': 'Erste Hilfe',
  'Skin, eyes or mouth: ': 'Haut, Augen oder Mund: ',
  'flush the area with a large quantity of water. Tell a first aider.':
    'mit viel Wasser spülen. Ersthelfer informieren.',
  'Breathed in: ': 'Eingeatmet: ',
  'move to fresh air. Tell a first aider.': 'an die frische Luft gehen. Ersthelfer informieren.',
  'Swallowed: ': 'Verschluckt: ',
  'tell a first aider. Get the name of the substance and get medical help immediately.':
    'Ersthelfer informieren. Den Namen des Stoffs bereithalten und sofort ärztliche Hilfe holen.',
  'Unconscious: ': 'Bewusstlos: ',
  'tell a first aider immediately and call an ambulance.': 'sofort Ersthelfer informieren und Rettungsdienst rufen.',
  'Read and understood': 'Gelesen und verstanden',
  'Special procedures': 'Besondere Verfahren',
  Signatures: 'Unterschriften',
  Assessor: 'Beurteilt von',
  'Co-signatory': 'Mitunterzeichnet von',
};

/** A text the editor writes onto the page, in the program's language. */
export function pageText(text: string): string {
  return appLanguage() === 'en' ? text : (german[text] ?? text);
}

/** A detail's name in either language, so a page written in German or English reads back. */
export function pageNameVariants(text: string): string[] {
  return german[text] ? [text, german[text]] : [text];
}
