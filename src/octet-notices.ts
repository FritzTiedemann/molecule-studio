// German texts for the drawing editor's short notices (octet/src/Editor.tsx setNotice). Unknown texts stay as they are.
import { appLanguage } from './app-language';

const notices: Record<string, string> = {
  'Abs flags are hidden in Settings > Drawing.': 'Abs-Kennzeichen sind unter Einstellungen > Zeichnen ausgeblendet.',
  'Copied.': 'Kopiert.',
  'Drag the line across one or more bonds.': 'Ziehe die Linie über eine oder mehrere Bindungen.',
  "Draw an R-group definition first: use the Shape tool's R-group definition round its fragments.":
    'Zuerst eine R-Gruppen-Definition zeichnen: Mit dem Formwerkzeug „R-Gruppen-Definition“ die Fragmente umrahmen.',
  'Drawn from PubChem.': 'Aus PubChem übernommen.',
  'Loading names. Try again in a moment.': 'Namen werden geladen. Bitte gleich noch einmal versuchen.',
  'Octet cannot copy this.': 'Das lässt sich nicht kopieren.',
  'Octet cannot map these atoms.': 'Diese Atome lassen sich nicht zuordnen.',
  'Octet cannot read this structure.': 'Diese Struktur lässt sich nicht lesen.',
  'Octet cannot read what is on the clipboard.': 'Der Inhalt der Zwischenablage lässt sich nicht lesen.',
  'Octet cannot write this drawing as CDXML.': 'Diese Zeichnung lässt sich nicht als CDXML schreiben.',
  'Octet cannot write this structure as SMILES.': 'Diese Struktur lässt sich nicht als SMILES schreiben.',
  'Octet does not cut bonds in aromatic rings.': 'Bindungen in aromatischen Ringen werden nicht getrennt.',
  'Octet found no problems.': 'Keine Probleme gefunden.',
  'Octet has no name for this structure, so it numbers the atoms in the order they were drawn.':
    'Für diese Struktur gibt es keinen Namen. Die Atome werden in Zeichenreihenfolge nummeriert.',
  'Save or cancel the template first.': 'Zuerst die Vorlage speichern oder verwerfen.',
  'Select a bond first.': 'Zuerst eine Bindung auswählen.',
  'Select a caption with an element or a label, such as Rh or OMe.':
    'Eine Beschriftung mit Element oder Kürzel auswählen, z. B. Rh oder OMe.',
  'Select a group joined to the rest of the structure.':
    'Eine Gruppe auswählen, die mit der übrigen Struktur verbunden ist.',
  'Select a group.': 'Eine Gruppe auswählen.',
  'Select a label or a caption.': 'Ein Kürzel oder eine Beschriftung auswählen.',
  'Select a labelled atom, such as OMe or Boc.': 'Ein beschriftetes Atom auswählen, z. B. OMe oder Boc.',
  'Select a pair of brackets first.': 'Zuerst ein Klammerpaar auswählen.',
  'Select a reaction arrow first.': 'Zuerst einen Reaktionspfeil auswählen.',
  'Select a reaction first.': 'Zuerst eine Reaktion auswählen.',
  'Select a stereocentre: an atom at the narrow end of a wedge or hash bond.':
    'Ein Stereozentrum auswählen: das Atom am spitzen Ende eines Keils.',
  'Select a structure first.': 'Zuerst eine Struktur auswählen.',
  'Select a structure to search.': 'Eine Struktur für die Suche auswählen.',
  'Select a structure with H atoms on carbon.': 'Eine Struktur mit H-Atomen am Kohlenstoff auswählen.',
  'Select an atom first.': 'Zuerst ein Atom auswählen.',
  'Select an object with a warning.': 'Ein Objekt mit Warnung auswählen.',
  'Select one atom in each structure, or one bond in each of two structures.':
    'In jeder Struktur ein Atom oder in zwei Strukturen je eine Bindung auswählen.',
  'Select the atoms the attachment joins: two or more.':
    'Die Atome auswählen, die die Anbindung verbindet (mindestens zwei).',
  'Select the fragments that the R-group stands for.': 'Die Fragmente auswählen, für die die R-Gruppe steht.',
  'Select the starting materials or the products of the reaction.': 'Edukte oder Produkte der Reaktion auswählen.',
  'Select two or more things to group.': 'Zum Gruppieren mindestens zwei Objekte auswählen.',
  'Select what to frame first.': 'Zuerst auswählen, was eingerahmt werden soll.',
  'Select what to print first.': 'Zuerst auswählen, was gedruckt werden soll.',
  'The template is empty. Draw something, or press Cancel.':
    'Die Vorlage ist leer. Etwas zeichnen oder Abbrechen wählen.',
  'There are no changes since the last save.': 'Seit dem letzten Speichern gibt es keine Änderungen.',
  'There is no structure to copy.': 'Es gibt keine Struktur zum Kopieren.',
  'There is nothing to copy.': 'Es gibt nichts zu kopieren.',
  'There is nothing to export.': 'Es gibt nichts zu exportieren.',
  'These atoms already have a bond.': 'Diese Atome sind bereits verbunden.',
  'This drawing has no saved file.': 'Diese Zeichnung hat keine gespeicherte Datei.',
  'This file has no document settings.': 'Diese Datei enthält keine Dokumenteinstellungen.',
  'This structure has nothing to expand. Use an R-group, an element list, an alternative group, a variable attachment or a wavy bond.':
    'An dieser Struktur gibt es nichts zu erweitern. Dafür eine R-Gruppe, Elementliste, Alternativgruppe, variable Anbindung oder Wellenbindung verwenden.',
  'Type an amount with its unit, such as 250 mg, 1.2 eq or 0.5 mL.':
    'Menge mit Einheit eingeben, z. B. 250 mg, 1,2 eq oder 0,5 mL.',
  'You have 50 template sets, the most Octet keeps. Remove a set first.':
    'Es gibt bereits 50 Vorlagengruppen (Höchstzahl). Zuerst eine Gruppe entfernen.',
  // Octet 1.1.2
  'Draw a structure first.': 'Zuerst eine Struktur zeichnen.',
  'Octet adds a risk assessment on page 2. To remove it, select it and choose Remove risk assessment.':
    'Auf Seite 2 steht eine Gefährdungsbeurteilung. Zum Entfernen auswählen und „Gefährdungsbeurteilung entfernen“ wählen.',
  'Octet cannot insert this file.': 'Diese Datei lässt sich nicht einfügen.',
  'Octet cannot load its chemistry engine. Restart Octet.':
    'Die Chemie-Engine des Zeichen-Editors lädt nicht. Bitte Molecule Studio neu starten.',
  'Octet cannot reach PubChem. Check the network connection.':
    'PubChem ist nicht erreichbar. Bitte die Internetverbindung prüfen.',
  'Octet cannot save these settings.': 'Diese Einstellungen lassen sich nicht speichern.',
  'Octet cannot save these structures as SDF.': 'Diese Strukturen lassen sich nicht als SDF speichern.',
  'Octet copied the SMILES. Paste it in SciFinder.': 'SMILES kopiert. In SciFinder einfügen.',
  'Octet does not have this CAS number offline. To ask PubChem, turn on Online search in Settings.':
    'Diese CAS-Nummer ist offline nicht bekannt. Um PubChem zu fragen, unter Einstellungen → Zwischenablage und Online die Online-Suche einschalten.',
  'Open a spectrum first.': 'Zuerst ein Spektrum öffnen.',
  'Spectrum added': 'Spektrum hinzugefügt',
  'To find hazards, turn on Online search in Settings.':
    'Um Gefahren zu suchen, unter Einstellungen → Zwischenablage und Online die Online-Suche einschalten.',
  'To use this layout for each new experiment page, choose Use for new documents in Settings.':
    'Um dieses Layout für jede neue Versuchsseite zu verwenden, in den Einstellungen „Für neue Dokumente verwenden“ wählen.',
  'Type a concentration, such as 0.1 M or 100 mM.': 'Konzentration eingeben, z. B. 0,1 M oder 100 mM.',
};

export function octetNotice(text: string): string {
  if (appLanguage() === 'de') return notices[text] ?? text;
  // English as written, without the editor's internal name ("Octet cannot …").
  return text.replace(/^Octet cannot /, 'Cannot ').replace(', the most Octet keeps', ' (the maximum)');
}
