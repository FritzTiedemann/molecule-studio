// Program updates (desktop/updates.cjs): the prompt after start, the download indicator in the status bar and the
// "Updates" settings section. Downloads run in the background; the program stays usable meanwhile.
import React, { useEffect, useState } from 'react';
import { report } from './error-report';
import { label as t } from './app-language';
import { CompactDialog } from './CompactDialog';
import { studioVersion } from './version';
import { downloads, useDownloads, megabytes, share, type UpdateJob } from './downloads';
import type { UpdateCheck, UpdateVersion } from './studio-api';
import './updates.css';

const STARTUP_DELAY_MS = 4000;

type Actions = {
  onError: (e: unknown) => void;
  onNotice: (text: string) => void;
  /** Asks about unsaved changes; false = the user cancelled. */
  beforeInstall: () => Promise<boolean>;
  onOpenSettings?: (tab: string) => void;
};

function ProgressBar({ done, total, label }: { done: number; total: number; label?: string }) {
  const percent = share(done, total);
  return (
    <div className="update-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div style={{ width: percent + '%' }} />
      <span>{label ?? (total ? megabytes(done) + ' / ' + megabytes(total) : '')}</span>
    </div>
  );
}

const phaseText = (job: UpdateJob) =>
  (
    ({
      prepare: t('Wird vorbereitet …', 'Preparing…'),
      scan: t('Installierte Dateien werden geprüft …', 'Checking installed files…'),
      download: t('Wird heruntergeladen', 'Downloading'),
      extract: t('Wird entpackt …', 'Unpacking…'),
      verify: t('Wird geprüft …', 'Verifying…'),
      install: t('Wird installiert …', 'Installing…'),
      done: t('Fertig', 'Done'),
      error: t('Fehlgeschlagen', 'Failed'),
      cancelled: t('Abgebrochen', 'Cancelled'),
    }) as Record<string, string>
  )[job.phase] ?? job.phase;

/** Starts the smallest download that brings this installation to `version`. */
async function startUpdate(version: string, delta: UpdateCheck['delta']) {
  return window.studio.updateStart(delta ? 'program' : 'setup', version);
}

/** Restarts into the downloaded update (after asking about unsaved changes). */
async function applyNow(a: Actions) {
  if (!(await a.beforeInstall())) return;
  await window.studio.updateApply({ restart: true });
}

