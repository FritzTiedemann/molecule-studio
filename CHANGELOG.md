# Änderungen

## 5.8.2 – 30.11.2026

- **Word und PDF:** Nach Word kopierte Strukturen erscheinen beim Speichern als PDF wieder in richtiger Größe (bisher
  etwa ein Viertel so groß). Die Abbildung zeichnet jetzt in Pixeln statt mit einer Millimeter-Seitenumrechnung, die
  der PDF-Export von Word übergeht; das soll auch die gelegentlichen Fehler beim Drucken als PDF beheben. Bilder, die
  schon in einem Dokument stecken, bitte neu kopieren.

## 5.8.1 – 29.11.2026

- **Text-Werkzeug:** Neben der Palette erscheint wieder kein Periodensystem, sondern die Textoptionen: Schriftgröße für
  das Textfeld, das gerade bearbeitet wird, für ausgewählte Textfelder oder für das nächste (mit − und +); Kursiv,
  Hochgestellt, Tiefgestellt und „Normal“ für die markierten Zeichen; griechische Buchstaben und Sonderzeichen
  (°, ±, ⇌, ‡, δ⁺ und weitere). Die Optionen bleiben offen, solange mit dem Text-Werkzeug geschrieben wird.

## 5.8.0 – 29.11.2026

### Polymer-Editor (neu)
- **Polymere als dritte Zeichnungsart** neben Molekülen und Schemata: Kunststoffe (synthetische Polymere), Peptide und
  Proteine, DNA und RNA. Sie stehen in der Projektleiste unter „Polymere“ und lassen sich wie Zeichnungen umbenennen,
  in Ordner verschieben, löschen und rückgängig machen. Ein neues Polymer beginnt mit einem Beispiel, leer, aus Text
  (FASTA, HELM), aus einer Datei oder mit einer Online-Suche. Ein Dokument beschreibt ein Molekül; mehrere Einträge
  einer Datei oder eines Texts werden mehrere Dokumente, ein Komplex aus einer Strukturdatei bleibt eines.
- **Sequenz ohne Längengrenze:** Die Zeilen brechen nach der Fensterbreite in Zehnerblöcken um, mit der Position über
  jedem Block und Anfang und Ende jeder Zeile. Buchstaben lassen sich nach Art färben. Jede Ansicht ist zoombar (−/+
  oder Strg+Mausrad). Weitere Ansichten: Perlenkette, bei DNA Basensymbole (eine Leiter mit farbigen, ineinander
  greifenden Bausteinen) und Doppelstrang, bei RNA Sekundärstruktur und Basensymbole. Gesucht wird nach Position oder
  Motiv. „Laden“ holt eine Datei oder ein Online-Ergebnis in das offene Dokument.
- **Kennzahlen mit Herkunft:** Summenformel, mittlere und monoisotopische Masse, Ladung bei pH 7, pI und ε₂₈₀ (mit
  Disulfidbrücken), GC-Gehalt und eine Tm-Näherung für Oligonukleotide. Jeder Wert nennt sein Verfahren.
- **Analyse:** Hydropathie entlang der Kette (Kyte–Doolittle, mögliche Membranhelices), Nettoladung gegen pH,
  Zusammensetzung, GRAVY, aliphatischer Index und Aromatenanteil; bei DNA und RNA GC-Verlauf, offene Leseraster in
  allen Rahmen und Schnittstellen von 20 gängigen Restriktionsenzymen.
- **3D für jede Art:** DNA und RNA als idealisiertes Modell und mit allen Atomen (B-DNA bzw. A-RNA aus
  Standardgeometrie); Proteinstrukturen mit Band, Band mit Seitenketten, Rückgrat-Spur, Stäbchen, Kugel-Stab, Kalotten
  oder Oberfläche, gefärbt nach Sekundärstruktur, Kette, Regenbogen, Hydrophobie, Element oder Vertrauen; Kunststoffe
  als berechnetes Kettenstück (ETKDG und MMFF94) mit farbig abgesetzten Einheiten. Jede 3D-Ansicht lässt sich als
  Bild speichern oder kopieren; unten steht klein die Herkunft der Struktur und „Molecule Studio“. Das gilt jetzt
  auch für die 3D-Ansicht von Molekülen.
- **Mehrere Strukturen je Molekül als Tabs:** neue Struktur mit „+“, Umbenennen per Doppelklick, Schließen mit „×“
  (mit Rückfrage, wenn nicht exportiert); jede Struktur als PDB- oder mmCIF-Datei exportierbar. Zwei Tabs lassen sich
  überlagert oder nebeneinander vergleichen: RMSD, Identität, abweichende Reste rot. Auch Strukturen anderer Sequenz
  (rechts als „Andere Sequenz“ genannt). Die Struktursuche findet in der PDB Ketten gleicher Form (TM-Score).
- **NMR-Ensembles:** Jeder Tab zeigt genau ein Modell („Modell 1 von 30“), nicht mehr alle übereinander. Die Modelle
  und Ketten einer Datei lassen sich mit ihrer Abweichung (RMSD) auflisten und als eigene Tabs öffnen, auch die ganze
  Datei mit allen Ketten; die Datei liegt dabei nur einmal im Projekt. In der Struktursuche steht die eigene Struktur
  als erster Treffer, Treffer mit mehreren Modellen lassen sich aufklappen. Im Vergleich hat jede Struktur eine eigene
  Farbe für ihre abweichenden Stellen; deren Stäbchen lassen sich abschalten.
- **Struktur aktualisieren:** Passt eine Struktur nach einer Sequenzänderung nicht mehr, sagt das eine Meldung; „Neu
  berechnen“ (Vorhersage), „Neu laden“ (Datenbank) bzw. „Neu zuordnen“ (Datei) bringt sie auf den Stand.
- **Aus Datenbanken geöffnet:** Sequenz, Form und Enden sind zunächst schreibgeschützt („Bearbeitung erlauben“).
- **Seitenleiste:** Die Überschriften Moleküle, Schemata und Polymere sind größer und klappen ihre Zeichnungen ein;
  eingeklappte Abschnitte und Ordner bleiben es auch nach einem Neustart.
- **Enden in 3D:** Ein 3′-Phosphat bei DNA und RNA erscheint jetzt im 3D-Modell (bisher änderte nur das 5′-Ende etwas);
  das Modell beschriftet die Enden mit „5′-P/OH“ und „3′-P/OH“. Die RNA-Helix trägt den Hinweis, dass sie eine
  Vereinfachung ist und nicht der Sekundärstruktur entspricht. Die Färbung nach Sekundärstruktur hat eine Legende.
- **Externe Programme und Daten** (Einstellungen): um die Quellen des Polymer-Editors ergänzt (UniProt, RCSB PDB,
  AlphaFold DB, ENA, RNAcentral, ESM Atlas, ESMFold mit PyTorch, Kennzahlen-Quellen); ebenso `licenses/LIESMICH.txt`.
