'use strict';
// Finds German in text that should be English (tests/e2e/14-language.e2e.cjs). A line counts as German when it has a
// letter only German uses (ä, ö, ü, ß – outside the names below) or a word that is clearly German.

// Proper names with umlauts that belong in English chemistry texts too.
const NAMES = /Hückel|Möbius|Löwdin|Schrödinger|Brønsted|Müller|Diels–Alder|Gräbe|Böttger|Jürgen/g;
// Frequent German words that are not also English words.
const WORDS = new Set(
  (
    'der die das und nicht ist mit für ein eine einen einem einer wird werden keine kein oder zum zur vom beim noch ' +
    'auch nur sind wurde bitte über unter nach bei aus wie als dem den des sich hier jetzt alle alles neue neues ' +
    'neuen neu öffnen speichern schließen löschen wählen anzeigen ausblenden einfügen kopieren zurück weiter fertig ' +
    'abbrechen hinzufügen entfernen ändern berechnen prüfen suchen Datei Dateien Fehler Zeichnung Zeichnungen ' +
    'Struktur Strukturen Molekül Moleküle Einstellungen Berechnung Ansicht Schema Reaktion Rückgängig Wiederholen ' +
    'Speichern Öffnen Schließen Löschen Hilfe Werkzeuge Vorlagen Bindung Bindungen Ladung Ladungen Atome Werte ' +
    'Ergebnis Ergebnisse Hinweis Hinweise Name Namen Projekt Projekte Verlauf Seite Größe Farbe Schrift Text Texte ' +
    'Spektrum Spektren Eigenschaften Überblick Prüfung Formel Masse Lösungsmittel Kopplung Signal Signale Anzahl ' +
    'Element Elemente Rechnung Orbitale Energie Elektronen Paare'
  )
    .split(' ')
    // Words spelled the same in English are not evidence.
    .filter(w => !['Element', 'Text', 'Signal', 'Name', 'Formel'].includes(w)),
);

/** The lines of `text` that look German. */
function germanLines(text) {
  const lines = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const plain = line.replace(NAMES, '');
    if (/[äöüÄÖÜß]/.test(plain) || plain.split(/[^A-Za-zÄÖÜäöüß]+/).some(w => WORDS.has(w)))
      lines.push(line.slice(0, 160));
  }
  return lines;
}

module.exports = { germanLines };
