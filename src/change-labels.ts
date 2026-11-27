// Names of edit steps ("Rückgängig: Molekül hinzufügen") in the interface language. The steps are recorded in German
// (store.change('…')) and kept in the undo list; this table shows them in English. A new step name belongs here too.
import { appLanguage } from './app-language';

const english: Record<string, string> = {
  Atomnummern: 'Atom numbers',
  'Berechnete Partialladungen anzeigen': 'Show calculated partial charges',
  'Bindungswinkel fixieren': 'Fix bond angle',
  'Bindungswinkel freigeben': 'Release bond angle',
  'Geometrieschutz ändern': 'Change geometry protection',
  'Geprüften Ladungsvorschlag übernehmen': 'Apply checked charge suggestion',
  'Gruppe auflösen': 'Ungroup',
  'Katalysezyklus speichern': 'Save catalytic cycle',
  'Kurzgruppe einklappen': 'Collapse abbreviation',
  'Kurzgruppen aufklappen': 'Expand abbreviations',
  'Linksbündig ausrichten': 'Align left',
  'Nach hinten': 'Send to back',
  'Nach vorne': 'Bring to front',
  'Oben ausrichten': 'Align top',
  'Objekte gruppieren': 'Group objects',
  'Partialladung beschriften': 'Label partial charge',
  'Partialladungen einblenden': 'Show partial charges',
  'Partialladungen löschen': 'Delete partial charges',
  Partialladungsdarstellung: 'Partial charge display',
  'Projektion übernehmen': 'Apply projection',
  'Schema-Layout einsetzen': 'Insert scheme layout',
  'SDF importieren': 'Import SDF',
  'SMILES-Datei importieren': 'Import SMILES file',
  'Winkel ändern': 'Change angle',
  'Zyklus und Elementarschritte speichern': 'Save cycle and elementary steps',
  'Atomzuordnung löschen': 'Delete atom mapping',
  'Atomzuordnung übernehmen': 'Apply atom mapping',
  'Beispiel einsetzen': 'Insert example',
  'Bestätigten Namen übernehmen': 'Apply confirmed name',
  'Einstellung ändern': 'Change setting',
  'Fixierte Winkel anzeigen': 'Show fixed angles',
  'Mengenangabe ändern': 'Change amount',
  'Messdaten ändern': 'Change measured data',
  'Molekül hinzufügen': 'Add molecule',
  'Molekül löschen': 'Delete molecule',
  'Molekülkopie einsetzen': 'Insert molecule copy',
  'Ordner auflösen': 'Dissolve folder',
  'Ordner hinzufügen': 'Add folder',
  'Ordner umbenennen': 'Rename folder',
  'Ordner und Zeichnungen löschen': 'Delete folder and drawings',
  'Prüfmarkierungen umschalten': 'Toggle check marks',
  'Reaktion importieren': 'Import reaction',
  'Reaktionsrolle ändern': 'Change reaction role',
  'Reaktionszeichnung importieren': 'Import reaction drawing',
  'Schema hinzufügen': 'Add scheme',
  'Schema löschen': 'Delete scheme',
  'Schema ändern': 'Change scheme',
  'Stoff zur Zeichnung hinzufügen': 'Add substance to drawing',
  'Struktur benennen': 'Name structure',
  Strukturen: 'Structures',
  'Stöchiometrie ändern': 'Change stoichiometry',
  'Text bearbeiten': 'Edit text',
  'Zeichenfläche daneben umschalten': 'Toggle canvas alongside',
  'Zeichnung aus Ordner nehmen': 'Take drawing out of folder',
  'Zeichnung bearbeiten': 'Edit drawing',
  'Zeichnung bei Partialladungen anzeigen': 'Show drawing with partial charges',
  'Zeichnung daneben anzeigen': 'Show drawing alongside',
  'Zeichnung daneben umschalten': 'Toggle drawing alongside',
  'Zeichnung in Ordner verschieben': 'Move drawing to folder',
  'Zeichnung umbenennen': 'Rename drawing',
  'Zeichnungsdaten übernehmen': 'Apply drawing data',
};

// Names the program gives new projects, drawings and folders. As long as nobody renamed them they follow the interface
// language (switching in Settings); a name typed by the user is shown exactly as typed.
const DEFAULT_NAMES: [string, string][] = [
  ['Neues Projekt', 'New project'],
  ['Neues Molekül', 'New molecule'],
  ['Neues Schema', 'New scheme'],
  ['Neuer Ordner', 'New folder'],
  ['Mein Chemieprojekt', 'My chemistry project'],
];

/** A project, drawing or folder name for display: untouched default names in the interface language. */
export function shownName(name: string | undefined): string {
  if (!name) return name ?? '';
  const match = /^(.*?)( \d+)?$/.exec(name)!;
  const pair = DEFAULT_NAMES.find(([de, en]) => match[1] === de || match[1] === en);
  return pair ? (appLanguage() === 'en' ? pair[1] : pair[0]) + (match[2] || '') : name;
}

/** An edit step's name in the interface language. */
export function changeLabel(name: string): string {
  return appLanguage() === 'en' ? (english[name] ?? name) : name;
}

/** The status line after undo/redo ("Rückgängig: …", "Wiederholt: …") in the interface language. */
export function undoStatus(text: string): string | undefined {
  const match = /^(Rückgängig|Wiederholt): (.*)$/s.exec(text);
  if (!match || appLanguage() !== 'en') return undefined;
  return (match[1] === 'Rückgängig' ? 'Undone: ' : 'Redone: ') + changeLabel(match[2]);
}