- **3D-Bilder im Schema:** Eingefügt etwa fünf Sechsringe hoch statt ein Punkt je Pixel, in voller Auflösung (auch die
  3D-Ansicht von Molekülen). Ein Schema, das nur ein Bild enthält, meldet nicht mehr „Keine bearbeitbaren Elemente“.
- **Auswahl im 3D:** Klick wählt einen Baustein aus oder wieder ab, weitere Klicks wählen mit aus, „Auswahl aufheben“.
- **Tooltips:** Beim Überfahren eines Bausteins (Sequenz, Perlenkette, Palette) steht sein voller Name, etwa „Glutaminsäure
  (Glutamat) (Glu) · Position 12“.
- **Form und Enden** als Umschalter, die sich ausschließen; ein Ring hat keine Enden, ringförmige DNA ist in 3D ein
  Ring. Bei zyklischen Peptiden zählen keine Endladungen mehr mit (Ladung und pI waren falsch).
- **Basensymbole:** Abschnittslänge wählbar. „Als Molekül öffnen“ nur noch für die Auswahl.
- **Struktur für eigene Proteine:** Die PDB-Sequenzsuche findet gemessene Strukturen und AlphaFold-Modelle derselben
  oder einer ähnlichen Sequenz, gemessene zuerst, mit Identität und Abdeckung. Ohne Treffer sagt ESMFold eine Struktur
  voraus: online bei Meta (bis 400 Aminosäuren) oder lokal mit dem Proteinstruktur-Modell, das sich unter Einstellungen
  → KI getrennt herunterladen lässt (etwa 8 GB, nicht im Setup). Gesendet wird die Sequenz nur auf Klick, und das
  steht vorher da. Geht kein Weg, nennt die 3D-Ansicht den Grund.
- **Strukturdateien (PDB, mmCIF):** Die Ketten kommen aus den beobachteten Resten, Lücken werden genannt. Methode,
  Auflösung und Liganden stehen unter „Herkunft“. Sequenz und Modell sind verknüpft. Die Datei wird einmal im Projekt
  gespeichert (bis 20 MB).
- **Online suchen** im Stil der Stoffsuche: Strukturen in der PDB, Proteine bei UniProt (mit Bereichen und
  Disulfidbrücken), AlphaFold-Modelle, DNA bei ENA und RNA bei RNAcentral, als Karten mit Filter; gemessene Strukturen
  stehen vor Vorhersagen. Gesendet wird nur der Suchtext. Quelle, Version, Lizenz und Abrufdatum stehen beim Polymer.
- **Für Abschnitte:** Formel und Masse der Auswahl, benannte Bereiche, Gegenstrang und Übersetzung als neues
  Dokument. „Als Molekül öffnen“ zeichnet einen kurzen Abschnitt mit allen Atomen als eigenes Molekül, als Kopie.
- **Kunststoffe:** 14 geprüfte Wiederholungseinheiten (darunter PE, PS, PET, PLLA, PA 6.6, PDMS) und eigene: als
  SMILES mit zwei Anknüpfungspunkten oder aus einem Monomer des Projekts, dessen C=C-Doppelbindung sich öffnet; das
  Programm prüft sie und rechnet Formel und Masse. Homopolymere sowie alternierende, Block- und statistische
  Copolymere, mit Endgruppen, n (auch aus Mn) und Taktizität; Mn, Mw und Đ aus einer Verteilung. Messwerte wie Tg
  werden mit Verfahren und Quelle gespeichert, nicht berechnet.
- **Austausch:** FASTA mit mehreren Einträgen lesen und schreiben. HELM lesen und schreiben für Peptid-, RNA- und
  DNA-Ketten mit Enden und Disulfidbrücken; nicht unterstützte Teile werden mit Grund abgelehnt. Die Abbildung lässt
  sich als SVG, PNG oder PDF speichern oder für Word kopieren, die Kennzahlen als Bericht.
- Projekte mit Polymeren werden im Format 5 gespeichert. Projekte ohne Polymere bleiben im bisherigen Format und
  öffnen sich weiter in älteren Versionen.

### Fehlerbehebungen
- In der Tabelle „Mengen und Ausbeute“ wird das Tippen in einem Feld wieder als ein Bearbeitungsschritt rückgängig
  gemacht, nicht Taste für Taste.

## 5.7.0 – 28.11.2026

### Reaktionen und Mechanismen
- **Mechanismen ohne KI-Assistent:** Die regelbasierte Mechanismussuche läuft jetzt auch, wenn der KI-Assistent nicht
  eingerichtet ist. Ergebnisse ohne KI tragen kein KI-Etikett mehr.
- **Mechanismen im Schema:** Ein eingefügter Mechanismus kommt mit echten Elektronenpfeilen des Zeichen-Editors an, mit
  seinen Hervorhebungen an Atomen und Bindungen und mit tiefgestellten Zahlen in Formeln.
- **Getrennte Suchen:** Der Reaktionsplaner hat getrennte Knöpfe für die regelbasierte Suche (immer verfügbar, auch
  mit eingeschaltetem KI-Assistenten), die Suche mit dem KI-Assistenten und die Suche mit dem lokalen Reaktionsmodell
  (FlowER, wenn die KI-Reaktionsmodelle installiert sind). Sind Assistent und Modelle da, startet „Alle Suchen“ alles
  zusammen; der Assistent bewertet die Wege und zeigt den wahrscheinlichsten zuerst, mit Begründung.
- **Mechanismus im Schema aufgeräumt:** Keine Atom-Mapping-Nummern mehr, wenn die Atomnummern aus sind. Wasserstoffe,
  die kein Pfeil benutzt, stehen in der Beschriftung (OH, H₂O). C=O⁺–H ist keine gekreuzte Doppelbindung mehr.
  Pluszeichen liegen nicht mehr unter Elektronenpfeilen.
- **Stereochemie der Bromaddition:** Die Halogenierung von Alkenen ist eine anti-Addition. Aus Cyclohexen entsteht
  trans-1,2-Dibromcyclohexan, aus trans-2-Buten die meso-Form, aus cis-2-Buten das Racemat. Passt nur die Konstitution
  (etwa beim cis-Produkt), nennt die Suche den Grund.
- **Abgleich nach Aufarbeitung:** Endet ein Regelweg bei einer anderen Protonierungs- oder Ionenform als das gezeichnete
  Produkt, wird er trotzdem gefunden und entsprechend gekennzeichnet. Das betrifft zum Beispiel das Enolat statt des
  β-Ketoesters bei der Claisen-Kondensation und Br⁻ statt HBr bei E1 und Sonogashira.
- **Weitere Suchfälle:** Ein gezeichnetes Wasser oder ein Alkohol darf als Nukleophil und als Base dienen. Neu ist die
  Regel „SN1 mit 1,2-Hydridverschiebung“.
