# Sicherheit und Datenschutz

Kurzüberblick für Anwender und Rechenzentren. Stand: Version 5.6.8.

## Installation
- Installation pro Benutzer nach `%LOCALAPPDATA%\Programs\Molecule Studio`, ohne Administratorrechte (wahlweise für
  alle Benutzer). Mitgeliefert werden eigene Laufzeiten (Python, Java, Psi4); am System wird nichts installiert oder
  verändert. Deinstallation über die Windows-Einstellungen.
- Das Setup ist **nicht** mit einem Herausgeberzertifikat signiert; Windows SmartScreen warnt deshalb. Die SHA-256-Prüfsumme
  jedes Setups steht beim jeweiligen Release.

## Daten
- Projekte liegen dort, wo man sie speichert. Einstellungen, Zwischenspeicher und ein Fehlerprotokoll liegen unter
  `%APPDATA%\Molecule Studio`. Es gibt keine Telemetrie und keine Nutzungsstatistik.
- Ein API-Schlüssel für einen Online-KI-Anbieter (nur wenn man selbst einen einträgt) wird mit Windows-Mitteln
  verschlüsselt gespeichert (Electron `safeStorage`, DPAPI).

## Netzwerk
Ohne eigenes Zutun nimmt das Programm nur Verbindung für die Update-Prüfung auf: zuerst GitHub, wenn GitHub nicht
erreichbar ist, der Ersatzserver unter `molecule-studio.com`. Alles andere geschieht nur, wenn man es einschaltet oder
auswählt:
- Online-Suche und Namensabgleich (PubChem, ChEMBL, NCI-Resolver, Suchseiten im Browser) – Einstellung, Standard aus;
- ein Online-KI-Anbieter – nur nach eigener Einrichtung; Adressen im lokalen Netz werden dabei abgelehnt;
- Downloads optionaler Bausteine (KI-Modelle) – nur auf Knopfdruck.

## Updates
- Die Versionsliste nennt für jede Datei Größe und SHA-256-Prüfsumme; Dateien mit falscher Prüfsumme werden verworfen.
  Nur HTTPS. Die Versionsliste des Ersatzservers ist zusätzlich mit Ed25519 signiert und wird ohne gültige Signatur
  nicht verwendet.
- Ein Update tauscht Dateien erst nach vollständiger Prüfung, mit Sicherung und Rücksprung bei Fehlern. Updates werden
  angeboten, nie ohne Zustimmung installiert.

## Programm
- Electron mit `contextIsolation`, `sandbox` und ohne `nodeIntegration`; strenge Content Security Policy; Navigation,
  neue Fenster und Browser-Berechtigungen (Kamera, Mikrofon, Standort …) sind gesperrt.
- Chemische Rechnungen laufen in eigenen lokalen Prozessen (Python, Java), ohne Netzwerkzugriff, außer bei den oben
  genannten Online-Funktionen.

## Sicherheitslücken melden
Bitte nicht öffentlich als Issue, sondern über die private Meldefunktion des Repositorys
(*Security → Report a vulnerability*) oder über die Kontaktangaben im Impressum von molecule-studio.com.