/** Shown once after start when a newer version is out (unless skipped or notifications are off). */
export function UpdatePrompt({ booted, ...actions }: Actions & { booted: boolean }) {
  const [check, setCheck] = useState<UpdateCheck | null>(null),
    [mute, setMute] = useState(false);
  useEffect(() => {
    if (!booted) return;
    // What the last update did (the updater runs while the program is closed).
    window.studio
      .updateLastResult()
      .then((r: any) => {
        if (!r) return;
        if (r.ok)
          actions.onNotice(
            t('Molecule Studio wurde auf Version ', 'Molecule Studio was updated to version ') +
              r.version +
              t(' aktualisiert.', '.'),
          );
        else
          actions.onError(
            Error(
              t(
                'Das Update konnte nicht installiert werden; die bisherige Version ist unverändert. ',
                'The update could not be installed; the previous version is unchanged. ',
              ) + r.message,
            ),
          );
      })
      .catch(report('Ergebnis des letzten Updates'));
    const timer = setTimeout(() => {
      // Offline or no version list: the automatic check stays silent; the settings show the reason.
      window.studio
        .updateCheck({ startup: true })
        .then((r: UpdateCheck) => {
          if (r.offer && !r.staged) setCheck(r);
        })
        .catch(() => {});
    }, STARTUP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [booted]);
  // offer → downloading (progress bar; "continue in background" hides the dialog) → ready (restart or later).
  const [stage, setStage] = useState<'offer' | 'downloading' | 'ready' | 'setup-ready'>('offer'),
    [hidden, setHidden] = useState(false);
  const state = useDownloads(),
    job = state.update;
  const offer = check?.offer;
  useEffect(() => {
    downloads.setPromptOpen(!!offer && !hidden);
  }, [offer, hidden]);
  // The download ended: staged update, verified setup, or (cancelled/failed) back to the offer.
  useEffect(() => {
    if (stage !== 'downloading' || job || !offer) return;
    if (state.staged === offer.version) {
      setStage('ready');
      return;
    }
    window.studio
      .updateCheck()
      .then((r: UpdateCheck) => {
        const setup = r.versions.find(v => v.version === offer.version)?.files.find(f => f.kind === 'setup');
        setStage(setup?.downloaded ? 'setup-ready' : 'offer');
      })
      .catch(() => setStage('offer'));
  }, [stage, job, state.staged]);
  if (!offer || hidden) return null;
  const close = async (skip: boolean) => {
    try {
      await window.studio.updateSettings({
        ...(mute ? { notify: false } : {}),
        ...(skip ? { skip: offer.version } : {}),
      });
    } catch (e) {
      actions.onError(e);
    }
    setCheck(null);
  };
  const download = async () => {
    try {
      await startUpdate(offer.version, check!.delta);
      setStage('downloading');
    } catch (e) {
      actions.onError(e);
    }
  };
  const minimize = () => {
    setHidden(true);
    actions.onNotice(
      t(
        'Das Update lädt im Hintergrund weiter; Fortschritt und Abbrechen unten in der Statusleiste.',
        'The update keeps downloading in the background; progress and cancel are in the status bar.',
      ),
    );
  };
  const installSetup = async () => {
    try {
      if (await actions.beforeInstall()) await window.studio.updateInstall(offer.version, 'setup');
    } catch (e) {
      actions.onError(e);
    }
  };
  const fullSize = offer.files.find(f => f.kind === 'setup')?.size ?? 0;
  const title = t('Molecule Studio ', 'Molecule Studio ') + offer.version + t(' ist verfügbar', ' is available');
  if (stage === 'downloading')
    return (
      <CompactDialog label={title} onClose={minimize}>
        <div className="update-prompt">
          <h2>
            {t('Update wird geladen', 'Downloading update')} · {offer.version}
          </h2>
          {job ? (
            <>
              <ProgressBar
                done={job.done}
                total={job.total}
                label={
                  job.phase === 'download'
                    ? job.total
                      ? megabytes(job.done) + ' / ' + megabytes(job.total) + ' · ' + share(job.done, job.total) + ' %'
                      : ''
                    : phaseText(job)
                }
              />
              <p className="hint">
                {job.phase === 'download'
                  ? t(
                      'Du kannst weiterarbeiten. Ein abgebrochener Download wird später fortgesetzt.',
                      'You can keep working. A cancelled download continues later.',
                    )
                  : phaseText(job)}
              </p>
            </>
          ) : (
            <p className="hint">{t('Wird abgeschlossen …', 'Finishing…')}</p>
          )}
          <div className="button-row">
            <button className="primary" onClick={minimize}>
              {t('Im Hintergrund weiterladen', 'Continue in background')}
            </button>
            <button onClick={() => window.studio.updateCancel()}>{t('Abbrechen', 'Cancel')}</button>
          </div>
        </div>
      </CompactDialog>
    );
  if (stage === 'ready' || stage === 'setup-ready')
    return (
      <CompactDialog label={title} onClose={() => close(false)}>
        <div className="update-prompt">
          <h2>
            {t('Update ', 'Update ')}
            {offer.version}
            {t(' ist bereit', ' is ready')}
          </h2>
          <p>
            {stage === 'ready'
              ? t(
                  'Alles geladen und geprüft. Das Update wird beim Beenden von Molecule Studio installiert – oder jetzt mit einem Neustart.',
                  'Everything is downloaded and verified. The update installs when you quit Molecule Studio, or now with a restart.',
                )
              : t(
                  'Das Setup ist geladen und geprüft. Beim Installieren wird Molecule Studio geschlossen; ungespeicherte Änderungen kannst du vorher speichern.',
                  'The setup is downloaded and verified. Installing closes Molecule Studio; you can save unsaved changes first.',
                )}
          </p>
          <div className="button-row">
            {stage === 'ready' ? (
              <>
                <button className="primary" onClick={() => applyNow(actions).catch(actions.onError)}>
                  {t('Jetzt neu starten', 'Restart now')}
                </button>
                <button onClick={() => close(false)}>{t('Beim Beenden installieren', 'Install when I quit')}</button>
              </>
            ) : (
              <>
                <button className="primary" onClick={installSetup}>
                  {t('Jetzt installieren', 'Install now')}
                </button>
                <button onClick={() => close(false)}>{t('Später', 'Later')}</button>
              </>
            )}
          </div>
        </div>
      </CompactDialog>
    );
  return (
    <CompactDialog label={title} onClose={() => close(false)}>
      <div className="update-prompt">
        <h2>{title}</h2>
        <p className="hint">
          {t('Installiert: ', 'Installed: ')}
          {studioVersion}
          {offer.date ? ' · ' + t('veröffentlicht am ', 'released on ') + offer.date : ''}
        </p>
        {offer.notes && <div className="update-notes">{offer.notes}</div>}
        <p>
          {check!.delta
            ? t('Geladen werden nur die geänderten Teile: ', 'Only the changed parts are downloaded: ') +
              megabytes(check!.delta.size) +
              t(' statt ', ' instead of ') +
              megabytes(fullSize) +
              '.'
            : t('Download: vollständiges Setup, ', 'Download: complete setup, ') + megabytes(fullSize) + '.'}{' '}
          {t(
            'Du kannst während des Downloads weiterarbeiten; installiert wird beim nächsten Neustart oder Beenden.',
            'You can keep working while it downloads; it installs at the next restart or when you quit.',
          )}
        </p>
        <label className="check">
          <input type="checkbox" checked={mute} onChange={e => setMute(e.target.checked)} />
          {t('Nicht mehr über neue Versionen benachrichtigen', 'Do not notify me about new versions')}
        </label>
        <div className="button-row">
          <button className="primary" onClick={download}>
            {t('Herunterladen', 'Download')}
          </button>
          <button onClick={() => close(true)}>{t('Diese Version überspringen', 'Skip this version')}</button>
          <button onClick={() => close(false)}>{t('Später', 'Later')}</button>
        </div>
        <p className="hint">
          {t(
            'Ältere und neuere Versionen findest du jederzeit unter Einstellungen → Updates.',
            'You can find older and newer versions at any time in Settings → Updates.',
          )}
        </p>
      </div>
    </CompactDialog>
  );
}

/** Status bar: running downloads, finished ones, and the update waiting for a restart. */
export function DownloadIndicator(actions: Actions) {
  const state = useDownloads(),
    [open, setOpen] = useState(false),
    [setupReady, setSetupReady] = useState<{ version: string; kind: string } | null>(null);
  const job = state.update,
    assistant = state.assistant,
    finished = state.finished;
  useEffect(() => {
    if (!finished) return;
    if (finished.phase === 'error')
      actions.onError(Error(finished.title + ': ' + (finished.message || t('Fehlgeschlagen', 'Failed'))));
    else if (finished.phase === 'done') {
      if (finished.set === 'ml')
        actions.onNotice(
          finished.unchanged
            ? t('Die KI-Reaktionsmodelle sind aktuell.', 'The AI reaction models are up to date.')
            : t('KI-Reaktionsmodelle installiert.', 'AI reaction models installed.'),
        );
      // A download that finished in the background offers the next step here (the open update prompt shows it itself).
      else if (finished.set === 'setup') {
        setSetupReady({ version: finished.version, kind: finished.kind });
        if (!downloads.snapshot().promptOpen) setOpen(true);
      } else if (finished.staged && !downloads.snapshot().promptOpen) setOpen(true);
    }
    downloads.acknowledge();
  }, [finished]);
  if (!job && !assistant && !state.staged && !setupReady) return null;
  const percent = job ? share(job.done, job.total) : assistant ? share(assistant.done, assistant.total) : 100;
  const label = job
    ? job.title + ' · ' + (job.phase === 'download' ? percent + ' %' : phaseText(job))
    : assistant
      ? t('KI-Sprachmodell · ', 'AI language model · ') + percent + ' %'
      : state.staged
        ? t('Update ', 'Update ') + state.staged + t(' bereit', ' ready')
        : t('Setup ', 'Setup ') + setupReady!.version + t(' bereit', ' ready');
  return (
    <div className="download-indicator">
      <button
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={(state.staged || setupReady) && !job ? 'ready' : undefined}
      >
        {label}
      </button>
      {open && (
        <div className="download-popover" role="dialog" aria-label={t('Downloads', 'Downloads')}>
          <div className="button-row">
            <b>{t('Downloads', 'Downloads')}</b>
            <button onClick={() => setOpen(false)}>{t('Schließen', 'Close')}</button>
          </div>
          {job && (
            <section>
              <p>
                {job.title} · {phaseText(job)}
              </p>
              {job.total > 0 && <ProgressBar done={job.done} total={job.total} />}
              <button onClick={() => window.studio.updateCancel()}>{t('Abbrechen', 'Cancel')}</button>
              <p className="hint">
                {t(
                  'Abgebrochene Downloads werden später fortgesetzt, nicht neu begonnen.',
                  'Cancelled downloads continue later instead of starting over.',
                )}
              </p>
            </section>
          )}
          {assistant && (
            <section>
              <p>
                {t('KI-Sprachmodell', 'AI language model')}
                {assistant.file ? ' · ' + assistant.file : ''}
              </p>
              <ProgressBar done={assistant.done || 0} total={assistant.total || 0} />
              <button onClick={() => window.studio.aiCancelInstall()}>{t('Abbrechen', 'Cancel')}</button>
            </section>
          )}
          {state.staged && (
            <section>
              <p>
                <b>
                  {t('Update ', 'Update ')}
                  {state.staged}
                  {t(' ist bereit.', ' is ready.')}
                </b>{' '}
                {t(
                  'Es wird beim Beenden von Molecule Studio installiert, oder sofort mit Neustart.',
                  'It installs when you quit Molecule Studio, or right away with a restart.',
                )}
              </p>
              <div className="button-row">
                <button className="primary" onClick={() => applyNow(actions).catch(actions.onError)}>
                  {t('Jetzt neu starten', 'Restart now')}
                </button>
                <button onClick={() => setOpen(false)}>{t('Beim Beenden', 'When I quit')}</button>
              </div>
            </section>
          )}
          {setupReady && (
            <section>
              <p>
                <b>
                  {t('Setup ', 'Setup ')}
                  {setupReady.version}
                  {t(' ist geladen und geprüft.', ' is downloaded and verified.')}
                </b>{' '}
                {t('Beim Installieren wird Molecule Studio geschlossen.', 'Installing closes Molecule Studio.')}
              </p>
              <div className="button-row">
                <button
                  className="primary"
                  onClick={async () => {
                    try {
                      if (setupReady.kind !== 'setup' || (await actions.beforeInstall()))
                        await window.studio.updateInstall(setupReady.version, setupReady.kind);
                    } catch (e) {
                      actions.onError(e);
                    }
                  }}
                >
                  {t('Jetzt installieren', 'Install now')}
                </button>
                <button
                  onClick={() => window.studio.updateReveal(setupReady.version, setupReady.kind).catch(actions.onError)}
                >
                  {t('Im Ordner zeigen', 'Show in folder')}
                </button>
                <button
                  onClick={() => {
                    setSetupReady(null);
                    setOpen(false);
                  }}
                >
                  {t('Später', 'Later')}
                </button>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

/** Settings → Updates: notification switch, manual check, every version for download (also older ones). When GitHub
 *  cannot be reached, "Fallback-Update prüfen" asks the fallback server (desktop/updates.cjs). */
export function UpdateSettings(actions: Actions) {
  const [check, setCheck] = useState<UpdateCheck | null>(null),
    [checking, setChecking] = useState(false),
    [failure, setFailure] = useState('');
  const [notify, setNotify] = useState(true),
    [configured, setConfigured] = useState(true),
    [fallback, setFallback] = useState(false),
    [version, setVersion] = useState('');
  const state = useDownloads();
  // source: 'primary' (GitHub) for "Jetzt nach Updates suchen", 'fallback' for the fallback server; none after a
  // download, so the list comes from where the download came from.
  const [failedSource, setFailedSource] = useState<'primary' | 'fallback' | ''>('');
  const refresh = async (source?: 'primary' | 'fallback') => {
    setChecking(true);
    setFailure('');
    setFailedSource('');
    try {
      // "Jetzt nach Updates suchen": GitHub first, the signed fallback server only when GitHub cannot be reached.
      const r: UpdateCheck = await window.studio.updateCheck(
        source ? { source, orFallback: source === 'primary' } : undefined,
      );
      setCheck(r);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
      setFailedSource(source || 'primary');
    } finally {
      setChecking(false);
    }
  };
  useEffect(() => {
    window.studio
      .updateStatus()
      .then((s: UpdateCheck) => {
        setNotify(s.notify);
        setConfigured(s.configured);
        setFallback(!!s.fallbackConfigured);
        setVersion(s.version);
        if (s.configured) refresh('primary');
      })
      .catch(actions.onError);
  }, []);
  // A finished setup download changes the buttons.
  useEffect(() => {
    if (!state.update && check) refresh();
  }, [!!state.update]);
  const changeNotify = async (on: boolean) => {
    setNotify(on);
    try {
      await window.studio.updateSettings({ notify: on });
    } catch (e) {
      actions.onError(e);
    }
  };
  const compare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const run = (fn: () => Promise<any>) => fn().catch(actions.onError);
  const busy = !!state.update;
  const installSetup = async (v: string, kind = 'setup') => {
    if (kind === 'setup' && !(await actions.beforeInstall())) return;
    await window.studio.updateInstall(v, kind);
  };
  const row = (v: UpdateVersion) => {
    const current = v.version === version,
      newer = compare(v.version, version) > 0,
      setup = v.files.find(f => f.kind === 'setup')!;
    const delta = newer && v.version === check?.latest?.version ? check?.delta : null,
      staged = state.staged === v.version;
    return (
      <li key={v.version} className={current ? 'current' : undefined}>
        <div className="update-head">
          <b>{v.version}</b>
          {v.date && <span>{v.date}</span>}
          {current && <span className="badge">{t('installiert', 'installed')}</span>}
          {check!.skipped.includes(v.version) && (
            <button
              className="link"
              onClick={() =>
                run(async () => {
                  await window.studio.updateSettings({ unskip: v.version });
                  await refresh();
                })
              }
            >
              {t('übersprungen · wieder anzeigen', 'skipped · show again')}
            </button>
          )}
        </div>
        {v.notes && (
          <details>
            <summary>{t('Änderungen', 'Changes')}</summary>
            <div className="update-notes">{v.notes}</div>
          </details>
        )}
        {!current && (
          <div className="update-file">
            {staged ? (
              <>
                <span>{t('Heruntergeladen, wird beim Beenden installiert', 'Downloaded, installs when you quit')}</span>
                <button className="primary" onClick={() => run(() => applyNow(actions))}>
                  {t('Jetzt neu starten', 'Restart now')}
                </button>
              </>
            ) : delta ? (
              <>
                <span>
                  {t('Update (nur Geändertes) · ', 'Update (changes only) · ')}
                  {megabytes(delta.size)}
                </span>
                <button className="primary" disabled={busy} onClick={() => run(() => startUpdate(v.version, delta))}>
                  {t('Herunterladen', 'Download')}
                </button>
              </>
            ) : null}
            {!staged && (
              <>
                <span>
                  {t('Vollständiges Setup · ', 'Complete setup · ')}
                  {megabytes(setup.size)}
                </span>
                {setup.downloaded ? (
                  <>
                    <button onClick={() => run(() => installSetup(v.version))}>{t('Installieren', 'Install')}</button>
                    <button onClick={() => run(() => window.studio.updateReveal(v.version, 'setup'))}>
                      {t('Im Ordner zeigen', 'Show in folder')}
                    </button>
                  </>
                ) : (
                  <button disabled={busy} onClick={() => run(() => window.studio.updateStart('setup', v.version))}>
                    {t('Herunterladen', 'Download')}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </li>
    );
  };
  return (
    <section className="update-settings">
      <h2>{t('Updates', 'Updates')}</h2>
      <p>
        {t('Installierte Version: ', 'Installed version: ')}
        <b>{version}</b>
      </p>
      {!configured ? (
        <p className="hint">
          {t(
            'Für diese Ausgabe ist keine Update-Quelle eingerichtet. Neue Versionen installierst du dann mit einer neueren Setup-Datei; Projekte bleiben an ihrem Speicherort.',
            'No update source is set up for this edition. Install new versions with a newer setup file; projects stay where they are.',
          )}
        </p>
      ) : (
        <>
          <label className="check">
            <input type="checkbox" checked={notify} onChange={e => changeNotify(e.target.checked)} />
            {t(
              'Beim Start nach neuen Versionen suchen und benachrichtigen',
              'Check for new versions at start and notify me',
            )}
          </label>
          <div className="button-row">
            <button disabled={checking} onClick={() => refresh('primary')}>
              {checking ? t('Suche läuft …', 'Checking…') : t('Jetzt nach Updates suchen', 'Check for updates now')}
            </button>
          </div>
          {failure && <p className="warning">{failure}</p>}
          {failure && failedSource === 'primary' && fallback && (
            <div className="update-fallback">
              <p>
                {t(
                  'GitHub ist gerade nicht erreichbar. Du kannst stattdessen den Ersatzserver nach Updates fragen. Seine Versionsliste ist signiert; jede Datei wird wie gewohnt geprüft.',
                  'GitHub cannot be reached right now. You can ask the fallback server for updates instead. Its version list is signed; every file is verified as usual.',
                )}
              </p>
              <button disabled={checking} onClick={() => refresh('fallback')}>
                {t('Fallback-Update prüfen', 'Check fallback server')}
              </button>
            </div>
          )}
          {check?.source === 'fallback' && !failure && (
            <p className="hint">
              {check.primaryFailed
                ? t(
                    'GitHub ist gerade nicht erreichbar, deshalb wurde der Ersatzserver gefragt (signierte Versionsliste). Downloads kommen von dort.',
                    'GitHub cannot be reached right now, so the fallback server was asked (signed version list). Downloads come from there.',
                  )
                : t(
                    'Quelle: Ersatzserver (signierte Versionsliste). Downloads kommen von dort.',
                    'Source: fallback server (signed version list). Downloads come from there.',
                  )}
            </p>
          )}
          {state.update && (
            <ProgressBar
              done={state.update.done}
              total={state.update.total}
              label={state.update.title + ' · ' + phaseText(state.update)}
            />
          )}
          {check &&
            (check.latest && compare(check.latest.version, version) > 0 ? (
              <p className="update-state">
                {t('Neuere Version verfügbar: ', 'Newer version available: ')}
                <b>{check.latest.version}</b>
              </p>
            ) : (
              <p className="update-state">
                {t('Du verwendest die neueste Version.', 'You are using the latest version.')}
              </p>
            ))}
          {check && check.versions.length > 0 && (
            <>
              <h3>{t('Alle Versionen', 'All versions')}</h3>
              <p className="hint">
                {t(
                  'Updates laden nur die geänderten Programmteile und werden beim Beenden installiert. Ältere Versionen installierst du mit ihrem vollständigen Setup; Projekte, die mit einer neueren Version gespeichert wurden, lassen sich darin unter Umständen nicht öffnen.',
                  'Updates download only the changed parts and install when you quit. Older versions install with their complete setup; projects saved with a newer version may not open in them.',
                )}
              </p>
              <ul className="update-list">{check.versions.map(row)}</ul>
            </>
          )}
          <p className="hint">
            {t(
              'Die Suche fragt nur die Versionsliste ab und sendet keine persönlichen Daten. Jede Datei wird vor dem Installieren anhand ihrer Prüfsumme kontrolliert. Vollständige Setups liegen im Ordner „Downloads\\Molecule Studio“.',
              'Checking only fetches the version list and sends no personal data. Every file is verified by checksum before installing. Complete setups are saved in “Downloads\\Molecule Studio”.',
            )}
          </p>
        </>
      )}
    </section>
  );
}