- **Neue Namensreaktionen** mit geprüften Einzelschritten: Dieckmann-Kondensation, Pinakol-Umlagerung,
  Baeyer–Villiger-Oxidation, Cannizzaro-Reaktion, Benzilsäure-Umlagerung und Beckmann-Umlagerung. Heck-Reaktion und
  Robinson-Anellierung kommen als Nettoumwandlung hinzu. Diese Fälle findet die Suche jetzt in unter einer Sekunde;
  vorher lief sie bis zum Zeitlimit.
- Bei einer Nettoumwandlung sagt der Planer jetzt klar, dass keine Einzelschritte erzeugt wurden, und wie man sie im
  Schema von Hand ergänzt. Eine Regel, die E/Z oder R/S offenlässt, passt jetzt auch zu einem Produkt mit gezeichneter
  Konfiguration; diese Konfiguration ist dann als nicht geprüft markiert.
- **Stoff hinzufügen** im Reaktionsplaner sucht wie die Suche im lokalen Wörterbuch und auf Wunsch online (PubChem).

### Analyse
- **Spektren:** Signale ohne passende Referenzumgebung heißen „Nicht aufgelöst“; vorher zeigten etwa die drei P-Atome
  von ATP denselben Mittelwert. Bei ³¹P steht ein Hinweis auf pH, Gegenionen und Lösungsmittel. Mögliche Überlagerungen
  werden genannt, und beim Kopieren gehen diese Hinweise mit. Fehlt eine Vorhersage, steht der Grund da (Radikal,
  Isotopenmarkierung, Komplexbindung).
- **3D und Partialladungen** sagen schon vor dem Start, wenn sie eine Struktur nicht rechnen können, etwa ein Salz aus
  getrennten Ionen, ein Metallion oder einen Komplex.
- **Koordinationszahl:** Sie zählt alle Bindungen vom Metall zu den Liganden. Cisplatin hat jetzt 4 statt 2.
- **Namen ohne Internet:** Salze (z. B. Natriumbenzoat, Calciumdibenzoat) und isotopenmarkierte Moleküle (z. B.
  (2-¹³C)Ethanol) bekommen lokal geprüfte Namen. Bei Radikalen nennt die Meldung den Grund.
- **Lange Rechnungen** zeigen nach 15 Sekunden einen Hinweis, dass lokal gerechnet wird und „Abbrechen“ sofort beendet.
  Lokale Namen werden zwischengespeichert.

### Dateien und Export
- **cis/trans an Platin und anderen quadratisch-planaren Metallen** bleibt beim Speichern als OCT, CDXML und CDX und im
  Zeichen-Editor erhalten. Der Export nennt bei solchen Strukturen vorher die geeigneten Formate.

### Programm
- **Electron 45.5.0** (vorher 45.0.0) mit den aktuellen Sicherheitskorrekturen von Chromium.

### Fehlerbehebungen
- Beim Rechtsklick auf eine leere Fläche zeigte das Menü einen unnötigen Rollbalken.
- Seltener Startfehler „ERR_UNEXPECTED (-9)“: Die Oberfläche wird jetzt direkt aus dem Programmpaket geladen. Ein
  gescheiterter erster Versuch wird protokolliert und einmal wiederholt.
- „Gespeicherte Ergebnisse löschen“ bricht nur noch die zugehörigen Berechnungen ab, nicht etwa eine laufende
  Orbitalrechnung. Ein Reiterwechsel unter „Varianten und Mesomerie“ löscht keine gespeicherten Ergebnisse mehr.

## 5.6.8 – 27.11.2026

- Molecule Studio ist jetzt Open Source unter der **EUPL-1.2** (© 2026 Fritz Tiedemann). Der Quelltext steht auf
  GitHub; Hochschulen und andere dürfen das Programm frei nutzen und weitergeben. Die Lizenztexte liegen im
  Programmordner unter `licenses`.
- Dieses Release enthält alle Programmteile selbst; Updates über GitHub hängen nicht mehr von älteren Releases ab.

## 5.6.7 – 24.11.2026

### Fehlerbehebungen
- **Updates:** Die Prüfung beim Start und „Jetzt nach Updates suchen“ fragen weiter zuerst GitHub. Nur wenn GitHub nicht
  erreichbar ist, wird jetzt automatisch der Ersatzserver gefragt (signierte Versionsliste, jede Datei wird wie gewohnt
  geprüft). Bisher bekam man neue Versionen in diesem Fall nur über „Fallback-Update prüfen“ angezeigt.
- **3D für größere Moleküle:** Ab etwa 120 Atomen (z. B. Peptide ab etwa acht Aminosäuren, DNA ab etwa fünf
  Nukleotiden) brach die 3D-Berechnung mit der falschen Meldung ab, kein Konformer erfülle die Stereochemie. Die
  Kraftfeldoptimierung läuft jetzt bis zum Ende; alle in der Zeichnung festgelegten Stereozentren werden im 3D-Modell
  weiter geprüft.
- **Prüfung:** An Phosphodiestern (DNA, RNA, ATP, Phospholipide) und Sulfinsäuren wurden fälschlich „Stereozentren ohne
  festgelegte Konfiguration“ gemeldet und mitgezählt. Echte Stereozentren an P und S (z. B. Phosphorothioate,
  Sulfoxide, Cyclophosphamid) bleiben erhalten.
- Fehlerberichte des Zeichen-Editors landen jetzt im Fehlerprotokoll; harmlose Browser-Hinweise (ResizeObserver) nicht
  mehr.

## 5.6.6 – 23.11.2026

### Sequenz-Werkzeug (Peptid, RNA, DNA) überarbeitet
- **Zeichnet wieder:** Ein Fehler im Hintergrund-Rechenprozess verhinderte, dass Sequenzen (und sehr große Strukturen
  aus dem Namensfeld) überhaupt gezeichnet wurden.
- **Kennzahlen beim Tippen:** Länge, Summenformel, mittlere und monoisotopische Masse; bei Peptiden Nettoladung bei
  pH 7, isoelektrischer Punkt und ε₂₈₀; bei DNA/RNA GC-Gehalt, bei DNA geschätzte Schmelztemperatur.
- **DNA/RNA:** „Gegenstrang“ (revers-komplementär) und „In Peptid übersetzen“ (Standardcode bis zum Stoppcodon);
  beim Wechsel zwischen DNA und RNA wird T↔U im Text umgeschrieben.
- **Kurzschreibweise** (Ala–Cys …, dA–P–dC …): Formel, Masse und Prüfung rechnen jetzt mit der ganzen Kette statt
  eine Warnung zu zeigen.
- Neue Ketten erscheinen ganz im Fenster und nicht mehr über schon gezeichneten Strukturen; alles auf Deutsch.

