// Settings → AI: the AI reaction models (FlowER reaction prediction, ONNX precursor search). Installed, updated
// and removed here, in the background and piece by piece (desktop/updates.cjs). Their own setup still works too.
import { useEffect, useState } from 'react';
import { label as tr } from './app-language';
import { useDownloads, megabytes, share } from './downloads';

type MlStatus = {
  installed: boolean;
  root: string;
  version: string;
  available: boolean;
  update: { version: string; changed: string[]; size: number; total: number } | null;
};

export function MlModelsInfo({
  onError,
  onNotice,
}: {
  onError?: (e: unknown) => void;
  onNotice?: (text: string) => void;
}) {
  const [status, setStatus] = useState<MlStatus | null>(null),
    [checking, setChecking] = useState(false);
  const downloads = useDownloads(),
    job = downloads.update?.set === 'ml' ? downloads.update : null;
  const fail = (e: unknown) => onError?.(e);
  const refresh = async () => {
    setChecking(true);
    try {
      // The version list tells what the newest models are; without it only the installed state is known.
      await window.studio.updateCheck().catch(() => null);
      setStatus(await window.studio.mlStatus());
    } catch (e) {
      fail(e);
    } finally {
      setChecking(false);
    }
  };
  useEffect(() => {
    refresh();
  }, []);
  useEffect(() => {
    if (!downloads.update && status) refresh();
  }, [!!job]);
  if (!status)
    return (
      <div className="ai-body ml-models">
        <h3>{tr('KI-Reaktionsmodelle', 'AI reaction models')}</h3>
        <p className="hint">{tr('Wird geprüft …', 'Checking…')}</p>
      </div>
    );
  const start = () =>
    window.studio
      .updateStart('ml')
      .then(() =>
        onNotice?.(
          tr(
            'Die KI-Reaktionsmodelle werden im Hintergrund geladen; der Fortschritt steht in der Statusleiste.',
            'The AI reaction models download in the background; progress is shown in the status bar.',
          ),
        ),
      )
      .catch(fail);
  const remove = async () => {
    if (
      !confirm(
        tr(
          'KI-Reaktionsmodelle von diesem Rechner entfernen? Sie lassen sich jederzeit wieder installieren.',
          'Remove the AI reaction models from this computer? You can install them again at any time.',
        ),
      )
    )
      return;
    try {
      await window.studio.mlRemove();
      await refresh();
      onNotice?.(tr('KI-Reaktionsmodelle entfernt.', 'AI reaction models removed.'));
    } catch (e) {
      fail(e);
    }
  };
  const update = status.update,
    needs = update && update.changed.length > 0;
  return (
    <div className="ai-body ml-models">
      <h3>{tr('KI-Reaktionsmodelle', 'AI reaction models')}</h3>
      <p>
        {tr(
          'Lokale Modelle für die Reaktionsvorhersage (FlowER: sagt Elektronenflüsse und Mechanismusschritte voraus) und die Vorläufersuche (Retrosynthese).' +
            ' Nach der Installation stehen sie unter Reaktion → Reaktion und Mechanismus bereit:' +
            ' „Mit Reaktionsmodell suchen (FlowER, lokal)“, auch ohne KI-Assistent.' +
            ' Mit KI-Assistent kommt „Alle Suchen starten“ hinzu: Regeln, Reaktionsmodell und Assistent, der den wahrscheinlichsten Weg wählt.',
          'Local models for reaction prediction (FlowER: predicts electron flow and mechanism steps) and precursor search (retrosynthesis).' +
            ' Once installed, they are available under Reaction → Reaction and mechanism:' +
            ' “Search with reaction model (FlowER, local)”, also without the AI assistant.' +
            ' With the AI assistant, “Run all searches” is added: rules, reaction model and the assistant choosing the most likely route.',
        )}
      </p>
      {job ? (
        <>
          <p>
            {job.title} · {job.phase === 'download' ? share(job.done, job.total) + ' %' : job.phase}
          </p>
          <div className="update-progress">
            <div style={{ width: share(job.done, job.total) + '%' }} />
            <span>{job.total ? megabytes(job.done) + ' / ' + megabytes(job.total) : ''}</span>
          </div>
          <button onClick={() => window.studio.updateCancel()}>{tr('Abbrechen', 'Cancel')}</button>
        </>
      ) : status.installed ? (
        <>
          <p className="confirmed">
            {tr('Installiert', 'Installed')}
            {status.version ? ' · ' + tr('Stand ', 'version ') + status.version : ''}
          </p>
          {needs && (
            <p>
              {tr(
                'Neue Version verfügbar. Geladen werden nur die geänderten Teile: ',
                'New version available. Only the changed parts are downloaded: ',
              )}
              <b>{megabytes(update!.size)}</b>
            </p>
          )}
          {update && !needs && <p className="hint">{tr('Die Modelle sind aktuell.', 'The models are up to date.')}</p>}
          {!update && status.available && (
            <p className="hint">
              {tr(
                'Ob es neue Modelle gibt, wird beim Aktualisieren geprüft (bei der ersten Prüfung werden die installierten Dateien einmal kontrolliert).',
                'Whether newer models exist is checked when updating (the first check verifies the installed files once).',
              )}
            </p>
          )}
          <div className="button-row">
            {(needs || (!update && status.available)) && (
              <button className="primary" onClick={start}>
                {tr('Aktualisieren', 'Update')}
              </button>
            )}
            <button onClick={remove}>{tr('Entfernen', 'Remove')}</button>
            <button disabled={checking} onClick={refresh}>
              {tr('Erneut prüfen', 'Check again')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">
            {tr(
              'Nicht installiert. Alle übrigen Funktionen arbeiten ohne dieses Paket.',
              'Not installed. Everything else works without this package.',
            )}
          </p>
          {status.available ? (
            <div className="button-row">
              <button className="primary" onClick={start}>
                {tr('Installieren', 'Install')}
                {update ? ' (' + megabytes(update.size) + ')' : ''}
              </button>
            </div>
          ) : (
            <p className="hint">
              {tr(
                'Download nicht verfügbar (keine Internetverbindung oder keine Update-Quelle). Alternativ das Setup „MoleculeStudio-KI-Reaktionsmodelle-Setup“ ausführen.',
                'Download not available (no connection or no update source). Alternatively run the “MoleculeStudio-KI-Reaktionsmodelle-Setup” installer.',
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
