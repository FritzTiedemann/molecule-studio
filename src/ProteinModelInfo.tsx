// Settings → AI: the local protein structure model (ESMFold, desktop/protein-model.cjs). Downloaded only here, on the
// user's click, from the original sources with fixed checksums; it predicts 3D structures in the polymer editor
// without sending the sequence anywhere.
import { useEffect, useState } from 'react';
import { label as tr } from './app-language';

type Status = {
  installed: boolean;
  name: string;
  size: number;
  license: string;
  root: string;
  busy: boolean;
  job: { phase: string; done: number; total: number; file: string; error?: string } | null;
};
const gb = (n: number) => (n / 1024 ** 3).toLocaleString(tr('de-DE', 'en-US'), { maximumFractionDigits: 1 }) + ' GB';

export function ProteinModelInfo({
  onError,
  onNotice,
}: {
  onError?: (e: unknown) => void;
  onNotice?: (s: string) => void;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => {
    window.studio.proteinModel('status').then(setStatus).catch(onError);
    return window.studioEvents.onProteinModel((s: Status) => setStatus(s));
  }, []);
  if (!status) return null;
  const job = status.job,
    running = job && !job.error;
  const act = (action: string, done?: string) =>
    window.studio
      .proteinModel(action)
      .then((s: Status) => {
        setStatus(s);
        if (done) onNotice?.(done);
      })
      .catch(onError);
  return (
    <div className="ai-body protein-model">
      <h3>{tr('Proteinstruktur-Modell (ESMFold)', 'Protein structure model (ESMFold)')}</h3>
      <p className="hint">
        {tr(
          'Sagt im Polymer-Editor die 3D-Struktur eines Proteins aus seiner Sequenz voraus – auf diesem Rechner, ohne Internet. ESMFold von Meta (MIT-Lizenz) ' +
            'mit PyTorch und Hugging Face Transformers. Geladen wird direkt aus den Originalquellen (Hugging Face, PyPI, PyTorch) mit festen Prüfsummen.',
          'Predicts the 3D structure of a protein from its sequence in the polymer editor – on this computer, without the internet. ESMFold by Meta (MIT licence) ' +
            'with PyTorch and Hugging Face Transformers. Downloaded straight from the original sources (Hugging Face, PyPI, PyTorch) with fixed checksums.',
        )}
      </p>
      <p className="hint">
        {tr(
          `Download etwa ${gb(status.size)}. Braucht beim Rechnen 12–16 GB Arbeitsspeicher; eine Vorhersage dauert je nach Länge ` +
            `einige Minuten. Ohne das Modell gibt es im Editor die Datenbanksuche und die Online-Vorhersage (bis 400 Aminosäuren).`,
          `Download about ${gb(status.size)}. Needs 12–16 GB of memory while it runs; a prediction takes a few minutes depending on ` +
            `the length. Without the model the editor offers the database search and the online prediction (up to 400 amino acids).`,
        )}
      </p>
      {status.installed && !running ? (
        <div className="button-row">
          <span className="ai-state enabled">{tr('Installiert', 'Installed')}</span>
          <button
            disabled={status.busy}
            onClick={() => act('remove', tr('Proteinstruktur-Modell entfernt.', 'Protein structure model removed.'))}
          >
            {tr('Entfernen', 'Remove')}
          </button>
        </div>
      ) : running ? (
        <div className="button-row">
          <progress max={job!.total} value={job!.done} style={{ flex: 1 }} />
          <span className="hint">
            {job!.phase === 'extract' ? tr('Entpackt ', 'Unpacking ') : tr('Lädt ', 'Downloading ')}
            {gb(job!.done)} / {gb(job!.total)}
          </span>
          <button onClick={() => act('cancel')}>{tr('Abbrechen', 'Cancel')}</button>
        </div>
      ) : (
        <div className="button-row">
          <button className="primary" onClick={() => act('install')}>
            {tr(`Herunterladen und installieren (${gb(status.size)})`, `Download and install (${gb(status.size)})`)}
          </button>
          {job?.error && <span className="warning">{job.error}</span>}
        </div>
      )}
      <p className="hint">
        {tr('Speicherort: ', 'Location: ')}
        <code>{status.root}</code>
        {tr(
          ' · Ein abgebrochener Download setzt beim nächsten Mal fort.',
          ' · A cancelled download resumes next time.',
        )}
      </p>
    </div>
  );
}