### Zeichen-Editor auf Octet 1.1.2
Die Neuerungen von Octet Draw 1.1.2 sind übernommen (ohne Octets 3D-Funktionen; dafür hat Molecule Studio seine eigene
3D-Ansicht):
- **Spektren:** ¹⁹F- und ³¹P-NMR-Vorhersage (Reiter im Bereich Spektren, sobald die Struktur F oder P enthält), „¹H
  entkoppeln“, Aufspaltung durch F und P in ¹H- und ¹³C-Spektren, Messspektren von ¹⁹F und ³¹P. Unter Analyse → Mehr
  „Massenspektrum der ganzen Struktur“.
- **Vorlagen:** viele neue Sätze, z. B. Seitenketten, Peptide, DNA/RNA, Polyeder, Kohlenstoff (C₆₀, C₇₀),
  Photochemie; in Schemata auch Cliparts (Laborgeräte, Zellen, Biomoleküle …).
- **Formen in Schemata:** Gel, Plasmidkarte und Membran.
- **Stöchiometrie-Tabelle:** Rollen (Edukt, Katalysator, Lösungsmittel), mol%, Konzentration, Dichten, erwartete und
  gemessene Masse, Bedingungen, Tabelle kopieren.
- **Versuchsseite und Gefährdungsbeurteilung** (Zeichenstil und Seite → Für: Versuch), auf Deutsch.
- **Eigenschaften:** CAS-Nummer; mit eingeschalteter Online-Suche GHS-Gefahren aus PubChem („Gefahren suchen“).
- **Suchen:** Rechtsklick auf eine Struktur → In Reaxys, PubChem oder SciFinder suchen, Google Scholar und
  Google Patents (nur mit Einstellungen → Zwischenablage und Online → Online-Suche).
- **Formate:** Export als CML, Connection Table, LaTeX (chemfig), 3MF (3D-Druckmodell) und BMP; Öffnen von CIF/mmCIF
  und Connection Tables; HELM, FASTA und SLN kopieren; Zeichnung → „Zeichnung oder Bild aus Datei …“.
- **Einstellungen:** Bereich „Erweitert“ (Strichstärken und Schriften nur der Auswahl), Hinweis auf die externen
  Programme und Daten, die Molecule Studio nutzt.
- Rechtsklick auf eine leere Fläche: wieder ganz auf Deutsch, mit „Zeichnung einpassen“ und „Zeichnung zentrieren“.
- Farbmenüs mit zuletzt benutzten Farben und Pipette, Periodensystem am Textwerkzeug, glattere Elektronenpfeile und
  viele Fehlerbehebungen aus Octet.

## 5.6.5 – 22.11.2026

### Zeichenfläche
- Der Hinweis auf einer leeren Zeichenfläche („Mit der Palette links zeichnen …“) verschwindet jetzt, sobald irgendetwas
  darauf ist – auch nur ein Text, ein Pfeil oder eine Form. Vorher blieb er über Zeichnungen ohne Atome stehen.

## 5.6.4 – 22.11.2026

### Deutsch und Englisch
- **Das ganze Programm auf Englisch:** Unter *Einstellungen → Sprache* auf Englisch umgestellt, ist jetzt alles
  englisch – auch Meldungen, Prüfergebnisse, Reaktionsnamen und Erklärungen der Chemie-Berechnungen, Orbitale,
  Updates, Installer und Handbuch. Zahlen erscheinen dann mit Dezimalpunkt. Der KI-Assistent antwortet in der
  eingestellten Sprache.
- Eine neue Installation startet in der Sprache von Windows; wer das Programm schon nutzt, behält seine Einstellung.

### Namenssuche
- **Deutsche Namen auch ohne Internet:** Die Suche versteht jetzt deutsche Trivialnamen und Schreibweisen
  (Ameisensäure, Milchsäure, Propansäure, Chlorbenzol, Butan-2-on, Essigsäureethylester, Harnstoff …). Gemessen an
  111 gängigen Namen aus Schule und Grundstudium: vorher 78 gefunden, jetzt alle.
- „Ethandiol“ ergibt jetzt Ethan-1,2-diol (vorher fälschlich das 1,1-Diol).
- Bei einem Tippfehler schlägt die Meldung ähnliche Namen vor, statt nur „kein Treffer“ zu melden.

### Updates
- **Ersatzquelle über die Website:** Ist GitHub nicht erreichbar, fragt „Fallback-Update prüfen“ jetzt
  molecule-studio.com/updates/ statt einer festen Serveradresse; die Website leitet zum Update-Server weiter. Die
  Versionsliste bleibt signiert.

## 5.6.3 – 21.11.2026

### Molekülorbitale
- **Schneller:** Ein Orbitalwechsel dauert unter einer Sekunde statt 5–8 s, die erste Rechnung 2–6 s statt 9–17 s.
  Die Orbitale um HOMO und LUMO werden im Hintergrund vorbereitet.
- **Energieschema neben dem 3D-Bild** – die eine Stelle, an der man ein Orbital wählt: jedes Niveau mit seinem Typ wie
  im Lehrbuch (σ, π, n, π*, σ*), Besetzung (↑↓) und HOMO–LUMO-Abstand; entartete Orbitale nebeneinander, auf Wunsch
  als gemeinsame Dichte. „Mehr Niveaus“ zeigt alle Valenzorbitale. Die größere 3D-Fläche wird auf jedes Orbital
  eingepasst.
- **Atome anklicken:** Neben dem Bild erscheinen die **Elektronenpaare** des Atoms – freie Elektronenpaare und
  Bindungen mit Energie. Ein Klick zeigt das Orbital, in dem sich das Paar aufhält, die Karte nennt die
  Molekülorbitale, in denen es steckt (Formaldehyd-O: zwei freie Paare, das obere zu 70 % im HOMO). Unter
  „Molekülorbitale“ sind Niveaus ohne Anteil am Atom blass; zwei verbundene Atome (Strg+Klick) färben sie grün
  (bindend) oder rot (antibindend). Ein erneuter Klick wählt ein Atom ab.
- **Karte „Angezeigtes Orbital“:** Typ, Energie, Entartung, Anteil an der Auswahl und Wirkung an der Bindung in
  Worten – auch wenn beides auseinandergeht (das HOMO des Butadiens ist bindend, zwischen C2 und C3 aber antibindend).
- **Genauer:** Orbitale werden automatisch mit 6-31G(d) statt STO-3G gerechnet (Butadien-LUMO +3,5 statt +6,6 eV);
  große Moleküle fallen mit Hinweis auf STO-3G zurück. Fehler behoben: gleichwertige Atome bekamen verschiedene Anteile
  (Benzol), bei Anionen erschienen bedeutungslose hohe Orbitale, 1s-Orbitale konnten oben stehen.
- **Lehrhilfen:** Knotenflächen (ψ = 0) zwischen den Lappen einblenden; ein zweites Orbital als grün/violettes
  Gitternetz darüberlegen. Die Phasenwolke ist durchscheinender.
- Aufgeräumt: HOMO/LUMO-Knöpfe, Pfeile, Nummernfeld, Orbitalliste, Vorschaubildchen und das große Energiediagramm
  sind entfallen; die Seitenleiste ist geordnet (Darstellung, Modell, Erweitert, Rechenqualität). Im dunklen Modus
  sind Knöpfe, Karte und Energieschema jetzt gut lesbar.

