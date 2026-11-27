Molecule Studio 4.3 – zusätzliche Reaktionskomponenten

Die Anwendung verwendet einen eigenen lokalen Adapter für die veröffentlichte USPTO-Expansionspolicy aus dem AiZynthFinder-Umfeld. AiZynthFinder als vollständige Plattform ist nicht Teil dieser Installation. Die Originaldateien werden unverändert mitgeliefert.

- USPTO-based ONNX models. Lakshidaa Saigiridharan, 2023. https://doi.org/10.5281/zenodo.7797465. Verwendet: uspto_model.onnx. Lizenz laut Originalmetadaten: Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/ und https://creativecommons.org/licenses/by/4.0/legalcode.
- PaRoutes 2.0 and USPTO-based models. Samuel Genheden / AstraZeneca R&D, 2022. https://doi.org/10.5281/zenodo.7341155. Verwendet: uspto_unique_templates.csv.gz. Lizenz laut Originalmetadaten und OAI-Eintrag: Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/ und https://creativecommons.org/licenses/by/4.0/legalcode. Keine vollständigen Patentdatensätze oder PaRoutes-Synthesebäume werden mitgeliefert.

Die Lizenz erlaubt das Teilen und Bearbeiten unter Namensnennung, Verweis auf die Lizenz und Kennzeichnung von Änderungen. Die Originalmodell- und Vorlagendateien wurden nicht bearbeitet. Eigene Ergänzungsregeln, die Benutzeroberfläche und die Auswertung des Modells gehören zu Molecule Studio. Modellvorschläge und eine Vorlagen-Rückprüfung sind keine experimentell gesicherten Reaktionen und kein Beleg eines Detailmechanismus.

Software im Ordner runtime/reaction-deps: ONNX Runtime 1.23.2 (MIT), RDChiral 1.1.0 (MIT), coloredlogs 15.0.1 (MIT), humanfriendly 10.0 (MIT), flatbuffers 25.9.23 (Apache-2.0), packaging 25.0 (Apache-2.0 / BSD), protobuf 6.33.5 (BSD). Die jeweils vollständigen Original-Lizenztexte liegen bei den Paketen beziehungsweise deren dist-info-Verzeichnissen. ONNX Runtime enthält zusätzlich eigene Hinweise zu Fremdkomponenten. Versionen und Prüfsummen der beiden Datendateien stehen in reaction-models.json und runtime/reaction-models/manifest.json.

Die bereits vorhandenen Lizenzen für FlowER, PyTorch, RDKit und die übrige Anwendung gelten weiterhin. Die neue Suche führt keine Verbindung zu einem Chemie-Webdienst aus und überträgt keine eingegebenen Strukturen.
