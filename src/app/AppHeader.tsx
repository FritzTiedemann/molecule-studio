// The header: brand and version, project name and save location, and the file commands — open, save (its menu:
// new project, recent files, save as, print, project history, show in Explorer), export, settings and help.
// Since 5.6.1 this is the one place for them (there is no Windows menu bar; the shortcuts stay).
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, CircleHelp, Download, FolderOpen, Hexagon, Save, Settings } from 'lucide-react';
import { Action } from '../App';
import { label as t } from '../app-language';
import { studioVersion } from '../version';

type Props = {
  projectName?: string;
  path?: string;
  token?: string;
  /** The open panel, so Settings and Help show as pressed. */
  panel: string;
  hasDrawing: boolean;
  /** File commands: open, save, saveAs, newProject, print. */
  onMenu: (action: string) => void;
  onPanel: (name: string, data?: any) => void;
  onOpenFile: (file: string) => void;
  onError: (error: unknown) => void;
};

export function AppHeader(p: Props) {
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const fileMenu = useRef<HTMLDetailsElement>(null);
  // The file menu closes on a click anywhere else.
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (fileMenu.current && !fileMenu.current.contains(e.target as Node)) fileMenu.current.open = false;
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, []);

  return (
    <header className="app-header">
      <div className="brand">
        <Hexagon size={24} />
        <b>Molecule Studio</b>
        <small>{studioVersion}</small>
      </div>
      <div className="project-heading">
        <span>{p.projectName}</span>
        <small title={p.path}>{p.path || t('Noch kein Speicherort gewählt', 'No save location selected')}</small>
      </div>
      <div className="header-actions">
        <Action icon={FolderOpen} onClick={() => p.onMenu('open')}>
          {t('Öffnen', 'Open')}
        </Action>
        <div className="save-group">
          <Action icon={Save} onClick={() => p.onMenu('save')}>
            {t('Speichern', 'Save')}
          </Action>
          <details
            ref={fileMenu}
            onToggle={e => {
              if ((e.currentTarget as HTMLDetailsElement).open)
                window.studio
                  .recentFiles()
                  .then(setRecentFiles)
                  .catch(() => setRecentFiles([]));
            }}
            onKeyDown={e => {
              if (e.key === 'Escape' && e.currentTarget.open) {
                e.stopPropagation();
                e.currentTarget.open = false;
                e.currentTarget.querySelector('summary')?.focus();
              }
            }}
            onClick={e => {
              if ((e.target as HTMLElement).closest('.menu button')) e.currentTarget.open = false;
            }}
          >
            <summary aria-label={t('Dateimenü', 'File menu')}>
              <ChevronDown size={16} />
            </summary>
            <div className="menu">
              <button onClick={() => p.onMenu('newProject')}>{t('Neues Projekt …', 'New project…')}</button>
              {recentFiles.length > 0 && (
                <>
                  <span className="menu-heading">{t('Zuletzt geöffnet', 'Recent')}</span>
                  {recentFiles.map(file => (
                    <button key={file} title={file} onClick={() => p.onOpenFile(file)}>
                      {file.split(/[\\/]/).pop()}
                    </button>
                  ))}
                  <button
                    className="menu-quiet"
                    onClick={() =>
                      window.studio
                        .recentClear()
                        .then(() => setRecentFiles([]))
                        .catch(p.onError)
                    }
                  >
                    {t('Liste leeren', 'Clear list')}
                  </button>
                  <span className="menu-heading" />
                </>
              )}
              <button onClick={() => p.onMenu('saveAs')}>{t('Speichern unter …', 'Save as…')}</button>
              <button onClick={() => p.onMenu('print')}>{t('Drucken …', 'Print…')}</button>
              <button onClick={() => p.onPanel('history')}>{t('Projektverlauf', 'Project history')}</button>
              <button disabled={!p.path || !p.token} onClick={() => window.studio.reveal(p.token).catch(p.onError)}>
                {t('Im Explorer zeigen', 'Show in File Explorer')}
              </button>
            </div>
          </details>
        </div>
        <Action icon={Download} primary disabled={!p.hasDrawing} onClick={() => p.onPanel('export')}>
          {t('Exportieren', 'Export')}
        </Action>
        <Action
          icon={Settings}
          active={p.panel === 'settings'}
          onClick={() => p.onPanel('settings')}
          title={t('Einstellungen', 'Settings')}
        />
        <Action
          icon={CircleHelp}
          active={p.panel === 'help'}
          onClick={() => p.onPanel('help')}
          title={t('Hilfe, Tastenkürzel und Handbuch (F1)', 'Help, shortcuts and manual (F1)')}
        />
      </div>
    </header>
  );
}