### Zeichnen
- Vorlagenbibliothek auf Deutsch (Glycin, Toluol, Rundkolben …), die Suche findet deutsche und englische Namen.
- Lange Einträge in den Werkzeugmenüs brechen um, statt abgeschnitten zu werden.
- Neue Tasten: R Ring, V Vorlage, P Peptid, F Form, Umschalt+R Radierer.
- Radierer: Ein Klick in einen Ring löscht den Ring.
- Moleküle aus nur zwei Nicht-H-Atomen zeigen ihre C-Atome (H₂C=O, H₂C=CH₂ statt „=O“), wie es die IUPAC verlangt.

### Updates
- **Ersatzserver:** Ist GitHub nicht erreichbar, bieten Einstellungen → Updates „Fallback-Update prüfen“ an.
  Versionsliste und Downloads kommen dann vom Ersatzserver; die Liste wird nur mit gültiger digitaler Signatur
  angenommen, jede Datei wie gewohnt anhand ihrer Prüfsumme kontrolliert.
- Die Programmbeschreibung in den Windows-Dateieigenschaften hatte kaputte Umlaute.

## 5.6.2 – 20.11.2026

### NMR: OH-, NH- und COOH-Protonen
- Wasserstoffe an O, N und S werden jetzt nach Stoffklasse und Lösungsmittel vorhergesagt (Carbonsäure, Phenol mit
  und ohne Wasserstoffbrücke, Alkohol, Amid, Anilin, Amin, Pyrrol/Indol, Thiol …). Vorher kamen sie aus gemischten
  Messdaten in CDCl₃ und DMSO: Aspirin-COOH lag bei 7,1 statt etwa 11, Phenol-OH bei 9,1 statt etwa 5 (in CDCl₃).
  Mittlerer Fehler an Lehrbuchwerten: 0,3 statt 1,3 ppm. In DMSO-d₆ verschieben sich diese Signale wie gemessen nach
  tiefem Feld, in D₂O und CD₃OD fehlen sie (Austausch). In den Details steht „typischer Wert“ mit der Stoffklasse.

### Wasserstoff-Beschriftung wie im Lehrbuch und in ChemDraw
- Stereozentren aus SMILES, SDF, Molfile, Namen und PubChem wurden mit „CH“ beschriftet (Glucose: jedes Ringatom „CH“,
  dadurch fast unsichtbare Bindung zum CH₂OH). Jetzt bleiben C-Atome unbeschriftet, der Keil zeigt die
  Konfiguration (IUPAC-Empfehlung). Ältere Zeichnungen werden beim Öffnen ebenso angezeigt; die Chemie ändert sich nicht.
- An Ringverknüpfungen (Decalin, Steroide) steht das H jetzt als eigenes Atom mit Keil, statt den Keil auf eine
  Ringbindung zu legen.
- „OH“, „NH₂“: Elementsymbol und H stehen enger zusammen (vorher sah es in Vorschauen und Projektionen nach „H O“ aus).

### Einpassen und Zentrieren
- „Zeichnung einpassen“ (Strg+0) zoomt jetzt so weit heran, dass oben und unten bzw. links und rechts je ein Drittel
  der Strukturgröße Rand bleibt (die Struktur füllt drei Fünftel der Zeichenfläche). Ist etwas ausgewählt, wird die
  Auswahl eingepasst. Vorher blieben kleine Strukturen klein in der Mitte (Zoom war auf 150 % begrenzt); Grenze ist
  jetzt die größte Zoomstufe (800 %).
- „Auf der Seite zentrieren“ (Rechtsklick) verschiebt jetzt die Ansicht statt der Zeichnung: Die Mitte aller
  gezeichneten Strukturen kommt in die Mitte, der Zoom bleibt – auch wenn etwas ausgewählt ist. Vorher wurde die
  Auswahl auf der Seite verschoben. „Im Fenster zentrieren“ gibt es nur noch für eine Auswahl.

### Projektionen (Fischer, Newman, Sessel, Haworth)
- **Neu: Haworth-Projektion** für Furanosen und Pyranosen (und andere gesättigte Fünf- und Sechsringe), mit D/L und
  α/β, unabhängig rückgeprüft.
- Sesselform auch für Ringe mit O, N oder S, z. B. Glucopyranose (β-D-Glucose: alle Gruppen äquatorial).
- Sessel und Boot ohne Keile: die Ringform zeigt oben/unten; Keile waren hier missverständlich.
- Newman: Die gewählte Referenzgruppe wurde ignoriert (Fehler). Behoben. Achsen heißen jetzt nach der Kettenposition
  (2,3-Dibrombutan: C2 → C3) statt nach der internen Atomnummer.
- Fischer: Kettenposition und R/S je Zeile, D/L-Angabe (bzw. meso), gleiche Schriftgröße bei jeder Kettenlänge.
- Alle Projektionen an 25 Lehrbuchfällen geprüft (neue Chemie-Prüfung und Oberflächentest).

### Chemiedateien
- SDF-Dateien mit Windows-Zeilenenden ließen sich nicht öffnen (ab dem zweiten Eintrag Fehler). Behoben; ein nicht
  lesbarer Eintrag wird übersprungen und im Hinweis genannt, statt den ganzen Import abzubrechen. Fehlt der Titel,
  kommt der Name aus einem Datenfeld (NAME, Title …).
- SMILES-Dateien mit mehreren Zeilen werden vollständig übernommen (vorher nur die erste Zeile), mit Namen, Kopfzeile
  und Kommentaren. Der SMILES-Export schreibt „SMILES Tab Name“ und ein Zeilenende, wie andere Programme es erwarten.
- MOL, SDF, SMILES, RXN, CDXML, CDX und OCT werden jetzt bei jeder Prüfung gespeichert und wieder geöffnet; Struktur
  und Stereochemie müssen dabei gleich bleiben.

### Sprache
- Periodensystem mit deutschen Elementnamen (Kohlenstoff, Silicium, Iod …); die Suche findet deutsche und englische
  Namen. Hinweistext des Periodensystems, „Zeichenfläche“ und „Ring per Namen hinzufügen“ sind jetzt übersetzt.

### Zuverlässigkeit
- **Selbsttest:** Kurz nach dem Start prüft Molecule Studio, ob Zwischenablage, Bilder für Word (EMF+), der
  Chemie-Rechenkern und das Update-Hilfsprogramm funktionieren – ohne die Zwischenablage oder Dateien zu verändern.
  Ein Problem wird in der Statusleiste genannt; die Einzelheiten stehen unter Hilfe (?) → Selbsttest, dort lässt sich
  auch erneut prüfen.
