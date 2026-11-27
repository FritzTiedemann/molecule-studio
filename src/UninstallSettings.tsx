import { label as tr } from './app-language';
import React, { useEffect, useState } from 'react';
import { store } from './store';
import { flushAnalyses } from './analysis-results';
import type { PanelProps } from './ToolPanels';
export function UninstallSettings(p: PanelProps) {
  const [info, setInfo] = useState<any>(null),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    window.studio.uninstallInfo().then(setInfo).catch(p.onError);
  }, []);
  const start = async () => {
    setBusy(true);
    try {
      await flushAnalyses();
      if (store.state.dirty) {
        const choice = await window.studio.closeDecision();
        if (choice === 2) return;
        if (choice === 0 && !(await p.onSave())) return;
      }
      await window.studio.uninstallStart();
    } catch (e) {
      p.onError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="uninstall-settings">
      <h2>{tr('Programm deinstallieren', 'Uninstall program')}</h2>
      <p>
        {tr(
          'Entfernt Molecule Studio und seine erzeugten Daten von diesem Windows-Benutzerkonto.',
          'Remove Molecule Studio and its generated data from this Windows account.',
        )}
      </p>
      {!review ? (
        <button disabled={!info?.available} onClick={() => setReview(true)}>
          {tr('Deinstallation vorbereiten …', 'Prepare uninstall…')}
        </button>
      ) : (
        <div className="uninstall-review" role="region" aria-label={tr('Deinstallation prüfen', 'Review uninstall')}>
          <p>
            {tr(
              'Entfernt werden das Programm, das optionale lokale Modell, Downloads, Rechencache, Dateiverlauf, Wiederherstellung, Einstellungen und gespeicherte API-Schlüssel.',
              'Uninstall removes the program, optional local model, downloads, calculation cache, file history, recovery files, settings and saved API keys.',
            )}
          </p>
          <p>
            <b>
              {tr(
                'Selbst gespeicherte Projekte und Exporte bleiben erhalten.',
                'Your saved projects and exports are kept.',
              )}
            </b>{' '}
            {tr(
              'Unbekannte Dateien bleiben erhalten. Du kannst deine Änderungen speichern, bevor der Windows-Assistent startet und die App geschlossen wird.',
              'Unknown files are kept. You can save your changes before the Windows wizard starts and closes the app.',
            )}
          </p>
          <div className="button-row">
            <button disabled={busy} onClick={start}>
              {tr('Deinstallationsassistent starten', 'Open uninstall wizard')}
            </button>
            <button disabled={busy} onClick={() => setReview(false)}>
              {tr('Abbrechen', 'Cancel')}
            </button>
          </div>
        </div>
      )}
      {info && !info.available && (
        <p className="hint">
          {info.reasonCode === 'not-installed'
            ? tr('Nach Installation mit der Setup-EXE verfügbar.', 'Available after installing from the setup file.')
            : tr(
                'Öffne die installierte Ausgabe, um die Deinstallation zu starten.',
                'Open the installed copy to uninstall the program.',
              )}
        </p>
      )}
    </section>
  );
}
