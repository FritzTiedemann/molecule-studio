import { label as ui } from './app-language';
import React, { useRef, useState } from 'react';
import { Search, Copy, Check } from 'lucide-react';
import { store } from './store';
import { clone, chemicalStamp } from './core';
import { Action, Field } from './App';
import { useAssistantStatus, assistantPhase } from './AISettings';
import { Busy, useJob } from './ToolPanels';
import type { PanelProps } from './ToolPanels';

export function MoleculeNames(p: PanelProps) {
  const component = store.reaction?.objects.find(row => row.id === store.state.editObjectId);
  const [customName, setCustomName] = useState(component?.name || '');
  const [online, setOnline] = useState(true),
    [aiCheck, setAiCheck] = useState(true),
    status = useAssistantStatus(p.onError),
    review = useJob(p.onError, false, undefined, 'name-review'),
    job = useJob(p.onError, false, undefined, 'names'),
    source = useRef({ stamp: store.graph ? chemicalStamp(store.graph) : '', document: store.state.documentId });
  const identify = async () => {
    if (!store.graph) return;
    review.cancel();
    review.setResult(null);
    const graph = clone(store.graph);
    source.current = { stamp: chemicalStamp(graph), document: store.state.documentId };
    const value = await job.run('identify', { graph, online });
    if (
      value &&
      aiCheck &&
      status?.enabled &&
      source.current.stamp === chemicalStamp(store.graph!) &&
      source.current.document === store.state.documentId
    )
      await review.run('assistantRun', {
        task: 'name-review',
        graph,
        identification: {
          name: value.name,
          iupac: value.iupac,
          source: value.source,
          verification: value.verification,
        },
      });
  };
  const stale =
    !!job.result &&
    (!store.graph ||
      source.current.document !== store.state.documentId ||
      source.current.stamp !== chemicalStamp(store.graph));
  const copy = (text: string) =>
    window.studio
      .clipboardWrite({ text })
      .then(() => p.onNotice(ui('Name kopiert.', 'Name copied.')))
      .catch(p.onError);
  const apply = (alternative?: any, commonName?: string) => {
    if (
      !store.graph ||
      source.current.document !== store.state.documentId ||
      source.current.stamp !== chemicalStamp(store.graph)
    ) {
      p.onError(
        Error(
          ui(
            'Die Struktur wurde verändert. Bitte den Namen erneut prüfen.',
            'The structure has changed. Please check the name again.',
          ),
        ),
      );
      return;
    }
    const result = alternative
      ? {
          ...job.result,
          name: alternative.name,
          iupac: alternative.name,
          source: ui('KI-Vorschlag · unabhängig lokal zurückgeprüft', 'AI suggestion · independently checked locally'),
          verified: true,
          verification: { method: alternative.method, label: alternative.note },
          comparison: { confirmed: false },
        }
      : { ...job.result, name: commonName || job.result.systematicName || job.result.iupac || job.result.name };
    store.change(
      'Bestätigten Namen übernehmen',
      () => {
        if (store.molecule)
          Object.assign(store.molecule, {
            name: result.name,
            iupac: result.iupac,
            source: result.source,
            nameVerified: !!result.verified,
            nameVerification: result.verification,
            nameStale: false,
            onlineName: result.comparison?.confirmed ? result.name : '',
          });
        else if (store.state.editObjectId)
          Object.assign(
            store.reaction!.objects.find(o => o.id === store.state.editObjectId)!,
            {
              name: result.name,
              nameMode: 'assigned',
              label: undefined,
              iupac: result.iupac,
              nameVerification: result.verification,
            },
          );
      },
      false,
    );
    p.onClose();
  };
  const systematic = job.result?.systematicName || job.result?.iupac || job.result?.name;
  const names: any[] = [];
  const seen = new Set([systematic?.toLocaleLowerCase()]);
  for (const row of [
    ...(job.result?.systematicNames || []),
    { name: job.result?.iupac, source: ui('Systematischer Name', 'Systematic name') },
    { name: job.result?.localAlternative?.iupac, source: ui('Lokale Fachbezeichnung', 'Local technical name') },
  ])
    if (row.name && !seen.has(row.name.toLocaleLowerCase())) {
      names.push(row);
      seen.add(row.name.toLocaleLowerCase());
    }
  return (
    <div className="names-panel">
      {component && (
        <form
          className="name-query"
          onSubmit={event => {
            event.preventDefault();
            const name = customName.trim();
            if (!name || store.state.readonly) return;
            try {
              store.change(
                'Struktur benennen',
                () => {
                  const row = store.reaction?.objects.find(row => row.id === component.id);
                  if (!row) return;
                  row.name = name;
                  row.nameMode = 'manual';
                  if (row.showLabel !== false) row.showLabel = true;
                  if (row.label !== undefined) row.label = name;
                },
                false,
              );
              p.onNotice(ui('Name übernommen.', 'Name applied.'));
            } catch (error) {
              p.onError(error);
            }
          }}
        >
          <Field label={ui('Name im Schema', 'Name in scheme')}>
            <input value={customName} maxLength={160} onChange={event => setCustomName(event.target.value)} />
          </Field>
          <button
            type="submit"
            disabled={store.state.readonly || !customName.trim() || customName.trim() === component.name}
          >
            {ui('Namen übernehmen', 'Apply name')}
          </button>
        </form>
      )}
      <div className="name-query">
        <Action icon={Search} primary disabled={job.busy || review.busy || !store.graph} onClick={identify}>
          {ui('Name ermitteln und prüfen', 'Find and verify name')}
        </Action>
        <label className="check">
          <input
            type="checkbox"
            checked={online}
            onChange={e => {
              job.cancel();
              review.cancel();
              review.setResult(null);
              job.setResult(null);
              setOnline(e.target.checked);
            }}
          />
          {ui('Online-Namen automatisch bevorzugen', 'Prefer verified online names')}
        </label>
        {status?.enabled && (
          <label className="check">
            <input
              type="checkbox"
              checked={aiCheck}
              onChange={e => {
                setAiCheck(e.target.checked);
                if (!e.target.checked) {
                  review.cancel();
                  review.setResult(null);
                }
              }}
            />
            {ui('Zusätzlich mit aktiviertem KI-Assistenten prüfen', 'Also check with the AI assistant')}
          </label>
        )}
        <small>
          {online
            ? ui(
                'Strukturabgleich mit PubChem; ohne bestätigten Treffer lokale Benennung.',
                'Compare structures with PubChem and use local naming when no match is confirmed.',
              )
            : ui('Ausschließlich lokale Benennung.', 'Use local naming.')}
        </small>
      </div>
      <Busy
        job={job}
        label={
          online
            ? ui('Online-Namen und Strukturzuordnung prüfen …', 'Checking online names and structure…')
            : ui('Lokalen Namen prüfen …', 'Checking local name…')
        }
      />
      <Busy job={review} label={assistantPhase(status)} />
      {stale && (
        <p className="warning">
          {ui(
            'Die Struktur wurde verändert. Namen bitte erneut prüfen.',
            'The structure changed. Verify the name again.',
          )}
        </p>
      )}
      {job.result && (
        <div className="name-results">
          <section className="name-common">
            <span className="name-eyebrow">{ui('Gebräuchlicher Name', 'Common name')}</span>
            {job.result.commonNames?.length || job.result.commonName ? (
              <>
                <h2 className="selectable-name">{job.result.commonNames?.[0] || job.result.commonName}</h2>
                <div className="button-row">
                  <Action icon={Copy} onClick={() => copy(job.result.commonNames?.[0] || job.result.commonName)}>
                    {ui('Gebräuchlichen Namen kopieren', 'Copy common name')}
                  </Action>
                  <Action
                    onClick={() => {
                      apply(undefined, job.result.commonNames?.[0] || job.result.commonName);
                    }}
                    disabled={stale}
                  >
                    {ui('Als Bezeichnung übernehmen', 'Use common name as label')}
                  </Action>
                </div>
                {job.result.commonNames?.length > 1 && <small>{job.result.commonNames.slice(1).join(' · ')}</small>}
              </>
            ) : (
              <p className="hint">
                {ui(
                  'Kein strukturell zugeordneter gebräuchlicher Name verfügbar.',
                  'No common name with a verified structure match.',
                )}
              </p>
            )}
          </section>
          <section className="name-primary">
            <span className="name-eyebrow">{ui('Systematischer Name', 'Systematic name')}</span>
            <h2 className="selectable-name">{systematic}</h2>
            <div className="button-row">
              <Action icon={Copy} onClick={() => copy(systematic)}>
                {ui('Name kopieren', 'Copy name')}
              </Action>
              <Action icon={Check} primary disabled={stale} onClick={() => apply()}>
                {ui('Bezeichnung übernehmen', 'Use systematic name as label')}
              </Action>
            </div>
            <small className="name-evidence">
              {job.result.verification?.label || ui('Struktur geprüft', 'Structure verified')}
            </small>
          </section>
          <details className="systematic-names">
            <summary>{ui('Weitere systematische Namen', 'Other systematic names')}</summary>
            {names.length ? (
              names.map(row => (
                <article key={row.name}>
                  <div>
                    <b className="selectable-name">{row.name}</b>
                    <small>{row.source}</small>
                  </div>
                  <button
                    aria-label={ui('Kopieren: ', 'Copy: ') + row.name}
                    title={ui('Systematischen Namen kopieren', 'Copy systematic name')}
                    onClick={() => copy(row.name)}
                  >
                    <Copy size={16} />
                    {ui('Kopieren', 'Copy')}
                  </button>
                </article>
              ))
            ) : (
              <p className="hint">
                {job.result.iupac?.toLocaleLowerCase() === job.result.name?.toLocaleLowerCase()
                  ? ui(
                      'Die angezeigte Bezeichnung ist auch der verfügbare systematische Name.',
                      'The displayed name is also the available systematic name.',
                    )
                  : ui(
                      'Keine weiteren strukturell bestätigten Namen verfügbar.',
                      'No other names with a verified structure match.',
                    )}
              </p>
            )}
          </details>

          {job.result.onlineAttempted && !job.result.comparison?.confirmed && (
            <p className="warning">
              {job.result.comparison?.note ||
                ui(
                  'Online-Abgleich nicht verfügbar. Lokalen Namen verwendet.',
                  'Online comparison not available. Local name used.',
                )}
            </p>
          )}
          {review.result && !stale && (
            <details className="name-ai-review" open={review.result.verdict === 'concern'}>
              <summary>
                {ui('KI-Zweitprüfung ·', 'AI second opinion ·')}{' '}
                {review.result.verdict === 'consistent'
                  ? ui('passend', 'consistent')
                  : review.result.verdict === 'concern'
                    ? ui('Einwand prüfen', 'review concern')
                    : ui('Bewertung offen', 'inconclusive')}
              </summary>
              <p>{review.result.reason}</p>
              {review.result.alternatives.map((a: any) => (
                <article key={a.name}>
                  <b className="selectable-name">{a.name}</b>
                  <p className={a.verified ? 'confirmed' : 'warning'}>{a.note}</p>
                  {a.verified && (
                    <Action onClick={() => apply(a)}>
                      {ui('Geprüfte Alternative übernehmen', 'Use verified alternative')}
                    </Action>
                  )}
                </article>
              ))}
              <p className="hint">
                {ui(
                  'Ein KI-Urteil ersetzt keinen unabhängigen Strukturnachweis.',
                  'The AI assessment supplements independent structure verification.',
                )}
              </p>
            </details>
          )}
          <details className="name-proof">
            <summary>{ui('Quellen und Prüfnachweis', 'Sources and verification')}</summary>
            <p>{job.result.source}</p>
            {job.result.cid && <p>PubChem CID {job.result.cid}</p>}
            <p className="hint">
              {job.result.verification?.method === 'coordination-additive'
                ? ui(
                    'Liganden, Donorstellen, Ladungen und die angegebene Konfiguration wurden mit dem vollständigen Strukturgraphen abgeglichen.',
                    'Ligands, donor sites, charges and the given configuration were checked against the complete structure graph.',
                  )
                : job.result.verification?.method === 'opsin-roundtrip'
                  ? ui(
                      'Der Name wurde lokal in die vollständige Struktur zurückübersetzt.',
                      'The name was translated back locally into the complete structure.',
                    )
                  : job.result.verification?.opsin
                    ? ui(
                        'Der Online-Name wurde zusätzlich lokal in eine passende Struktur zurückübersetzt.',
                        'The online name was also translated back locally into a matching structure.',
                      )
                    : job.result.comparison?.confirmed
                      ? ui(
                          'Der vollständige Datenbankdatensatz stimmt mit der Struktur überein. Eine lokale Rückübersetzung dieses Namens wurde nicht bestätigt.',
                          'The complete database record matches the structure. A local back-translation of this name was not confirmed.',
                        )
                      : ui(
                          'Die angegebene lokale Prüfart gilt für die Zusammensetzung; Kristallstruktur und Stabilität folgen daraus nicht.',
                          'The stated local check applies to the composition; crystal structure and stability do not follow from it.',
                        )}
            </p>
            {job.result.notes?.map((n: string, i: number) => (
              <p className="hint" key={i}>
                {n}
              </p>
            ))}
            {job.result.onlineError && <p className="hint">{job.result.onlineError}</p>}
            <p className="hint">
              {ui(
                'Mehrere Namen können korrekt sein. Eine Datenbankbezeichnung ist nicht automatisch der bevorzugte IUPAC-Name.',
                'Several names can be valid. The preferred IUPAC name may differ from the database name.',
              )}
            </p>
          </details>
        </div>
      )}
    </div>
  );
}