- Fehler in der Oberfläche landen jetzt im Fehlerprotokoll (Hilfe → Fehlerprotokoll anzeigen), ebenso fehlgeschlagenes
  automatisches Speichern, Sichern der Wiederherstellungsdaten, Speichern von Analyseergebnissen und Update-Einstellungen.
  Bisher gingen solche Fehler still verloren.
- Intern: automatische Oberflächentests (62 Prüfungen) und 15 Chemie-Prüfungen laufen vor jeder Veröffentlichung. Der
  Programmcode ist einheitlich formatiert und in kleinere Dateien aufgeteilt (für die weitere Entwicklung).

## 5.6.1 – 19.11.2026

### Plus-Zeichen in Strukturbildern behoben
- In Schemata ohne Reaktionspfeil bekam beim Bearbeiten jede Struktur eine Kopie aller Plus-Zeichen. Sie erschienen
  in den kleinen Strukturbildern (Reaktionsrollen, Reaktion und Mechanismus, Strukturauswahl) und lagen in der
  Zeichnung mehrfach übereinander. Strukturen enthalten jetzt nur noch ihre Atome und Bindungen; ältere Projekte werden
  beim nächsten Bearbeiten bereinigt, ihre Strukturbilder zeigen schon jetzt nur die Struktur.

### Kopieren und Einfügen repariert
- Strg+C / Strg+V innerhalb von Molecule Studio fügt wieder die Strukturen ein statt eines großen Bildes (in Schemata
  und Molekülen). Ursache: Electron 45 kann das programmeigene Zwischenablageformat nicht mehr lesen; das übernimmt
  jetzt das Windows-Hilfsprogramm. In Word kommt weiterhin die scharfe Vektorgrafik an.
- Die in kopierten Abbildungen eingebettete Zeichnung wird wieder gefunden (Voraussetzung dafür, eine Abbildung aus
  Word zurück in Molecule Studio zu kopieren; seit 5.6.0 wurde sie im EMF+-Bild übersehen).

### Jede Funktion an genau einem Ort
- Die Windows-Menüleiste (Datei, Bearbeiten, Ansicht, KI, Hilfe) entfällt; sie wiederholte nur Knöpfe. Alle
  Tastenkürzel bleiben (Strg+S, Strg+O, Strg+E, Strg+P, Strg+Z/Y, Strg+K, Strg+0/1, F1, F11 …).
- Kopfzeile: Öffnen · Speichern ▾ (Neues Projekt, **Zuletzt geöffnet**, Speichern unter, **Drucken**, Projektverlauf,
  Im Explorer zeigen) · Exportieren · Einstellungen · **Hilfe (?)**.
- Werkzeugleiste: **Suche · Elemente | Analyse | Reaktion** (nur in Schemata) **| Zeichnung ▾**. Weggefallen sind die
  doppelten Knöpfe 3D und Spektren, das Menü „Struktur“, das KI-Menü und „Zeichenansicht“.
- **Reaktion** öffnet Reiter wie die Analyse: Reaktion und Mechanismus · Bilanz · Mengen und Ausbeute · Atomzuordnung.
- **Zeichnung ▾** fasst Anordnen (Struktur/Reaktion anordnen, Schema-Layouts, Rolle der Auswahl), Ansicht (einpassen,
  Aromatenkreis, Raster, implizite H …) und den Zeichenstil zusammen.
- KI steckt in den Reitern, in denen sie hilft (Prüfung, Namen, Partialladungen, Reaktion und Mechanismus); fehlt der
  nötige Teil, bietet der Reiter die Einrichtung an. Einstellungen → KI bleibt der Ort zum Installieren.
- Bausteine gibt es nur noch in der Palette links (Vorlagen-Werkzeug). Die Koordinationskomplexe des Programms
  (Cisplatin, Tetraamminkupfer(II) …) stehen dort als Gruppe „Komplexe“, Bausteine aus älteren Projekten als
  „Projektbausteine“.
- Kopieren als SMILES, InChI usw.: Rechtsklick auf die Auswahl. Handbuch, Fehlerprotokoll und Tastenkürzel: Hilfe (?).
- Der Überblick zeigt nur noch Werte; die doppelten Sprungknöpfe zu anderen Reitern sind entfallen.

### Breiten einstellbar, Rechtsklickmenü aufgeräumt
- Die Trennlinien zwischen Projektleiste und Zeichnung sowie zwischen Zeichnung und Seitenbereich (Analyse, Reaktion,
  Elemente) lassen sich mit der Maus ziehen (auch per Tastatur: Pfeiltasten). Die Breite bleibt nach einem Neustart
  erhalten; Doppelklick stellt die Standardbreite wieder her.
- Das Rechtsklickmenü enthält nur noch, was auf das Angeklickte wirkt. Entfernt: das Untermenü „Analyse“ (Spektren),
  „Namen und Identität“, „Struktur prüfen“, „Stoff suchen“ und „Struktur importieren“ (stehen unter Analyse, Suche und
  Exportieren → Chemiedateien); auf der leeren Zeichenfläche außerdem Struktur anordnen, Alles auswählen, Einpassen
  und Im Fenster zentrieren (Menü Zeichnung, Strg+A, Strg+0). „Stereochemie anzeigen“ steht unter Analyse → Mehr.

### Werkzeuge an der richtigen Stelle, 3D-Ansicht vergrößerbar
- Die Palette links enthält nur noch Zeichenwerkzeuge; Octets Sammelfach für Spezialwerkzeuge ist weg. DC-Platte und
  Tabelle stehen im Schema im Menü „Rechteck“ (Formen).
- Analysewerkzeuge starten aus dem Fenster: Massenspektrum, Massenfragmentierung und R/S unter Analyse → Mehr;
  Retrosynthese und Synthese (Bindungen durchschneiden) unter Reaktion → Mehr; Atomzuordnung von Hand unter
  Reaktion → Atomzuordnung. Solange eines davon aktiv ist, erklärt eine Leiste über der Zeichnung, was zu tun ist;
  „Fertig“ beendet es.
- Das Massenspektrum-Fenster ist deutsch beschriftet. Zahlen stehen mit Dezimalkomma, die HRMS-Zeile in deutscher Form
  („HRMS (ESI) m/z: [M+H]+ ber. für C9H9O4 181,0495; gef. …“), auch beim Kopieren und in der Zeichnung.
- Analyse → Mehr → „Auf der Zeichnung“: Massenspektrum eines Moleküls (Fragmente, Isotopenmuster, HRMS),
  Massenfragmentierung einzeichnen und R/S-Deskriptoren ein- oder ausblenden. Namen, Spektren und Prüfung sind Reiter.
- Wieder im Rechtsklickmenü, weil sie das Angeklickte verändern: Tiefenschattierung und Flach legen (bei 3D-Strukturen),
  Stöchiometrietabelle einfügen und Reaktion mit ausgerichteten Produkten anordnen (bei einer Reaktion).
