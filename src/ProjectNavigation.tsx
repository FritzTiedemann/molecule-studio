import { label as ui } from './app-language';
import { label } from './app-language';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Folder,
  FolderPlus,
  FolderOpen,
  Plus,
  Hexagon,
  MoveRight,
  MoreHorizontal,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { store } from './store';
import { CompactDialog } from './CompactDialog';
import { flushAnalyses } from './analysis-results';
import type { Project } from './types';
import './library.css';
import { shownName } from './change-labels';
type Props = {
  onSelected: () => void;
  onNewProject: () => void;
  onError: (e: any) => void;
  onNotice: (s: string) => void;
};
export function ProjectNavigation(p: Props) {
  const s = store.state,
    [query, setQuery] = useState(''),
    [closed, setClosed] = useState<Set<string>>(new Set()),
    [menu, setMenu] = useState<any>(null),
    [edit, setEdit] = useState<any>(null),
    [value, setValue] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    menuRef = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const item = store.graph ? store.molecule : store.reaction,
      folder = item?.folderId;
    if (folder)
      setClosed(old => {
        const n = new Set(old);
        n.delete(s.projectId + '/' + folder);
        return n;
      });
  }, [s.documentId, s.projectId]);
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const outside = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenu(null);
      }
    };
    window.addEventListener('pointerdown', outside);
    return () => window.removeEventListener('pointerdown', outside);
  }, [menu]);
  const open = (data: any, initial = '') => {
    setMenu(null);
    setError('');
    setValue(initial);
    setEdit(data);
  };
  useEffect(() => {
    const handle = (event: Event) => {
      const action = (event as CustomEvent).detail?.action,
        s = store.state;
      if (s.readonly) return;
      if (action === 'new-folder') open({ projectId: s.projectId, action: 'new-folder' });
      else if (action === 'delete') {
        const item = s.kind === 'molecule' ? store.molecule : store.reaction;
        if (item) open({ projectId: s.projectId, action: 'delete', item, kind: s.kind });
      }
    };
    window.addEventListener('studio-library-command', handle);
    return () => window.removeEventListener('studio-library-command', handle);
  }, []);
  const safe = (fn: () => void) => {
    try {
      fn();
      setMenu(null);
    } catch (e) {
      p.onError(e);
    }
  };
  const showMenu = (e: React.MouseEvent, data: any) => {
    e.preventDefault();
    e.stopPropagation();
    trigger.current = e.currentTarget as HTMLElement;
    const b = e.currentTarget.getBoundingClientRect();
    setMenu({
      ...data,
      x: Math.min(b.right, innerWidth - 260),
      y: Math.max(8, Math.min(b.bottom + 4, innerHeight - 330)),
    });
  };
  const add = (projectId: string, kind: 'molecule' | 'schema', folderId?: string) =>
    safe(() => {
      const target = store.libraryProject(projectId);
      if (projectId !== store.state.projectId) {
        const current = target.molecules[0] || target.reactions[0];
        store.select(
          target.molecules.length || !target.reactions.length ? 'molecule' : 'schema',
          current?.id || 'library',
          projectId,
        );
      }
      if (kind === 'molecule') store.addMolecule(undefined, undefined, folderId);
      else store.addReaction(undefined, folderId);
      p.onSelected();
    });
  const drop = (e: React.DragEvent, projectId: string, folderId?: string) => {
    if (!e.dataTransfer.types.includes('application/x-molstudio-drawing')) return;
    e.preventDefault();
    e.stopPropagation();
    safe(() => {
      const raw = e.dataTransfer.getData('application/x-molstudio-drawing');
      if (raw.length > 2000) throw Error(ui('Ungültige Zeichnung.', 'Invalid drawing.'));
      const data = JSON.parse(raw);
      if (data.projectId !== projectId)
        throw Error(
          ui(
            'Zeichnungen innerhalb desselben Projekts in einen Ordner verschieben.',
            'Move drawings into a folder within the same project.',
          ),
        );
      store.moveDrawing(projectId, data.kind, data.id, folderId);
      if (folderId)
        setClosed(old => {
          const n = new Set(old);
          n.delete(projectId + '/' + folderId);
          return n;
        });
    });
  };
  const dragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-molstudio-drawing')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    }
  };
  const row = (project: Project, item: any, kind: 'molecule' | 'schema') => (
    <div
      key={item.id}
      className={'library-row ' + (s.projectId === project.id && s.documentId === item.id ? 'is-selected' : '')}
      data-drawing-id={item.id}
      onKeyDown={e => {
        if (['Delete', 'Backspace'].includes(e.key) && !s.readonly) {
          e.preventDefault();
          e.stopPropagation();
          open({ projectId: project.id, item, kind, action: 'delete' });
        }
      }}
      onContextMenu={e => showMenu(e, { projectId: project.id, item, kind })}
      draggable={!s.readonly}
      onDragStart={e => {
        e.dataTransfer.setData(
          'application/x-molstudio-drawing',
          JSON.stringify({ projectId: project.id, id: item.id, kind }),
        );
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <button
        className={'doc-row ' + (s.projectId === project.id && s.documentId === item.id ? 'selected' : '')}
        onClick={() => {
          store.select(kind, item.id, project.id);
          p.onSelected();
        }}
        title={shownName(item.name)}
      >
        {kind === 'molecule' ? <Hexagon size={15} /> : <MoveRight size={16} />}
        <span>{shownName(item.name)}</span>
      </button>
      <button
        className="library-actions"
        aria-label={ui('Aktionen für ', 'Actions for ') + shownName(item.name)}
        title={ui('Zeichnung verwalten', 'Manage drawing')}
        onClick={e => showMenu(e, { projectId: project.id, item, kind })}
      >
        <MoreHorizontal size={16} />
      </button>
    </div>
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { projectId, action, item, kind, folder } = edit;
      if (action === 'new-folder') {
        const id = store.addFolder(projectId, value);
        setClosed(old => {
          const n = new Set(old);
          n.delete(projectId + '/' + id);
          return n;
        });
      } else if (action === 'rename-folder') store.renameFolder(projectId, folder.id, value);
      else if (action === 'rename') store.renameDrawing(projectId, kind, item.id, value);
      else if (action === 'move') {
        store.moveDrawing(projectId, kind, item.id, value || undefined);
        if (value)
          setClosed(old => {
            const n = new Set(old);
            n.delete(projectId + '/' + value);
            return n;
          });
      } else if (action === 'delete' || action === 'delete-folder') {
        await flushAnalyses();
        const before = s.projectId + '/' + s.documentId;
        if (action === 'delete') store.removeDrawing(projectId, kind, item.id);
        else store.removeFolder(projectId, folder.id);
        if (before !== store.state.projectId + '/' + store.state.documentId) p.onSelected();
        p.onNotice(
          ui('Gelöscht. Über Rückgängig lässt sich dieser Schritt zurücknehmen.', 'Deleted. Use Undo to restore it.'),
        );
      }
      setEdit(null);
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  };
  const text = query.trim().toLocaleLowerCase('de'),
    matches = (name: string) => !text || name.toLocaleLowerCase('de').includes(text),
    editingProject = edit && s.document.projects.find(x => x.id === edit.projectId),
    titles: any = {
      'new-folder': ui('Neuer Ordner', 'New folder'),
      'rename-folder': ui('Ordner umbenennen', 'Rename folder'),
      rename: ui('Zeichnung umbenennen', 'Rename drawing'),
      move: ui('In Ordner verschieben', 'Move to folder'),
      delete: ui('Zeichnung löschen', 'Delete drawing'),
      'delete-folder': ui('Ordner samt Zeichnungen löschen', 'Delete folder and drawings'),
    };
  return (
    <nav
      className="project-nav"
      onKeyDown={e => {
        if (menu && e.key === 'Escape') {
          e.stopPropagation();
          setMenu(null);
          trigger.current?.focus();
        }
      }}
    >
      <div className="nav-title">
        <Folder size={17} />
        <span>{label('Projekte', 'Projects')}</span>
        <button onClick={p.onNewProject} aria-label={label('Neues Projekt', 'New project')}>
          <Plus size={17} />
        </button>
      </div>
      <input
        aria-label={label('Dokumentliste filtern', 'Filter documents')}
        placeholder={label('Zeichnungen oder Ordner filtern …', 'Filter drawings or folders…')}
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      {s.document.projects.map(project => (
        <section key={project.id} data-project-id={project.id}>
          <div className="library-project" onDragOver={dragOver} onDrop={e => drop(e, project.id)}>
            <div className="project-label">{shownName(project.name)}</div>
            <button
              disabled={s.readonly}
              aria-label={ui('Neuer Ordner in ', 'New folder in ') + project.name}
              title={ui('Neuer Ordner', 'New folder')}
              onClick={() => open({ projectId: project.id, action: 'new-folder' })}
            >
              <FolderPlus size={16} />
            </button>
          </div>
          <div
            className="nav-section"
            onDragOver={dragOver}
            onDrop={e => drop(e, project.id)}
            title={ui('Hier ablegen: ohne Ordner', 'Drop here to remove from folder')}
          >
            <span>{label('Moleküle', 'Molecules')}</span>
            <button
              disabled={s.readonly}
              onClick={() => add(project.id, 'molecule')}
              aria-label={label('Molekül anlegen', 'Create molecule')}
            >
              <Plus size={15} />
            </button>
          </div>
          {project.molecules.filter(m => !m.folderId && matches(m.name)).map(m => row(project, m, 'molecule'))}
          <div
            className="nav-section"
            onDragOver={dragOver}
            onDrop={e => drop(e, project.id)}
            title={ui('Hier ablegen: ohne Ordner', 'Drop here to remove from folder')}
          >
            <span>{label('Schemata', 'Schemes')}</span>
            <button
              disabled={s.readonly}
              onClick={() => add(project.id, 'schema')}
              aria-label={label('Schema anlegen', 'Create scheme')}
            >
              <Plus size={15} />
            </button>
          </div>
          {project.reactions.filter(r => !r.folderId && matches(r.name)).map(r => row(project, r, 'schema'))}
          {(project.folders || [])
            .filter(
              f =>
                matches(f.name) ||
                [...project.molecules, ...project.reactions].some(x => x.folderId === f.id && matches(x.name)),
            )
            .map(f => {
              const contents = [
                  ...project.molecules
                    .filter(m => m.folderId === f.id)
                    .map(item => ({ item, kind: 'molecule' as const })),
                  ...project.reactions
                    .filter(r => r.folderId === f.id)
                    .map(item => ({ item, kind: 'schema' as const })),
                ],
                expanded = !!text || !closed.has(project.id + '/' + f.id);
              return (
                <div
                  className="drawing-folder"
                  key={f.id}
                  data-folder-id={f.id}
                  onDragOver={dragOver}
                  onDrop={e => drop(e, project.id, f.id)}
                >
                  <div className="folder-heading">
                    <button
                      className="folder-toggle"
                      aria-expanded={expanded}
                      title={shownName(f.name)}
                      onClick={() =>
                        setClosed(old => {
                          const next = new Set(old),
                            key = project.id + '/' + f.id;
                          next.has(key) ? next.delete(key) : next.add(key);
                          return next;
                        })
                      }
                    >
                      {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      <FolderOpen size={15} />
                      <span>{shownName(f.name)}</span>
                      <small>{contents.length}</small>
                    </button>
                    <button
                      className="library-actions"
                      aria-label={ui('Ordneraktionen für ', 'Folder actions for ') + f.name}
                      title={ui('Ordner verwalten', 'Manage folder')}
                      onClick={e => showMenu(e, { projectId: project.id, folder: f })}
                    >
                      <MoreHorizontal size={16} />
                    </button>
                  </div>
                  {expanded && (
                    <div className="folder-contents">
                      {contents
                        .filter(({ item }) => matches(f.name) || matches(item.name))
                        .map(({ item, kind }) => row(project, item, kind))}
                      {!contents.length && (
                        <span className="folder-empty">{ui('Zeichnungen hier ablegen', 'Drop drawings here')}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </section>
      ))}
      <div className="nav-bottom">
        <span>{label('Lokale Projektdateien', 'Local project files')}</span>
      </div>
      {menu &&
        createPortal(
          <div
            ref={menuRef}
            className="library-menu"
            style={{ left: menu.x, top: menu.y }}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setMenu(null);
                trigger.current?.focus();
              }
            }}
          >
            {menu.folder ? (
              <>
                <button
                  disabled={s.readonly}
                  onClick={() => open({ ...menu, action: 'rename-folder' }, menu.folder.name)}
                >
                  {ui('Ordner umbenennen …', 'Rename folder…')}
                </button>
                <button
                  disabled={s.readonly}
                  onClick={() => {
                    add(menu.projectId, 'molecule', menu.folder.id);
                    setMenu(null);
                  }}
                >
                  {ui('Neues Molekül im Ordner', 'New molecule in folder')}
                </button>
                <button
                  disabled={s.readonly}
                  onClick={() => {
                    add(menu.projectId, 'schema', menu.folder.id);
                    setMenu(null);
                  }}
                >
                  {ui('Neues Schema im Ordner', 'New scheme in folder')}
                </button>
                <button
                  disabled={s.readonly}
                  onClick={() =>
                    safe(() => {
                      store.dissolveFolder(menu.projectId, menu.folder.id);
                      p.onNotice(
                        ui(
                          'Ordner aufgelöst. Seine Zeichnungen bleiben im Projekt.',
                          'Folder removed. Its drawings remain in the project.',
                        ),
                      );
                    })
                  }
                >
                  {ui('Ordner auflösen', 'Ungroup folder')}
                </button>
                <button
                  className="danger-text"
                  disabled={s.readonly}
                  onClick={() => open({ ...menu, action: 'delete-folder' })}
                >
                  {ui('Ordner samt Zeichnungen löschen …', 'Delete folder and drawings…')}
                </button>
              </>
            ) : (
              <>
                <button disabled={s.readonly} onClick={() => open({ ...menu, action: 'rename' }, menu.item.name)}>
                  {ui('Umbenennen …', 'Rename…')}
                </button>
                <button
                  disabled={s.readonly}
                  onClick={() => open({ ...menu, action: 'move' }, menu.item.folderId || '')}
                >
                  {ui('In Ordner verschieben …', 'Move to folder…')}
                </button>
                <button
                  className="danger-text"
                  disabled={s.readonly}
                  onClick={() => open({ ...menu, action: 'delete' })}
                >
                  {ui('Löschen …', 'Delete…')}
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
      {edit && (
        <CompactDialog label={titles[edit.action]} onClose={() => !busy && setEdit(null)}>
          <form className="library-dialog" onSubmit={submit}>
            <h2>{titles[edit.action]}</h2>
            {['delete', 'delete-folder'].includes(edit.action) ? (
              <>
                <p>
                  <b>{edit.item?.name || edit.folder?.name}</b>
                </p>
                <p>
                  {edit.action === 'delete-folder'
                    ? ui(
                        'Der Ordner und alle darin enthaltenen Moleküle und Schemata werden aus diesem Projekt entfernt.',
                        'The folder and all its molecules and schemes will be removed from this project.',
                      )
                    : ui(
                        'Die Zeichnung und ihre gespeicherten Ergebnisse werden aus diesem Projekt entfernt. Unabhängige Kopien in Schemata bleiben erhalten.',
                        'The drawing and its saved results will be removed from this project. Copies in schemes are kept.',
                      )}
                </p>
                <p className="hint">
                  {ui(
                    'Rückgängig stellt die gelöschten Zeichnungen und gespeicherten Ergebnisse wieder her. Deine Projektdatei wird als Ganzes weiterhin gespeichert.',
                    'Undo restores deleted drawings and saved results.',
                  )}
                </p>
              </>
            ) : edit.action === 'move' ? (
              <label className="field">
                <span>{ui('Zielordner', 'Destination folder')}</span>
                <select
                  autoFocus
                  aria-label={ui('Zielordner', 'Destination folder')}
                  value={value}
                  onChange={e => setValue(e.target.value)}
                >
                  <option value="">{ui('Ohne Ordner', 'No folder')}</option>
                  {editingProject?.folders?.map((f: any) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="field">
                <span>Name</span>
                <input
                  autoFocus
                  aria-label="Name"
                  maxLength={160}
                  value={value}
                  onChange={e => setValue(e.target.value)}
                />
              </label>
            )}
            {error && (
              <p className="warning" role="alert">
                {error}
              </p>
            )}
            <div className="button-row">
              <button
                type="button"
                autoFocus={['delete', 'delete-folder'].includes(edit.action)}
                disabled={busy}
                onClick={() => setEdit(null)}
              >
                {ui('Abbrechen', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={busy || (!['delete', 'delete-folder', 'move'].includes(edit.action) && !value.trim())}
                className={['delete', 'delete-folder'].includes(edit.action) ? 'danger-button' : 'primary'}
              >
                {busy
                  ? ui('Wird gespeichert …', 'Saving…')
                  : edit.action === 'delete'
                    ? ui('Zeichnung löschen', 'Delete drawing')
                    : edit.action === 'delete-folder'
                      ? ui('Ordner samt Inhalt löschen', 'Delete folder and contents')
                      : edit.action === 'move'
                        ? ui('Verschieben', 'Move')
                        : edit.action === 'new-folder'
                          ? ui('Ordner erstellen', 'Create folder')
                          : ui('Umbenennen', 'Rename')}
              </button>
            </div>
          </form>
        </CompactDialog>
      )}
    </nav>
  );
}
