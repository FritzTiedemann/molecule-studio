// Analyse → Eigenschaften and Analyse → Spektren: both are Octet editor panes shown inside the window.
// (Moved out of src/ToolPanels.tsx on 19.11.2026; the panel router stays there.)
import { appLanguage, label } from '../app-language';
import { EditorPane } from '../EditorPane';
import { store } from '../store';
import { Action } from '../App';
import { Download } from 'lucide-react';
import type { PanelProps } from './shared';

export function PropertiesWorkspace(p: PanelProps) {
  const english = appLanguage() === 'en';
  return (
    <>
      <p className="hint">
        {english
          ? 'Formula and mass come from the structure. The other values are model estimates. Solubility, pKa and transition temperatures depend on conditions.'
          : 'Summenformel und Masse stammen aus der Struktur. Die übrigen Werte sind Modellschätzungen. Löslichkeit, pKa und Übergangstemperaturen hängen von den Bedingungen ab.'}
      </p>
      <EditorPane kind="properties" register={p.setOctetPane} />
    </>
  );
}

export function SpectraWorkspace(p: PanelProps) {
  const section = p.data?.spectrum || p.data?.nucleus || (p.data?.mode === 'measured' ? 'measured' : undefined);
  const load = async () => {
    try {
      const file = await window.studio.readSpectrum();
      if (file) p.octet?.current?.importSpectrum(file);
    } catch (error) {
      p.onError(error);
    }
  };
  const subject =
    (store.state.editObjectId && (store.reaction?.objects.find(o => o.id === store.state.editObjectId) as any)?.name) ||
    store.molecule?.name ||
    label('die gewählte Struktur', 'the selected structure');
  const hasMeasured = !!store.graph?.spectra?.length || !!store.reaction?.spectra?.length;
  // Predicted nuclei (octet/src/nmr.ts NUCLEI); any other section is a measured spectrum's kind.
  const measured = section !== undefined && !['1H', '13C', '19F', '31P'].includes(section);
  return (
    <div className="spectra-workspace">
      <Action icon={Download} onClick={load} disabled={store.state.readonly}>
        {label('Messspektrum öffnen …', 'Open measured spectrum…')}
      </Action>
      <p className="hint">
        {p.data?.chooseStructure
          ? label(
              'Für eine Vorhersage wähle eine Struktur im Schema aus und öffne Spektren erneut.',
              'To run a prediction, select a structure in the scheme and reopen Spectra.',
            )
          : // Audit F16: name the structure, the model and where the nucleus and the reliability are chosen and shown.
            label(
              `Vorhersage für „${subject}“ aus Messwerten ähnlicher Atomumgebungen (NMRShiftDB2, HOSE-Codes, lokal). Den Kern oben wählen; „Signaldetails“ zeigt, wie sicher jeder Wert ist.`,
              `Prediction for “${subject}” from measured shifts of similar atom environments (NMRShiftDB2, HOSE codes, local). Choose the nucleus above; “Details” shows how reliable each value is.`,
            )}
      </p>
      {(!measured || hasMeasured) && <EditorPane kind="spectra" section={section} register={p.setOctetPane} />}
    </div>
  );
}