- Die 3D-Ansicht lässt sich am Griff unten nach unten größer ziehen; die Höhe bleibt erhalten, Doppelklick stellt die
  Standardhöhe wieder her. Der 3D-Bereich scrollt als Ganzes, die Ansicht scrollt mit; so bleiben die Einstellungen
  darunter auch bei einer sehr großen Ansicht erreichbar.

### Analyse an einem Ort
- Knopf **Analyse** in der Werkzeugleiste. Alle Strukturanalysen liegen jetzt als Reiter in einer Leiste:
  Überblick · Eigenschaften · Spektren · 3D · Namen · Prüfung, dazu unter **Mehr** Partialladungen, Varianten
  und Mesomerie, Fischer/Newman/Ringe, Oxidationszahlen und Koordination. Man wechselt mit einem Klick und muss
  nicht mehr über die Zeichnung zurück in ein anderes Menü.
- Neuer Reiter **Überblick**: Summenformel, Molmasse und monoisotopische Masse, Ladung, Ringe, Stereozentren
  (mit Hinweis auf unbestimmte) und Prüfstatus auf einen Blick. Arzneistoffähnlichkeit (Lipinski, logP, TPSA,
  H-Brücken, drehbare Bindungen) steht unter Eigenschaften.
  Die Werte rechnen sich kurz nach jeder Änderung an der Zeichnung neu.
- „Zeichnung daneben“ gibt es nur noch einmal in der Reiterleiste statt in jedem Panel.
- In Schemata: Ist keine Struktur markiert, zeigt die Analyse alle Strukturen des Schemas zur Auswahl, statt eine
  Fehlermeldung anzuzeigen. Die gewählte Struktur steht über den Reitern und bleibt beim Wechsel der Reiter erhalten.
- Befehlssuche (Strg+K): neuer Eintrag „Analyse: Überblick“; die doppelten KI-Einträge sind entfallen.

### Update-Fenster
- Beim Herunterladen zeigt das Update-Fenster einen Fortschrittsbalken. Mit „Im Hintergrund weiterladen“ lässt es
  sich schließen; der Download läuft in der Statusleiste weiter, die danach „Jetzt installieren“ anbietet.


## 5.6.0 – 18.11.2026

### Word
- Kopierte Strukturen erscheinen in Word jetzt glatt statt mit Treppenstufen. Word zeichnet einfache Vektorgrafiken
  (EMF) auf dem Bildschirm ohne Kantenglättung; Molecule Studio legt nun EMF+ mit Kantenglättung ab, wie ChemDraw.
  Das gilt auch für den EMF-Export.

### Updates nur mit dem, was sich geändert hat
- Updates laden nur die geänderten Programmteile, meist wenige MB statt des ganzen Setups (671 MB). Python,
  Quantenchemie und Java werden nur geladen, wenn sie sich wirklich geändert haben.
- Downloads laufen im Hintergrund; du arbeitest weiter. Fortschritt und „Abbrechen“ stehen in der Statusleiste.
  Abgebrochene Downloads werden später fortgesetzt statt neu begonnen, auch nach einem Neustart.
- Ein geladenes Update wird beim Beenden installiert oder sofort mit „Jetzt neu starten“. Jede Datei wird vorher
  anhand ihrer Prüfsumme kontrolliert; schlägt etwas fehl, bleibt die bisherige Version vollständig erhalten.
- Ab dieser Version funktioniert das Teil-Update. Von 5.5.0 aus wird einmal das vollständige Setup geladen.

### KI an einem Ort
- Neues Menü **KI** (Werkzeugleiste, Menüleiste und Befehlssuche Strg+K): Reaktionsmechanismus bewerten,
  Reaktion mit FlowER vorhersagen, Struktur, Namen und Polarität mit KI prüfen. Bei jedem Eintrag steht, welcher
  Teil dafür nötig ist; fehlt er, öffnet sich die Einrichtung.
- *Einstellungen → KI* fasst beide Teile zusammen: KI-Reaktionsmodelle (FlowER, Vorläufersuche) lassen sich jetzt
  direkt im Programm installieren, aktualisieren und entfernen; ein eigenes Setup ist nicht mehr nötig.
- KI-Sprachassistent: Bei einem neuen Modellpaket wird nur der geänderte Teil geladen (Sprachmodell oder Laufzeit),
  ein abgebrochener Download des 5-GB-Modells wird fortgesetzt.

### Bedienung
- Bei Molekülen gibt es keine Reaktionsfunktionen mehr (auch nicht im Menü KI, in der Menüleiste und in der
  Befehlssuche). In Schemata bleiben die Molekülwerkzeuge (Struktur, 3D, Spektren, KI-Prüfungen) erhalten: Sie
  untersuchen die ausgewählte Struktur, ohne dass ein eigenes Molekül angelegt werden muss.
- Die Menüs der Werkzeugleiste (Struktur, KI, Reaktion, Zeichenansicht) sehen aus wie die übrigen Schaltflächen.
- Strukturprüfung zeigt die Summenformel mit tiefgestellten Zahlen und die Molmasse mit deutschem Komma.
- Statusleiste bei Schemata: Anzahl der Strukturen statt „Lokaler Chemiekern“. Export-Reiter heißt „Abbildung“.
- Exportgröße der Abbildung in Word stimmt jetzt auch auf Monitoren mit hoher Pixeldichte (vorher bis zu 15 % zu groß).

## 5.5.0 – 18.11.2026

### Word und PowerPoint
- **Strg+C** auf eine ausgewählte Struktur, dann **Strg+V** in Word oder PowerPoint: Die Zeichnung erscheint als scharfe
  Vektorgrafik (EMF) in ihrer echten Größe. ChemDraw fügt dieselbe Auswahl als bearbeitbare Struktur ein (CDX).
- *Bearbeiten → Kopieren als → Bild für Word/PowerPoint* kopiert die ganze Zeichnung. Der Menüpunkt tat bisher nichts.
- Abbildungen behalten die Struktur: Kopiert man eine eingefügte Abbildung aus Word zurück und fügt sie in Molecule Studio
  ein, ist sie wieder bearbeitbar. Exportierte SVG-, PNG- und EMF-Dateien lassen sich über *Öffnen* wieder bearbeiten.

### Export
- SVG ist das Standardformat und wird in Word und PowerPoint jetzt richtig angezeigt. Bisher war die Zeichnung dort
  verschoben, verzerrt und in einer falschen Schrift (verschachtelte SVG-Elemente, Schriftlisten und Textausrichtung,
  die Office nicht versteht). Exportierte SVG enthalten nur noch einfache Pfade und Text mit absoluten Koordinaten.
- PNG und JPEG standardmäßig mit 600 dpi (wählbar 150–1200 dpi), keine sichtbaren Treppenstufen. PDF bleibt Vektorgrafik.
- Neues Format EMF für ältere Office-Versionen und LibreOffice.
- Exportbereich übersichtlicher: „Für Word und PowerPoint kopieren“ oben, Format mit Erklärung, Pixelgröße bei Bildern.
  Bei schmalem Fenster stehen Vorschau und Optionen untereinander statt seitlich abgeschnitten.
