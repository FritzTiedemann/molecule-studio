import { label as tr } from './app-language';
import React, { useEffect, useState } from 'react';
import { Action } from './App';
import { UninstallSettings } from './UninstallSettings';
import type { PanelProps } from './ToolPanels';
const size = (n: number) => (n >= 1024 ** 3 ? (n / 1024 ** 3).toFixed(2) + ' GB' : (n / 1024 ** 2).toFixed(1) + ' MB');
export function StorageSettings(p: PanelProps) {
  const [status, setStatus] = useState<any>(null),
    [busy, setBusy] = useState(false);
  const refresh = () => window.studio.storageStatus().then(setStatus).catch(p.onError);
  useEffect(() => {
    refresh();
  }, []);
  const clear = async () => {
    setBusy(true);
    try {
      setStatus(await window.studio.storageClean());
      p.onNotice(
        tr('Rechencache und verwaiste Arbeitsdaten entfernt.', 'Calculation cache and orphaned working files cleared.'),
      );
    } catch (e) {
      p.onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section>
      <h2>{tr('Speicher und temporäre Daten', 'Storage and temporary files')}</h2>
      <p>
        {tr(
          'Arbeitsdateien werden nach jeder Berechnung entfernt. Wiederverwendbare Ergebnisse bleiben höchstens 14 Tage und zusammen bis 256 MB erhalten. Der Dateiverlauf ist auf 60 Tage und insgesamt 64 MB begrenzt. Während das Programm geöffnet ist, läuft zusätzlich alle fünf Minuten eine automatische Pflege. Laufende Berechnungen bleiben geschützt.',
          'Working files are removed after each calculation. Reusable results stay for up to 14 days within a 256 MB limit. File history is capped at 60 days and 64 MB. Maintenance runs every five minutes and preserves active calculations.',
        )}
      </p>
      {status && (
        <dl className="storage-facts">
          <dt>{tr('Rechencache', 'Calculation cache')}</dt>
          <dd>{size(status.cacheBytes)}</dd>
          <dt>{tr('Laufende Arbeitsdaten', 'Active working files')}</dt>
          <dd>{size(status.workBytes)}</dd>
          <dt>{tr('Dateiverlauf', 'File history')}</dt>
          <dd>{size(status.historyBytes)}</dd>
          <dt>{tr('Optionales lokales Modell', 'Optional local model')}</dt>
          <dd>{size(status.modelBytes)}</dd>
          <dt>{tr('Fortsetzbare Downloads', 'Resumable downloads')}</dt>
          <dd>{size(status.downloadBytes)}</dd>
        </dl>
      )}
      {status?.lastMaintenance && (
        <p className="hint">
          {tr('Letzte Speicherpflege', 'Last maintenance')} ·{' '}
          {new Date(status.lastMaintenance).toLocaleTimeString(tr('de-DE', 'en-GB'))}
        </p>
      )}
      {status?.maintenanceError && (
        <p className="warning">
          {tr('Speicherpflege konnte nicht abgeschlossen werden', 'Maintenance could not finish')} ·{' '}
          {status.maintenanceError}
        </p>
      )}
      <div className="button-row">
        <Action disabled={busy || !!status?.activeJobs} onClick={clear}>
          {tr('Rechencache leeren', 'Clear calculation cache')}
        </Action>
        <button disabled={busy} onClick={refresh}>
          {tr('Speicheranzeige aktualisieren', 'Refresh storage information')}
        </button>
      </div>
      <p className="hint">
        {tr(
          'Projektdateien, Wiederherstellung, Einstellungen, Schlüssel und das installierte Modell werden nicht gelöscht. Ein Modellpaket oder einen angefangenen Download kannst du getrennt in den Assistenteneinstellungen entfernen.',
          'Your projects, recovery files, settings, credentials and installed model are kept. Remove a model or a partial download in the assistant settings.',
        )}
      </p>
      <UninstallSettings {...p} />
    </section>
  );
}
