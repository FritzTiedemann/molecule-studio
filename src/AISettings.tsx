import { label as tr } from './app-language';
import { StudioSwitch } from './StudioSwitch';
import { MlModelsInfo } from './MlModelsInfo';
import { ProteinModelInfo } from './ProteinModelInfo';
import React, { useEffect, useState } from 'react';
import { Download, Trash2, Check, Square, ShieldCheck, Monitor, Cloud, Power } from 'lucide-react';
import { Action, Field } from './App';
import type { PanelProps } from './ToolPanels';
import './ai-settings.css';

export function useAssistantStatus(onError?: (e: any) => void) {
  const [status, setStatus] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    window.studio
      .aiStatus()
      .then((s: any) => {
        if (alive) setStatus(s);
      })
      .catch((e: any) => {
        if (alive) onError?.(e);
      });
    const off = window.studioEvents.onAiStatus((s: any) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  return status;
}
const phaseLabels: Record<string, [string, string]> = {
  idle: ['Bereit', 'Ready'],
  ready: ['Bereit', 'Ready'],
  download: ['Paket wird heruntergeladen', 'Downloading package'],
  extract: ['Laufzeit wird vorbereitet', 'Preparing runtime'],
  checking: ['Modelldateien werden geprüft', 'Checking model files'],
  loading: ['Lokales Modell wird geladen', 'Loading local model'],
  installed: ['Installation abgeschlossen', 'Installation complete'],
  removed: ['Lokales Paket vollständig entfernt', 'Local package removed'],
  removing: ['Lokales Paket wird entfernt', 'Removing local package'],
  cancelled: ['Installation abgebrochen', 'Installation cancelled'],
  error: ['Installation nicht abgeschlossen', 'Installation incomplete'],
  preparing: ['Reaktionsgemisch wird geprüft', 'Checking reaction mixture'],
  steps: ['Mögliche Elementarschritte werden geprüft', 'Checking possible elementary steps'],
  request: ['Modellanfrage läuft', 'Waiting for model'],
  thinking: ['Das Modell prüft den chemischen Kontext', 'Model is checking the chemical context'],
  answering: ['Das Modell formuliert die geprüfte Ausgabe', 'Model is preparing its answer'],
  retrying: ['Erneuter Versuch mit kürzerem Kontext', 'Retrying with shorter context'],
};
export function assistantPhase(status: any) {
  const phase = phaseLabels[status?.activity?.phase];
  const label = phase ? tr(...phase) : tr('Assistent wird vorbereitet', 'Preparing assistant');
  return label + (status?.local?.backend === 'cpu' ? tr(' · CPU, kann länger dauern', ' · CPU, may take longer') : '');
}

export function AISettings(p: PanelProps) {
  const [contextTokens, setContextTokens] = useState(16384);
  const status = useAssistantStatus(p.onError),
    [mode, setMode] = useState('off'),
    [loaded, setLoaded] = useState(false),
    [baseUrl, setBase] = useState('https://api.openai.com/v1'),
    [model, setModel] = useState(''),
    [key, setKey] = useState(''),
    [format, setFormat] = useState('schema'),
    [accelerator, setAccelerator] = useState('cpu'),
    [calls, setCalls] = useState(3),
    [tokens, setTokens] = useState(6144),
    [maxSeconds, setSeconds] = useState(600),
    [thinking, setThinking] = useState(true),
    [thinkingBudget, setThinkingBudget] = useState(2048),
    [busy, setBusy] = useState(false),
    [models, setModels] = useState<string[]>([]);
  useEffect(() => {
    if (status && !loaded) {
      setContextTokens(status.contextTokens || 16384);
      setMode(status.mode);
      setAccelerator(status.recommendedAccelerator || 'cpu');
      setBase(status.online.baseUrl);
      setModel(status.online.model);
      setFormat(status.online.format);
      setCalls(status.maxCalls);
      setTokens(status.maxTokens);
      setSeconds(status.maxSeconds || 600);
      setThinking(status.thinking !== false);
      setThinkingBudget(status.thinkingBudget || 2048);
      setLoaded(true);
    }
  }, [status, loaded]);
  const action = async (work: () => Promise<any>, message: string) => {
    setBusy(true);
    try {
      await work();
      p.onNotice(message);
    } catch (e: any) {
      if (e?.name === 'AbortError' || /abgebrochen|cancelled/i.test(e?.message || ''))
        p.onNotice(tr('Vorgang abgebrochen.', 'Operation cancelled.'));
      else p.onError(e);
    } finally {
      setBusy(false);
    }
  };
  if (!status)
    return (
      <section className="ai-settings">
        <p role="status">{tr('Assistenteneinstellungen werden geladen …', 'Loading assistant settings…')}</p>
      </section>
    );
  const installing = ['download', 'extract'].includes(status.activity.phase),
    active =
      status.mode === 'local'
        ? tr('Lokal aktiviert', 'Local assistant on')
        : status.mode === 'online'
          ? tr('Online aktiviert', 'Online assistant on')
          : tr('Ausgeschaltet', 'Off');
  const save = () =>
    action(
      async () => {
        await window.studio.aiConfigure({
          mode,
          baseUrl,
          model,
          apiKey: key,
          format,
          contextTokens,
          maxCalls: calls,
          maxTokens: tokens,
          maxSeconds,
          thinking,
          thinkingBudget,
        });
        setKey('');
      },
      status.mode === mode
        ? tr('Assistenteneinstellungen gespeichert.', 'Assistant settings saved.')
        : mode === 'off'
          ? tr('Reaktionsassistent ausgeschaltet.', 'Assistant turned off.')
          : tr('Reaktionsassistent aktiviert.', 'Assistant enabled.'),
    );
  return (
    <section className="ai-settings" id="reaction-assistant-settings">
      <div className="ai-heading">
        <div>
          <h2>{tr('KI', 'AI')}</h2>
          <p>
            {tr(
              'Alle KI-Funktionen sind freiwillig und bestehen aus zwei Teilen, die du hier einzeln installierst, aktualisierst und entfernst: den KI-Reaktionsmodellen (Reaktionsvorhersage, Vorläufersuche) und dem KI-Sprachassistenten (Mechanismen bewerten, Strukturen, Namen und Polarität prüfen). Genutzt wird die KI dort, wo sie hilft: Analyse → Prüfung, Namen und Partialladungen sowie Reaktion → Reaktion und Mechanismus. Downloads laufen im Hintergrund, Updates laden nur Geändertes.',
              'All AI features are optional and come in two parts that you install, update and remove here separately: the AI reaction models (reaction prediction, precursor search) and the AI language assistant (judging mechanisms, checking structures, names and polarity). You use it where it helps: Analysis → Check, Names and Partial charges, and Reaction → Reaction and mechanism. Downloads run in the background; updates fetch only what changed.',
            )}
          </p>
        </div>
        <span className={'ai-state ' + (status.enabled ? 'enabled' : '')}>
          {status.enabled ? <Check size={15} /> : <Power size={15} />} {active}
        </span>
      </div>
      <MlModelsInfo onError={p.onError} onNotice={p.onNotice} />
      <ProteinModelInfo onError={p.onError} onNotice={p.onNotice} />
      <div className="ai-body">
        <h3>{tr('KI-Sprachassistent', 'AI language assistant')}</h3>
        <p className="hint">
          {tr(
            'Bewertet Reaktionsmechanismen im Reaktionsplaner und prüft Strukturen, Namen und Polarität. Läuft lokal (Modell Qwen3-8B, etwa 5 GB Download) oder über einen Online-Anbieter mit eigenem API-Schlüssel.',
            'Judges reaction mechanisms in the reaction planner and checks structures, names and polarity. Runs locally (Qwen3-8B model, about 5 GB download) or through an online provider with your own API key.',
          )}
        </p>
      </div>
      <div className="ai-choices" role="group" aria-label={tr('Ausführung des Reaktionsassistenten', 'Assistant mode')}>
        {[
          ['off', tr('Ausgeschaltet', 'Off'), Power],
          ['local', tr('Auf diesem PC', 'On this PC'), Monitor],
          ['online', tr('Online-API', 'Online API'), Cloud],
        ].map(([value, label, Icon]: any) => (
          <button
            key={value}
            aria-pressed={mode === value}
            className={mode === value ? 'selected' : ''}
            disabled={busy || installing}
            onClick={() => setMode(value)}
          >
            <Icon size={20} />
            {label}
          </button>
        ))}
      </div>
      {mode === 'off' && (
        <div className="ai-body">
          <h3>{tr('Du entscheidest über die Aktivierung', 'Assistant is optional')}</h3>
          <p>
            {tr(
              'Ohne Aktivierung startet kein Sprachmodell und es wird keine Reaktion an einen Modellanbieter übertragen. Zeichnen, Strukturprüfung und Export bleiben verfügbar.',
              'Drawing, structure checks and export work with the assistant off. A model starts only after activation.',
            )}
          </p>
          <Action onClick={save} disabled={busy || status.mode === 'off'}>
            {tr('Assistent ausschalten', 'Turn off assistant')}
          </Action>
        </div>
      )}
      {mode === 'local' && (
        <div className="ai-body">
          <h3>{tr('Lokales Modell im Programm installieren', 'Install the local model')}</h3>
          <p>
            {status.local.name} ·{' '}
            {tr(
              'Das Paket enthält seine Laufzeit und wird von Molecule Studio verwaltet.',
              'The package includes its runtime and Molecule Studio manages it.',
            )}
          </p>
          <p className="hint">
            {tr('Einmaliger Download für das gewählte Paket', 'One-time download for the selected package')} ·{' '}
            {((accelerator === 'cpu' ? status.local.cpuDownloadBytes : status.local.downloadBytes) / 1e9).toFixed(1)}{' '}
            GB.{' '}
            {tr(
              'Mindestens 9 GB freier Speicher sind erforderlich. Aktiviere das Modell nach der Installation.',
              'At least 9 GB of free storage is required. Enable the model after installation.',
            )}
          </p>
          {status.local.update && (
            <p className="hint">
              {tr(
                'Für das installierte Modellpaket gibt es eine neue Version. Geladen wird nur, was sich geändert hat: ',
                'A new version of the installed model package is available. Only what changed is downloaded: ',
              )}
              {[
                status.local.update.modelChanged && tr('Sprachmodell', 'language model'),
                status.local.update.runtimeChanged && tr('Laufzeit (llama.cpp)', 'runtime (llama.cpp)'),
              ]
                .filter(Boolean)
                .join(' + ')}{' '}
              · {Math.round(status.local.update.bytes / 1048576)} MB
            </p>
          )}
          {!status.local.installed && (
            <>
              <Field label={tr('Berechnung', 'Compute device')}>
                <select
                  value={accelerator}
                  disabled={busy || installing}
                  onChange={e => setAccelerator(e.target.value)}
                >
                  <option value="cuda">
                    {tr('NVIDIA-Grafikkarte mit CPU-Rückfall', 'NVIDIA GPU with CPU fallback')}
                  </option>
                  <option value="cpu">{tr('Prozessor ohne NVIDIA-Erweiterung', 'CPU only')}</option>
                </select>
              </Field>
              {!installing ? (
                <Action
                  icon={Download}
                  disabled={busy}
                  onClick={() =>
                    action(
                      () => window.studio.aiInstall(accelerator),
                      tr(
                        'Modellpaket installiert. Du kannst den lokalen Assistenten jetzt aktivieren.',
                        'Model package installed. You can now enable the local assistant.',
                      ),
                    )
                  }
                >
                  {status.local.update
                    ? tr('Modellpaket aktualisieren', 'Update model package')
                    : status.local.exists
                      ? tr('Installation fortsetzen', 'Resume installation')
                      : tr('Modellpaket installieren', 'Install model package')}
                </Action>
              ) : (
                <Action icon={Square} onClick={() => window.studio.aiCancelInstall()}>
                  {tr('Installation abbrechen', 'Cancel installation')}
                </Action>
              )}
            </>
          )}
          {((!status.local.installed && accelerator === 'cpu') ||
            status.local.accelerator === 'cpu' ||
            status.local.backend === 'cpu') && (
            <p className="hint">
              {tr(
                'Der Assistent funktioniert auch ohne NVIDIA-Grafikkarte. Auf dem Prozessor können Antworten mehrere Minuten dauern. Unter „Denkzeit“ lässt sich die Wartezeit verlängern.',
                'The assistant also runs on the CPU. Responses can take several minutes. You can increase the limit under Thinking time.',
              )}
            </p>
          )}
          {(installing ||
            ['checking', 'loading', 'removing', 'cancelled', 'error', 'removed', 'installed'].includes(
              status.activity.phase,
            )) && (
            <div className="ai-progress" role="status">
              <b>{assistantPhase(status)}</b>
              {status.activity.total > 0 && (
                <>
                  <progress max={status.activity.total} value={status.activity.done || 0} />
                  <span>
                    {Math.floor((100 * (status.activity.done || 0)) / status.activity.total)} % ·{' '}
                    {((status.activity.done || 0) / 1e9).toFixed(2)} / {(status.activity.total / 1e9).toFixed(2)} GB
                  </span>
                </>
              )}
              {status.activity.message && <p>{status.activity.message}</p>}
            </div>
          )}
          {status.local.installed && (
            <p className="confirmed">
              <Check size={15} /> {tr('Paket installiert', 'Package installed')} ·{' '}
              {status.local.accelerator === 'cuda' ? tr('NVIDIA und CPU', 'NVIDIA and CPU') : 'CPU'} ·{' '}
              {status.local.running
                ? tr(
                    'Modell geladen; Speicherfreigabe nach kurzer Ruhezeit',
                    'Model loaded. Memory is released after a short idle period.',
                  )
                : tr('Modell wird erst bei einer Suche geladen', 'Model loads on the first search')}
            </p>
          )}
          <div className="button-row">
            <Action primary icon={Check} disabled={busy || installing || !status.local.installed} onClick={save}>
              {tr('Lokalen Assistenten aktivieren', 'Enable local assistant')}
            </Action>
            {status.local.exists && (
              <Action
                icon={Trash2}
                disabled={busy || installing}
                onClick={() =>
                  action(
                    () => window.studio.aiRemove(),
                    tr(
                      'Lokales Modell, Laufzeit und zugehörige Downloads wurden entfernt.',
                      'The model, runtime and related downloads were removed.',
                    ),
                  )
                }
              >
                {tr('Lokales Paket vollständig entfernen', 'Remove local package')}
              </Action>
            )}
          </div>
          <p className="hint">
            {tr(
              'Beim Entfernen werden eigene Modellprozesse beendet und Modell, Laufzeit, Archive, temporäre Dateien sowie unvollständige Downloads gelöscht. Deine Zeichnungen bleiben erhalten.',
              'Removing the package stops its processes and clears the model, runtime, archives, temporary files and partial downloads. Your drawings are kept.',
            )}
          </p>
          <details>
            <summary>{tr('Speicherort und Prüfnachweis', 'Storage location and verification')}</summary>
            <p className="selectable-name">{status.local.managedFolder}</p>
            <p>
              {tr(
                'Feste Paketversionen mit SHA-256-Prüfsummen. Die Laufzeit wird ausschließlich für die eigene Anwendung gestartet und beim Beenden geschlossen.',
                'Pinned package versions are checked with SHA-256. The runtime starts for this application and closes when it exits.',
              )}
            </p>
          </details>
        </div>
      )}
      {mode === 'online' && (
        <div className="ai-body">
          <h3>{tr('Online-Anbieter einrichten', 'Set up an online provider')}</h3>
          <p>
            {tr(
              'Beim Suchen werden die Reaktionsstrukturen, Bedingungen und nötigen Fachhinweise an den eingestellten Anbieter übertragen. Die Nutzung kann Kosten verursachen. Es erfolgt kein automatischer Wechsel zu einem anderen Anbieter.',
              'Searches send reaction structures, conditions and relevant chemistry notes to the selected provider. The provider may charge for requests.',
            )}
          </p>
          <Field label={tr('Anbieter', 'Provider')}>
            <select
              value={baseUrl === 'https://api.openai.com/v1' ? 'openai' : 'custom'}
              disabled={busy}
              onChange={e => setBase(e.target.value === 'openai' ? 'https://api.openai.com/v1' : '')}
            >
              <option value="openai">OpenAI</option>
              <option value="custom">
                {tr('Andere kompatible Chat-Completions-API', 'Other compatible Chat Completions API')}
              </option>
            </select>
          </Field>
          <Field label={tr('HTTPS-API-Adresse', 'HTTPS API address')}>
            <input
              value={baseUrl}
              onChange={e => setBase(e.target.value)}
              placeholder="https://anbieter.example/v1"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field label={tr('Modellkennung', 'Model ID')}>
            <input
              list="assistant-models"
              value={model}
              onChange={e => setModel(e.target.value)}
              placeholder={tr('Modellkennung aus deinem Anbieterkonto', 'Model ID from your provider account')}
              autoComplete="off"
              spellCheck={false}
            />
            <datalist id="assistant-models">
              {models.map(m => (
                <option value={m} key={m} />
              ))}
            </datalist>
          </Field>
          <Field label={tr('API-Schlüssel', 'API key')}>
            <input
              type="password"
              value={key}
              onChange={e => setKey(e.target.value)}
              placeholder={
                status.online.keyStored
                  ? tr('Schlüssel gespeichert – leer lassen zum Beibehalten', 'Key saved. Leave this blank to keep it.')
                  : tr('API-Schlüssel einfügen', 'Enter API key')
              }
              autoComplete="new-password"
              spellCheck={false}
            />
          </Field>
          <p className="hint">
            {tr(
              'Der Schlüssel wird mit dem Windows-Schlüsselschutz gespeichert und gehört nicht zur Projektdatei. Er wird nach dem Speichern aus diesem Eingabefeld entfernt.',
              'Windows protects the saved API key. It is stored separately from project files and the field is cleared after saving.',
            )}
          </p>
          <Field label={tr('Ausgabeformat', 'Output format')}>
            <select value={format} onChange={e => setFormat(e.target.value)}>
              <option value="schema">{tr('Striktes JSON-Schema', 'Strict JSON schema')}</option>
              <option value="json">
                {tr('JSON-Modus für andere kompatible Anbieter', 'JSON mode for other compatible providers')}
              </option>
            </select>
          </Field>
          <div className="button-row">
            <Action
              primary
              icon={Check}
              disabled={busy || !baseUrl || !model || (!key && !status.online.keyStored)}
              onClick={save}
            >
              {tr('Online-Assistenten aktivieren', 'Enable online assistant')}
            </Action>
            <Action
              disabled={busy || status.mode !== 'online'}
              onClick={() =>
                action(
                  async () => {
                    const r = await window.studio.aiTestConnection();
                    setModels(r.models);
                  },
                  tr('Anbieter erreichbar. Die Modellliste wurde geladen.', 'Provider reached. Model list loaded.'),
                )
              }
            >
              {tr('Verbindung prüfen', 'Test connection')}
            </Action>
            {status.online.keyStored && (
              <Action
                icon={Trash2}
                disabled={busy}
                onClick={() =>
                  action(
                    () => window.studio.aiForgetKey(),
                    tr(
                      'Zugangsdaten gelöscht und Online-Assistent ausgeschaltet.',
                      'Credentials removed and online assistant disabled.',
                    ),
                  )
                }
              >
                {tr('Zugangsdaten löschen', 'Remove credentials')}
              </Action>
            )}
          </div>
        </div>
      )}
      {mode !== 'off' && (
        <details>
          <summary>{tr('Fachwissen für Namensreaktionen', 'Named reaction reference')}</summary>
          <p>
            {tr(
              'Das optionale RXNO-Lexikon der Royal Society of Chemistry ergänzt passende Reaktionsbegriffe (CC BY 4.0). Der Download von GitHub enthält keine Projektdaten. Er aktiviert kein Modell.',
              'The optional Royal Society of Chemistry RXNO reference supplies reaction terms (CC BY 4.0). Downloading it from GitHub leaves your projects local and the model off.',
            )}
          </p>
          <p>
            {status.glossaryCount
              ? status.glossaryCount + tr(' Definitionen lokal verfügbar.', ' definitions available locally.')
              : tr('Nicht installiert · etwa 0,6 MB.', 'Available to install · about 0.6 MB.')}
          </p>
          <Action
            disabled={busy}
            onClick={() =>
              action(
                () => window.studio.aiGlossary(!status.glossaryCount),
                status.glossaryCount
                  ? tr('Fachwissen entfernt.', 'Reference removed.')
                  : tr('Fachwissen installiert.', 'Reference installed.'),
              )
            }
          >
            {status.glossaryCount
              ? tr('Fachwissen entfernen', 'Remove reference')
              : tr('Fachwissen herunterladen', 'Download reference')}
          </Action>
        </details>
      )}
      {mode !== 'off' && (
        <details className="ai-limits">
          <summary>{tr('Denkzeit, Suchumfang und Grenzen', 'Thinking time, search breadth and limits')}</summary>
          <Field label={tr('Wartezeit pro Suche', 'Time limit per search')}>
            <select value={maxSeconds} onChange={e => setSeconds(Number(e.target.value))}>
              <option value={120}>{tr('Bis 2 Minuten', 'Up to 2 minutes')}</option>
              <option value={300}>{tr('Bis 5 Minuten', 'Up to 5 minutes')}</option>
              <option value={600}>{tr('Bis 10 Minuten · empfohlen', 'Up to 10 minutes · recommended')}</option>
              <option value={1800}>{tr('Bis 30 Minuten', 'Up to 30 minutes')}</option>
            </select>
          </Field>
          <Field label={tr('Höchstens Modellanfragen pro Suche', 'Maximum model requests per search')}>
            <select value={calls} onChange={e => setCalls(Number(e.target.value))}>
              <option value={1}>{tr('1 · Eine Bewertung', '1 · Single assessment')}</option>
              <option value={3}>{tr('3 · Normal', '3 · Standard')}</option>
              <option value={6}>{tr('6 · Gründlich', '6 · Thorough')}</option>
              <option value={12}>{tr('12 · Erweiterte Suche', '12 · Extended search')}</option>
            </select>
          </Field>
          <Field label={tr('Antwortumfang pro Anfrage', 'Response limit per request')}>
            <select value={tokens} onChange={e => setTokens(Number(e.target.value))}>
              <option value={1800}>{tr('Kurz · 1.800 Tokens', 'Short · 1,800 tokens')}</option>
              <option value={4096}>{tr('Kompakt · 4.096 Tokens', 'Compact · 4,096 tokens')}</option>
              <option value={6144}>{tr('Normal · 6.144 Tokens', 'Standard · 6,144 tokens')}</option>
              <option value={8192}>{tr('Ausführlich · 8.192 Tokens', 'Detailed · 8,192 tokens')}</option>
              <option value={12288}>{tr('Sehr ausführlich · 12.288 Tokens', 'Very detailed · 12,288 tokens')}</option>
              <option value={16384}>{tr('16.384 Tokens', '16,384 tokens')}</option>
              <option value={32768}>{tr('32.768 Tokens', '32,768 tokens')}</option>
              <option value={65536}>{tr('65.536 Tokens', '65,536 tokens')}</option>
            </select>
          </Field>
          {mode === 'local' && (
            <>
              <Field label={tr('Lokales Kontextfenster', 'Local context window')}>
                <select value={contextTokens} onChange={e => setContextTokens(Number(e.target.value))}>
                  <option value={16384}>{tr('16.384 Tokens', '16,384 tokens')}</option>
                  <option value={32768}>{tr('32.768 Tokens', '32,768 tokens')}</option>
                </select>
                <small>
                  {tr(
                    'Eingabe, Denken und Antwort teilen sich diesen Speicher. Große Fenster benötigen mehr RAM/VRAM; die Antwort kann kürzer als das gewählte Maximum sein.',
                    'The prompt, reasoning and response share this space. Larger windows need more RAM or VRAM and the response can be shorter than the selected maximum.',
                  )}
                </small>
              </Field>
              <StudioSwitch
                label={tr('Gründlicher lokaler Denkmodus', 'Thorough local reasoning')}
                on={thinking}
                onChange={setThinking}
                showLabel
              />
              <Field label={tr('Lokales Denkbudget', 'Local reasoning budget')}>
                <select
                  value={thinkingBudget}
                  disabled={!thinking}
                  onChange={e => setThinkingBudget(Number(e.target.value))}
                >
                  <option value={1024}>{tr('Kurz · 1.024 Tokens', 'Short · 1,024 tokens')}</option>
                  <option value={2048}>{tr('Normal · 2.048 Tokens', 'Standard · 2,048 tokens')}</option>
                  <option value={4096}>{tr('Gründlich · 4.096 Tokens', 'Thorough · 4,096 tokens')}</option>
                </select>
              </Field>
            </>
          )}
          <p className="hint">
            {tr(
              'Wartezeit ist eine Obergrenze, keine künstliche Verzögerung. Eine Minute oder länger ist bei anspruchsvollen Fällen normal. Du kannst jederzeit abbrechen. Denk- und Antworttext teilen sich das Antwortbudget; der lokale Kontext wird vor jeder Anfrage gezählt. Größere Grenzen können bei Online-Anbietern mehr kosten. Änderungen werden mit dem Aktivierungsknopf gespeichert.',
              'The time limit caps the search. Complex searches can take a minute or more. You can cancel at any time. Reasoning and the response share the token budget. Higher limits can increase online costs. Apply the settings to save changes.',
            )}
          </p>
          <p className="hint">
            {tr(
              'Passende versionierte Fachhinweise werden automatisch aus dem eingebauten Wissensbestand ausgewählt. Mehr Denkzeit und Kontext verbessern nicht jeden Fall; formale Prüfung und KI-Bewertung bleiben getrennt.',
              'Relevant chemistry notes are selected from the built-in reference. Formal checks run independently of the assistant assessment.',
            )}
          </p>
          <Action primary disabled={busy || installing || status.mode !== mode} onClick={save}>
            {tr('Einstellungen anwenden', 'Apply settings')}
          </Action>
        </details>
      )}

      {p.data?.returnPanel && (
        <Action disabled={busy || installing} onClick={() => p.onNavigate(p.data.returnPanel)}>
          {tr('Zur Strukturprüfung', 'Back to structure check')}
        </Action>
      )}
      {p.data?.returnToReaction && (
        <Action disabled={busy || installing} onClick={() => p.onNavigate('analysis')}>
          {tr('Zur Reaktionssuche', 'Back to reaction search')}
        </Action>
      )}
    </section>
  );
}