- Das Word-Dokument-Format (DOCX mit einer einzelnen Abbildung) entfällt; Kopieren und SVG ersetzen es.

### Zeichnen
- Oxidationszahlen sind halb so groß wie die Atomsymbole. In Projekten aus älteren Versionen waren sie so groß wie die
  Symbole selbst und überdeckten Bindungen.
- Oxidationszahlen, Partialladungen (δ+/δ−) und Ladungszeichen sitzen sofort richtig am Atom, an derselben Stelle,
  an die sie beim Verschieben einrasten. Sie weichen Bindungen, anderen Beschriftungen und Ladungszeichen aus.

### Updates
- Beim Start prüft Molecule Studio, ob es eine neuere Version gibt, und bietet sie an: *Herunterladen* oder
  *Diese Version überspringen*, dazu „Nicht mehr über neue Versionen benachrichtigen“.
- *Einstellungen → Updates* (auch *Hilfe → Nach Updates suchen*) listet alle Versionen, auch ältere, zum Herunterladen.
- Downloads kommen nur über HTTPS und werden vor dem Installieren anhand ihrer SHA-256-Prüfsumme kontrolliert.

### Zuverlässigkeit und Sicherheit
- Stürzt die Oberfläche ab, lädt sie sich neu und übernimmt ungespeicherte Änderungen aus der Wiederherstellung.
- Fehlerprotokoll für die Fehlersuche: *Hilfe → Fehlerprotokoll anzeigen* (bleibt auf dem Rechner).
- Online-KI-Anbieter: Die Adressprüfung erkennt jetzt auch IPv4-in-IPv6-Adressen, Carrier-NAT (100.64.0.0/10)
  und weitere reservierte Bereiche als lokales Netz.
- Exporte werden erst vollständig geschrieben und dann umbenannt; ein Fehler hinterlässt keine halbe Datei.

### Bedienung
- **Befehl suchen (Strg+K)**: alle Werkzeuge und Menübefehle per Name, z. B. „oxid“ → Oxidationszahlen.
- Der Bereich Partialladungen ist bei englischer Oberfläche übersetzt.

## 5.4.0 – 18.11.2026

### Sicherheit der Daten
- Der Projektverlauf ist wieder nützlich. Bisher legte jedes automatische Speichern (etwa jede Sekunde) eine Sicherung an,
  und nur 24 blieben erhalten. Jetzt gilt: jedes manuelle Speichern, beim Autosave höchstens alle 10 Minuten ein Stand,
  ältere Stände werden auf einen pro Stunde bzw. Tag ausgedünnt. Manuelle Stände sind im Verlauf gekennzeichnet.
- Projekte über 8 MB verloren ihre Sicherung sofort wieder. Jetzt bleibt die neueste Sicherung immer erhalten.
- Eine beschädigte Datei `user-files.json` verhindert den Programmstart nicht mehr. Sie wird beiseitegelegt und neu angelegt.
- Schlägt das Speichern fehl, werden die Änderungen als Wiederherstellungsdaten gesichert und beim nächsten Start
  wiederhergestellt. Wiederhergestellte Änderungen gelten als ungespeichert und gehen nicht mehr verloren.
- Ist das zuletzt geöffnete Projekt nicht auffindbar, gibt es einen Hinweis.
- Beim Öffnen eines anderen Projekts und bei „Neues Projekt“ wird gefragt: Speichern, Verwerfen oder Abbrechen.

### Geschwindigkeit
- Die Strukturprüfung nach jeder Änderung braucht ca. 10 ms statt 400 ms, weil zwei dauerhafte Python-Prozesse
  kurze Aufgaben übernehmen. Lange Rechnungen laufen weiterhin isoliert.
- Der lokale KI-Assistent prüft die 5,7 GB große Modelldatei nur noch einmal vollständig. Abbrechen lädt das Modell nicht mehr neu.

### Bedienung
- Statusleiste: Summenformel, Molmasse und Prüfstatus sind immer sichtbar. Eine leere Zeichnung zeigt
  „Keine Struktur gezeichnet“ statt „Prüfung bestanden“. Der Speicherstatus ist korrekt.
- Menüs: *Datei → Zuletzt geöffnet*, *Drucken* (Strg+P), *Exportieren* (Strg+E), *Projektverlauf*; *Bearbeiten → Ausschneiden*,
  *Kopieren als* (SMILES, InChI, InChIKey, MOL V3000/V2000, CDXML); *Ansicht* zoomt die Zeichnung (Strg+0/1/+/−),
  die Oberflächengröße liegt separat; *Hilfe → Handbuch* (F1).
- Doppelklick auf eine `.molstudio`-Datei öffnet sie in Molecule Studio.
- „Einpassen“ vergrößert kleine Moleküle nicht mehr übermäßig.
- Englische Restmeldungen des Zeichen-Editors erscheinen auf Deutsch (z. B. „Kopiert.“, Klammer-Dialog, Spektren).

### Funktionen
- Export: JPEG und Exportvorlagen (Word-Bericht, Fachzeitschrift 1-/2-spaltig, PowerPoint, Lehrfolie, Poster, Web).
- Stoffeigenschaften: H-Brücken-Donoren und -Akzeptoren, drehbare Bindungen, Lipinski-Regel (Ro5).
- Neues Benutzerhandbuch (`docs/Handbuch.html`).

### Installation
- Das Haupt-Setup ist 671 MB statt 976 MB groß. Die KI-Reaktionsmodelle (FlowER, ONNX-Vorläufersuche; ca. 530 MB installiert, 201 MB Setup) sind ein eigenes, optionales Setup.
  Die Quantenchemie bleibt fester Bestandteil. Der KI-Sprachassistent wird weiterhin im Programm eingerichtet.
- Trainingsskripte von FlowER werden nicht mehr ausgeliefert.

### Wartbarkeit
- Der Zeichen-Editor ist ein echter Fork in `octet/` statt ≈ 180 KB Textersetzungen beim Build. Der Haupt-Bundle
  wurde als byte-identisch geprüft. Erstmals ist der Fork per TypeScript prüfbar (`tsconfig.octet.json`).
- Desktop-Hauptprozess lesbar neu gegliedert (`main.cjs`, `chemistry-service.cjs`, `svg-export.cjs`, `recent-files.cjs`).
- Typisierte Desktop-Brücke (`src/studio-api.ts`).
- Ein Prüfbefehl: `scripts\node.cmd scripts\check.cjs`. 161 Unit-Tests, alle grün, und Testdaten liegen bei (`tests/fixtures`).
- Unbenutzter Code (alter Editor, ~83 KB), 152 veraltete Testgenerationen, 65 Einmalskripte, 74 Berichte und alte
  Forschungskopien (226 MB) liegen jetzt im Archiv außerhalb des Projekts.
- Neue Doku: `README.md`, `ENTWICKLUNG.md`, `octet/STUDIO-FORK.md`.
