'use strict';
// Electron main process: window, menu, files, clipboard, export and the connection to the chemistry workers.
// The renderer reaches these functions only through desktop/preload.cjs (`window.studio.*`).
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Menu,
  clipboard,
  ClipboardItem,
  shell,
  protocol,
  net,
  nativeImage,
  safeStorage,
  session,
} = require('electron');
const fs = require('node:fs/promises');
const fss = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { ManagedStorage } = require('./storage.cjs');
const { ProjectFiles } = require('./files.cjs');
const { RecentFiles } = require('./recent-files.cjs');
const { AIRuntime } = require('./ai-runtime.cjs');
const { runAssistant } = require('./ai-reactions.cjs');
const { ChemistryService, AI_ACTIONS } = require('./chemistry-service.cjs');
const { QuantumService } = require('./quantum-service.cjs');
const { assertSafeSvg, withRenderedSvg } = require('./svg-export.cjs');
const { FORMATS: FIGURE_FORMATS, figureFile, renderPng, pixelSize, payloadOf } = require('./figure-files.cjs');
const { figureToEmf } = require('./emf.cjs');
const { payloadFromEmf, payloadFromPng, payloadFromSvg } = require('./figure-data.cjs');
const { OfficeClipboard } = require('./office-clipboard.cjs');
const { withResolution } = require('./png-resolution.cjs');
const { UpdateService } = require('./updates.cjs');
const { ErrorLog } = require('./error-log.cjs');

const APP_ID = 'org.moleculestudio.desktop';
const MB = 1024 * 1024;
const ML_PACKAGE_NAME = 'Molecule Studio KI-Reaktionsmodelle';

app.setAppUserModelId(APP_ID);
app.setName('Molecule Studio');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
protocol.registerSchemesAsPrivileged([
  { scheme: 'studio', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
if (process.env.MOLECULE_STUDIO_DATA_DIR) app.setPath('userData', path.resolve(process.env.MOLECULE_STUDIO_DATA_DIR));

const root = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
const ownsInstance = app.requestSingleInstanceLock();
const errorLog = new ErrorLog(path.join(app.getPath('userData'), 'logs'));
process.on('uncaughtException', error => errorLog.write('main', error));
process.on('unhandledRejection', error => errorLog.write('main promise', error));

let window,
  files,
  recent,
  ai,
  storage,
  userFiles,
  chemistryService,
  quantumService,
  officeClipboard,
  updates,
  proteinModel;
let allowClose = false;
let quitting = false;
const { language, setLanguage, tr: local } = require('./language.cjs');
// Which drawing is open ('molecule', 'schema' or ''): the AI menu shows reaction features only for schemes;
// molecule features also in schemes (for the selected structure).
let pendingOpen = projectArgument(process.argv);

// ---------------------------------------------------------------------------------------------------------------
// Helpers

/** A .molstudio path given on the command line (double click in Explorer). */
function projectArgument(argv) {
  return argv.slice(1).find(arg => /\.molstudio$/i.test(arg) && fss.existsSync(arg)) || null;
}

/**
 * Folder where the AI reaction models are installed: by their own setup or from Settings → AI (desktop/updates.cjs).
 * Tests use MOLECULE_STUDIO_ML_ADDON_ROOT.
 */
function mlAddonRoot() {
  if (process.env.MOLECULE_STUDIO_TEST && process.env.MOLECULE_STUDIO_ML_ADDON_ROOT)
    return path.resolve(process.env.MOLECULE_STUDIO_ML_ADDON_ROOT);
  return path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'Programs', ML_PACKAGE_NAME);
}

/** Folder of the optional AI reaction models' runtime (…\runtime), or null. */
function mlModelRoot() {
  const candidates = [process.env.MOLECULE_STUDIO_ML_ROOT, path.join(mlAddonRoot(), 'runtime')].filter(Boolean);
  const found = candidates.find(dir => fss.existsSync(path.join(dir, 'prediction-model', 'weights.pt')));
  if (found) return found;
  // A source checkout keeps the models in runtime/.
  return fss.existsSync(path.join(root, 'runtime', 'prediction-model', 'weights.pt'))
    ? path.join(root, 'runtime')
    : null;
}

function runtimeEnv(work) {
  const cache = path.join(app.getPath('userData'), 'cache');
  const env = {
    ...process.env,
    MOLECULE_STUDIO_RUNTIME_ROOT: path.join(root, 'runtime'),
    MOLECULE_STUDIO_CACHE: cache,
    MOLECULE_STUDIO_WORK: work,
    TEMP: work,
    TMP: work,
    TMPDIR: work,
    MPLCONFIGDIR: work,
    HF_HOME: path.join(cache, 'libraries/huggingface'),
    TORCH_HOME: path.join(cache, 'libraries/torch'),
    XDG_CACHE_HOME: path.join(cache, 'libraries'),
    NUMBA_CACHE_DIR: path.join(cache, 'libraries/numba'),
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONNOUSERSITE: '1',
    PYTHONIOENCODING: 'utf-8',
    OMP_NUM_THREADS: '4',
    OPENBLAS_NUM_THREADS: '4',
  };
  const ml = mlModelRoot();
  if (ml) env.MOLECULE_STUDIO_ML_ROOT = ml;
  else delete env.MOLECULE_STUDIO_ML_ROOT;
  delete env.PYTHONHOME;
  delete env.PYTHONPATH;
  return env;
}

/** Registers `studio:<name>`; only the app's own page may call it. */
function handler(name, fn) {
  ipcMain.handle('studio:' + name, async (event, ...args) => {
    if (!event.senderFrame?.url.startsWith('studio://app/'))
      throw Error(local('Unzulässiger Programmaufruf.', 'Invalid program call.'));
    try {
      return await fn(...args);
    } catch (error) {
      errorLog.write(name, error);
      throw error;
    }
  });
}

// The rule-based reaction search (planReaction) and the search with the local reaction model (exploreReaction, FlowER,
// needs the AI reaction models package) need no assistant; only the assistant's own steps do (audit F14/F15: they
// could not be reached without the assistant).
const LOCAL_REACTION_ACTIONS = new Set(['planReaction', 'exploreReaction']);
function chemistry(request) {
  if (AI_ACTIONS.has(request?.action) && !LOCAL_REACTION_ACTIONS.has(request?.action) && !ai?.status().enabled) {
    return Promise.reject(
      Error(
        local(
          'KI-Assistent zuerst in den Einstellungen aktivieren.',
          'Activate the AI assistant in the settings first.',
        ),
      ),
    );
  }
  // Molecular orbitals and the surface potential: one long-lived Psi4 process (desktop/quantum-service.cjs).
  if (quantumService?.handles(request?.action)) return quantumService.run(request);
  return chemistryService.run(request);
}

/**
 * Self-test (Hilfe → Selbsttest, and once shortly after start): the parts the program relies on, checked without
 * touching the user's clipboard or files. Copy and paste broke unnoticed when Electron 45 dropped clipboard.readBuffer;
 * a failing part now shows up here and in the error log.
 */
let selfTestRun = null,
  selfTestLanguage = null;
function selfTest(again = false) {
  // The result texts are in the interface language: after a switch in Settings the check runs again.
  if (selfTestRun && !again && selfTestLanguage === language()) return selfTestRun;
  selfTestLanguage = language();
  selfTestRun = (async () => {
    const results = [];
    const check = async (name, run) => {
      try {
        results.push({ name, ok: true, detail: await run() });
      } catch (error) {
        results.push({ name, ok: false, detail: String(error?.message || error).slice(0, 300) });
        errorLog.write('Selbsttest · ' + name, error);
      }
    };
    const windows = process.platform === 'win32';
    await check(
      local('Zwischenablage lesen (Kopieren und Einfügen)', 'Read the clipboard (copy and paste)'),
      async () => {
        if (!windows) return local('nicht nötig', 'not needed');
        if (!officeClipboard?.available())
          throw Error(local('Hilfsprogramm OfficeClipboard.exe fehlt.', 'The helper OfficeClipboard.exe is missing.'));
        const found = await officeClipboard.readAll();
        return local('lesbar', 'readable') + ' · ' + found.formats.length + ' ' + local('Formate', 'formats');
      },
    );
    await check(local('Bilder für Word und PowerPoint (EMF+)', 'Pictures for Word and PowerPoint (EMF+)'), async () => {
      if (!windows) return local('nicht nötig', 'not needed');
      const emf = await officeClipboard.metafile({ width: 10, height: 10, unit: 'mm', items: [] }, '');
      if (!emf.includes(Buffer.from('EMF+', 'latin1')))
        throw Error(local('Das Bild enthält kein EMF+.', 'The picture holds no EMF+.'));
      return 'EMF+';
    });
    await check(local('Chemie-Rechenkern', 'Chemistry engine'), async () => {
      const result = await chemistryService.run({ action: 'import', text: 'CCO', requestId: 'self-test' });
      if (result?.graph?.atoms?.length !== 3)
        throw Error(local('Ethanol wurde nicht richtig eingelesen.', 'Ethanol was not read correctly.'));
      return local('antwortet', 'responds');
    });
    await check(local('Update-Hilfsprogramm', 'Update helper'), async () => {
      const exe = app.isPackaged
        ? path.join(process.resourcesPath, 'bin', 'StudioUpdater.exe')
        : path.join(root, 'build', 'bin', 'StudioUpdater.exe');
      if (!fss.existsSync(exe))
        throw Error(
          local(
            'StudioUpdater.exe fehlt; Updates werden mit dem vollständigen Setup installiert.',
            'StudioUpdater.exe is missing; updates install with the full setup.',
          ),
        );
      return local('vorhanden', 'present');
    });
    return { at: new Date().toISOString(), version: app.getVersion(), ok: results.every(r => r.ok), results };
  })();
  return selfTestRun;
}

function cancelChemistry(id) {
  chemistryService.cancel(id);
  quantumService?.cancel(id);
}

/** Windows file names must not contain these characters. */
function fileName(name, fallback) {
  const clean = String(name || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  return clean.slice(0, 120) || fallback;
}

// ---------------------------------------------------------------------------------------------------------------
// Files

async function loadChemical(target) {
  await userFiles.protect(target);
  const stat = await fs.stat(target);
  if (!stat.isFile() || stat.size > 20 * MB)
    throw Error(
      local(
        'Die Importdatei ist größer als 20 MB oder nicht lesbar.',
        'The import file is larger than 20 MB or cannot be read.',
      ),
    );
  const extension = path.extname(target).toLowerCase();
  return {
    name: path.basename(target),
    text: await fs.readFile(target, ['.cdx', '.spc'].includes(extension) ? 'base64' : 'utf8'),
    extension,
  };
}

/** A picture exported or copied from Molecule Studio carries its drawing (desktop/figure-data.cjs). */
async function loadFigure(target) {
  await userFiles.protect(target);
  const stat = await fs.stat(target);
  if (!stat.isFile() || stat.size > 40 * MB)
    throw Error(
      local(
        'Die Abbildung ist größer als 40 MB oder nicht lesbar.',
        'The figure is larger than 40 MB or cannot be read.',
      ),
    );
  const bytes = await fs.readFile(target);
  const extension = path.extname(target).toLowerCase();
  const found =
    extension === '.svg'
      ? payloadFromSvg(bytes.toString('utf8'))
      : extension === '.png'
        ? payloadFromPng(bytes)
        : payloadFromEmf(bytes);
  if (!found) {
    throw Error(
      local(
        'Diese Abbildung enthält keine Molecule-Studio-Zeichnung. Nur Abbildungen, die Molecule Studio ab Version 5.5 exportiert hat, lassen sich wieder bearbeiten.',
        'This picture contains no Molecule Studio drawing. Only pictures exported by Molecule Studio 5.5 or later can be edited again.',
      ),
    );
  }
  return { name: found.name || path.basename(target, extension), text: found.octet, extension: '.oct' };
}

async function openPath(target) {
  if (/\.(svg|png|emf)$/i.test(target)) return { drawing: await loadFigure(target) };
  if (/\.(oct|octet|cdxml|cdx|cif|mcif|mmcif)$/i.test(target)) return { drawing: await loadChemical(target) };
  if (/\.ct$/i.test(target)) {
    // A connection table opens as a molfile does (desktop/connection-table.cjs).
    const file = await loadChemical(target);
    const { ctToMolfile } = require('./connection-table.cjs');
    const molfile = ctToMolfile(file.text, local('Das ist keine Connection Table.', 'This is not a connection table.'));
    return { structure: { ...file, text: molfile, extension: '.mol' } };
  }
  if (/\.(mol|sdf|smi|smiles|rxn)$/i.test(target)) return { structure: await loadChemical(target) };
  const opened = await files.open(target);
  await recent.add(opened.path).catch(error => errorLog.write('Zuletzt geöffnet', error));
  updateMenu();
  return opened;
}

async function chooseOpen() {
  const r = await dialog.showOpenDialog(window, {
    title: local('Projekt oder Zeichnung öffnen', 'Open project or drawing'),
    properties: ['openFile'],
    filters: [
      {
        name: local('Projekte, Zeichnungen und Chemiedateien', 'Projects, drawings and chemical files'),
        extensions: [
          'molstudio',
          'json',
          'oct',
          'octet',
          'cdxml',
          'cdx',
          'mol',
          'sdf',
          'smi',
          'smiles',
          'rxn',
          'ct',
          'cif',
          'mcif',
          'mmcif',
          'svg',
          'png',
          'emf',
        ],
      },
      { name: local('Molecule-Studio-Projekte', 'Molecule Studio projects'), extensions: ['molstudio', 'json'] },
      {
        name: local('ChemDraw- und OCT-Zeichnungen', 'ChemDraw and OCT drawings'),
        extensions: ['oct', 'octet', 'cdxml', 'cdx'],
      },
      {
        name: local('Strukturen und Reaktionen', 'Structures and reactions'),
        extensions: ['mol', 'sdf', 'smi', 'smiles', 'rxn'],
      },
      {
        name: local('Abbildungen aus Molecule Studio (SVG, PNG, EMF)', 'Figures from Molecule Studio (SVG, PNG, EMF)'),
        extensions: ['svg', 'png', 'emf'],
      },
    ],
  });
  return r.canceled ? null : openPath(r.filePaths[0]);
}

/** `manual` is false for autosave: autosave keeps fewer restorable versions (see files.cjs). */
async function chooseSave(token, doc, as, manual = true) {
  let savePath;
  if (as || !token) {
    const r = await dialog.showSaveDialog(window, {
      title: local('Projekt speichern', 'Save project'),
      defaultPath:
        files.bindings.get(token)?.path ||
        fileName(doc.projects?.[0]?.name, local('Projekt', 'Project')) + '.molstudio',
      filters: [{ name: local('Molecule-Studio-Projekt', 'Molecule Studio project'), extensions: ['molstudio'] }],
    });
    if (r.canceled) return null;
    savePath = r.filePath;
  }
  const saved = await files.save(token, doc, savePath, { manual: manual !== false });
  if (savePath) {
    await recent.add(saved.path).catch(error => errorLog.write('Zuletzt geöffnet', error));
    updateMenu();
  }
  if (manual !== false) storage.maintain().catch(error => errorLog.write('Speicherpflege', error));
  return saved;
}

// ---------------------------------------------------------------------------------------------------------------
// Export and print

/** EMF+ with anti-aliasing through the Windows helper, or null (then figure-files.cjs writes plain EMF). */
function emfMaker() {
  return officeClipboard?.available() ? (figure, payload) => officeClipboard.metafile(figure, payload) : null;
}

/** Saves a figure (see desktop/figure-files.cjs for the formats). */
async function exportDrawing(o) {
  if (o.image) return saveImage(o);
  const format = FIGURE_FORMATS[o.format] ? o.format : 'svg';
  const { label, extension } = FIGURE_FORMATS[format];
  const r = await dialog.showSaveDialog(window, {
    title: local('Abbildung exportieren', 'Export figure'),
    defaultPath: fileName(o.name, local('Abbildung', 'Figure')) + '.' + extension,
    filters: [{ name: label, extensions: [extension] }],
  });
  if (r.canceled) return null;
  await userFiles.protect(r.filePath);
  const bytes = await figureFile({ ...o, format }, app.getVersion(), { metafile: emfMaker() });
  // Write next to the target first, so a failed export never leaves half a file behind.
  const temporary = r.filePath + '.' + process.pid + '.tmp';
  try {
    await fs.writeFile(temporary, bytes);
    await fs.rename(temporary, r.filePath);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
  return r.filePath;
}

/**
 * Copies a figure for Word and PowerPoint: vector EMF plus a 600-dpi bitmap, the drawing for Molecule Studio and
 * CDX for ChemDraw (desktop/office-clipboard.cjs). Without the helper: PNG with its physical size.
 */
async function copyFigure(o) {
  const svg = assertSafeSvg(o.svg);
  const widthMM = Number(o.widthMM),
    heightMM = Number(o.heightMM);
  if (!(widthMM >= 1 && heightMM >= 1 && widthMM <= 2000 && heightMM <= 2000))
    throw Error(local('Ungültige Abbildungsgröße.', 'Invalid figure size.'));
  const payload = payloadOf(o.drawing, app.getVersion());
  const custom = o.custom && typeof o.custom === 'object' ? o.custom : null;
  if (custom && JSON.stringify(custom).length > 30 * MB)
    throw Error(
      local('Die Auswahl ist zu groß für die Zwischenablage.', 'The selection is too large for the clipboard.'),
    );
  const png = await renderPng({
    svg,
    widthMM,
    heightMM,
    transparent: false,
    size: pixelSize(widthMM, heightMM, 600),
    payload,
  });
  if (officeClipboard?.available()) {
    const cdx =
      typeof custom?.cdx === 'string' && custom.cdx.length < 20 * MB ? Buffer.from(custom.cdx, 'base64') : null;
    try {
      // EMF+ (smooth in Word); if GDI+ fails, the plain metafile is still a sharp vector picture.
      const emf = await officeClipboard.metafile(o.figure, payload).catch(error => {
        errorLog.write('emf+', error);
        return figureToEmf(o.figure, payload);
      });
      await officeClipboard.writeFigure({ emf, png, drawing: custom, cdx });
      return true;
    } catch (error) {
      errorLog.write('clipboard', error);
    }
  }
  const formats = { 'image/png': new Blob([png], { type: 'image/png' }) };
  if (custom)
    formats['web application/x-molstudio'] = new Blob([JSON.stringify(custom)], { type: 'application/x-molstudio' });
  await clipboard.write([new ClipboardItem(formats)]);
  return true;
}

/** The drawing on the clipboard: copied in Molecule Studio, or inside a picture copied from Word or PowerPoint. */
async function clipboardDrawing(items, includePicture) {
  for (const item of items) {
    for (const type of [
      'web application/x-molstudio',
      'electron application/osclipboard;format="application/x-molstudio"',
    ]) {
      if (item.types.includes(type)) return (await item.getType(type)).text();
    }
  }
  // Electron 45 has no clipboard.readBuffer any more: the helper reads the registered formats ("Molecule Studio
  // Drawing", ChemDraw's CDX) and the pictures. Without this, a copy inside Molecule Studio pasted as a picture.
  if (!officeClipboard?.available()) return '';
  const found = await officeClipboard.readAll().catch(error => {
    errorLog.write('clipboard read', error);
    return null;
  });
  if (!found) return '';
  if (found.drawing?.length && found.drawing.length < 30 * MB)
    return found.drawing.toString('utf8').replace(/\0+$/, '');
  if (found.cdx?.length && found.cdx.length < 20 * MB)
    return JSON.stringify({ kind: 'cdx', cdx: found.cdx.toString('base64') });
  if (includePicture) {
    const inside = payloadFromEmf(found.emf) || payloadFromPng(found.png);
    if (inside) return JSON.stringify({ kind: 'octet', octet: inside.octet });
  }
  return '';
}

async function saveImage(o) {
  if (typeof o.image !== 'string' || !o.image.startsWith('data:image/png;base64,') || o.image.length > 30000000)
    throw Error(local('Ungültiges Bild.', 'Invalid image.'));
  const image = nativeImage.createFromDataURL(o.image);
  if (image.isEmpty()) throw Error(local('Ungültiges PNG.', 'Invalid PNG.'));
  const r = await dialog.showSaveDialog(window, {
    title: local('3D-Ansicht speichern', 'Save 3D view'),
    defaultPath: fileName(o.name, '3D-Ansicht') + '.png',
    filters: [{ name: 'PNG', extensions: ['png'] }],
  });
  if (r.canceled) return null;
  await userFiles.protect(r.filePath);
  await fs.writeFile(r.filePath, image.toPNG());
  return r.filePath;
}

/** Prints the drawing through the Windows print dialog, centred on the page. */
async function printDrawing(o) {
  const svg = assertSafeSvg(o?.svg);
  const page = { width: 8.27, height: 11.69 };
  const framed = svg.replace('<svg', '<svg preserveAspectRatio="xMidYMid meet"');
  return withRenderedSvg(
    { svg: framed, width: 794, height: 1123, transparent: false, page },
    output =>
      new Promise((resolve, reject) => {
        output.webContents.print(
          { silent: false, printBackground: true, margins: { marginType: 'default' } },
          (ok, reason) => {
            if (ok || reason === 'cancelled' || reason === 'Print job canceled') resolve(ok);
            else reject(Error(local('Drucken fehlgeschlagen: ', 'Printing failed: ') + reason));
          },
        );
      }),
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Keyboard shortcuts (no Windows menu bar)
//
// Every command has one place in the window (header, toolbar, panels); the menu bar that repeated them is gone
// (design decision). The shortcuts it carried stay: they are matched here, before the page sees the key.
// Ctrl+C/X/V/A and Ctrl+, stay with the page (text fields and the drawing handle them).

const send = (channel, ...args) => {
  if (window && !window.isDestroyed()) window.webContents.send(channel, ...args);
};
const zoomPage = step => {
  const contents = window.webContents;
  contents.setZoomLevel(step === 0 ? 0 : Math.max(-3, Math.min(3, contents.getZoomLevel() + step)));
};
/** key: Ctrl/Shift prefix plus KeyboardEvent.key in lower case. */
const SHORTCUTS = {
  'ctrl+n': 'newProject',
  'ctrl+o': 'open',
  'ctrl+s': 'save',
  'ctrl+shift+s': 'saveAs',
  'ctrl+e': 'export',
  'ctrl+p': 'print',
  'ctrl+z': 'undo',
  'ctrl+y': 'redo',
  'ctrl+shift+z': 'redo',
  'ctrl+k': 'commandPalette',
  f1: 'help',
  'ctrl+0': 'zoom_fit',
  'ctrl+1': 'zoom_actual',
  'ctrl++': 'zoom_in',
  'ctrl+=': 'zoom_in',
  'ctrl+-': 'zoom_out',
  'ctrl+shift+0': () => zoomPage(0),
  'ctrl+shift++': () => zoomPage(0.5),
  'ctrl+shift+-': () => zoomPage(-0.5),
  f11: () => window.setFullScreen(!window.isFullScreen()),
};
const SHIFTED = { '=': '0', ')': '0', '*': '+', _: '-' };
function shortcut(event, input) {
  if (input.type !== 'keyDown' || input.alt || input.meta) return;
  // With Shift the key reports the shifted sign (German layout: Shift+0 is =, Shift++ is *): back to the key's own sign.
  const sign = String(input.key).toLowerCase(),
    base = (input.shift && SHIFTED[sign]) || sign;
  const key = (input.control ? 'ctrl+' : '') + (input.shift ? 'shift+' : '') + base;
  const command = SHORTCUTS[key];
  if (!command) return;
  event.preventDefault();
  if (typeof command === 'function') command();
  else send('studio:menu', command);
}

async function updateMenu() {
  Menu.setApplicationMenu(null);
}

function openManual() {
  // docs/Handbuch.html (German) and docs/Manual.html (English) have the same content.
  const manual = path.join(root, 'docs', local('Handbuch.html', 'Manual.html'));
  if (fss.existsSync(manual)) shell.openPath(manual);
  else send('studio:menu', 'help');
}

// ---------------------------------------------------------------------------------------------------------------
// IPC

function registerHandlers() {
  // Assistant and storage
  handler('aiGlossary', enable => {
    if (typeof enable !== 'boolean') throw Error(local('Ungültige Auswahl.', 'Invalid selection.'));
    return ai.setGlossary(enable);
  });
  handler('aiStatus', async () => {
    const info = await app.getGPUInfo('basic').catch(() => ({}));
    return {
      ...ai.status(),
      recommendedAccelerator: info.gpuDevice?.some(d => Number(d.vendorId) === 0x10de) ? 'cuda' : 'cpu',
    };
  });
  handler('aiConfigure', data => ai.configure(data));
  handler('aiInstall', accelerator => {
    if (!['cpu', 'cuda'].includes(accelerator)) throw Error(local('Laufzeit auswählen.', 'Choose a runtime.'));
    return ai.install(accelerator);
  });
  handler('aiCancelInstall', () => ai.cancelInstall());
  handler('aiRemove', () => ai.remove());
  handler('aiForgetKey', () => ai.forgetKey());
  handler('aiTestConnection', () => ai.testConnection());
  handler('aiRun', request => runAssistant({ runtime: ai, chem: chemistry, cancelChem: cancelChemistry, request }));
  handler('mlModels', () => ({ installed: !!mlModelRoot(), packageName: ML_PACKAGE_NAME }));
  handler('packAnalysis', value => require('./analysis-results.cjs').pack(value));
  handler('unpackAnalysis', record => require('./analysis-results.cjs').unpack(record));
  handler('storageStatus', () => storage.status());
  handler('storageClean', async () => {
    if (ai.installController)
      throw Error(local('Zuerst die Modellinstallation beenden.', 'Finish the model installation first.'));
    await storage.maintain({ clearCache: true });
    return storage.status();
  });

  // Chemistry
  handler('chem', chemistry);
  handler('cancelJob', id => {
    ai.cancel(id);
    cancelChemistry(id);
    return true;
  });

  // Projects and session
  handler('open', chooseOpen);
  handler('openPath', target => {
    if (typeof target !== 'string') throw Error(local('Ungültiger Pfad.', 'Invalid path.'));
    return openPath(target);
  });
  handler('takePendingOpen', () => {
    const file = pendingOpen;
    pendingOpen = null;
    return file;
  });
  handler('recentFiles', () => recent.list());
  handler('save', chooseSave);
  handler('session', async () => {
    const sessionPath = path.join(app.getPath('userData'), 'session.json');
    let saved = {};
    try {
      saved = JSON.parse(await fs.readFile(sessionPath, 'utf8'));
    } catch {
      saved = {};
    }
    const result = {
      selection: saved.selection,
      recovery: saved.recovery,
      recoveryPath: saved.recoveryPath,
      warnings: [],
    };
    if (userFiles.warning) result.warnings.push(userFiles.warning);
    if (saved.lastPath) {
      try {
        result.opened = await files.open(saved.lastPath);
      } catch {
        result.missingPath = saved.lastPath;
      }
    }
    return result;
  });
  const sessionFile = new (require('./session-file.cjs').SessionFile)(
    path.join(app.getPath('userData'), 'session.json'),
  );
  handler('setSession', value => {
    const lastPath = files.bindings.get(value.currentToken)?.path;
    return sessionFile.write({
      lastPath,
      selection: value.selection,
      recovery: value.recovery,
      recoveryPath: value.recovery ? lastPath : undefined,
    });
  });
  handler('history', token => files.history(token));
  handler('restoreHistory', (token, id) => files.restore(token, id));
  handler('reveal', token => {
    const file = files.bindings.get(token)?.path;
    if (file) shell.showItemInFolder(file);
  });
  // Help page (src/ToolPanels.tsx HelpPanel): the manual and the error log folder.
  handler('helpOpen', what => {
    if (what === 'manual') return openManual();
    if (what === 'licenses') return shell.openPath(path.join(root, 'licenses'));
    if (what === 'errorLog') {
      fss.mkdirSync(errorLog.folder, { recursive: true });
      return shell.openPath(errorLog.folder);
    }
    throw Error('Unbekannter Eintrag.');
  });
  handler('recentClear', () => recent.clear());
  handler('selfTest', again => selfTest(again === true));
  // Errors of the interface (src/error-report.ts) into the local log; at most 60 a minute, so a repeating error in a
  // render loop cannot fill the disk.
  let logged = 0,
    logWindow = 0;
  handler('logError', (where, text) => {
    const now = Date.now();
    if (now - logWindow > 60000) {
      logWindow = now;
      logged = 0;
    }
    if (++logged > 60) return false;
    errorLog.write('Oberfläche · ' + String(where).slice(0, 80), String(text).slice(0, 4000));
    return true;
  });

  // Export, print, clipboard, chemical files
  handler('export', exportDrawing);
  handler('print', printDrawing);
  handler('clipboardRead', async ({ includePicture } = {}) => {
    const items = await clipboard.read();
    let text = '';
    for (const item of items) {
      if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
    }
    const custom = await clipboardDrawing(items, includePicture);
    const picture = includePicture && !custom ? items.find(item => item.types.includes('image/png')) : undefined;
    const png = picture && (await picture.getType('image/png'));
    return {
      text,
      custom,
      ...(png && png.size <= 12 * MB ? { picture: Buffer.from(await png.arrayBuffer()).toString('base64') } : {}),
    };
  });
  handler('clipboardWrite', async data => {
    if (data?.figure) return copyFigure(data);
    const formats = { 'text/plain': new Blob([String(data.text || '')], { type: 'text/plain' }) };
    if (data.image) {
      if (
        typeof data.image !== 'string' ||
        !data.image.startsWith('data:image/png;base64,') ||
        data.image.length > 30000000
      )
        throw Error(local('Ungültiges Bild.', 'Invalid image.'));
      // 3D views: 96 dpi unless the caller gives the physical width.
      const png = Buffer.from(data.image.split(',')[1], 'base64');
      formats['image/png'] = new Blob(
        [Number(data.widthMM) > 0 ? withResolution(png, Number(data.widthMM), Number(data.heightMM)) : png],
        { type: 'image/png' },
      );
    }
    if (data.custom)
      formats['web application/x-molstudio'] = new Blob([JSON.stringify(data.custom)], {
        type: 'application/x-molstudio',
      });
    await clipboard.write([new ClipboardItem(formats)]);
    return true;
  });
  handler('readChemical', async () => {
    const r = await dialog.showOpenDialog(window, {
      title: local('Chemiedatei öffnen', 'Open chemical file'),
      properties: ['openFile'],
      filters: [
        {
          name: local('Chemie und Zeichnungen', 'Chemical files and drawings'),
          extensions: ['mol', 'sdf', 'smi', 'smiles', 'rxn', 'oct', 'octet', 'cdxml', 'cdx', 'txt'],
        },
      ],
    });
    return r.canceled ? null : loadChemical(r.filePaths[0]);
  });
  handler('readSpectrum', async () => {
    const r = await dialog.showOpenDialog(window, {
      title: local('Messspektrum öffnen', 'Open measured spectrum'),
      properties: ['openFile'],
      filters: [
        {
          name: local('Spektren (JCAMP-DX, SPC)', 'Spectra (JCAMP-DX, SPC)'),
          extensions: ['jdx', 'dx', 'jcamp', 'spc'],
        },
      ],
    });
    return r.canceled ? null : loadChemical(r.filePaths[0]);
  });
  // The drawing editor's desktop services (Octet 1.1.2, src/octet-platform.js): online searches and PubChem
  // (desktop/octet-services.cjs), File → Insert, CIF files, ChemDraw style sheets and the user's name for an
  // experiment page.
  const octetServices = new (require('./octet-services.cjs').OctetServices)({
    fetch: (url, init) => net.fetch(url, init),
    open: url => shell.openExternal(url),
    version: app.getVersion(),
  });
  const pickFile = async (title, filters) => {
    const r = await dialog.showOpenDialog(window, { title, properties: ['openFile'], filters });
    if (r.canceled) return null;
    const target = r.filePaths[0];
    await userFiles.protect(target);
    const stat = await fs.stat(target);
    if (!stat.isFile() || stat.size > 64 * MB)
      throw Error(
        local('Die Datei ist größer als 64 MB oder nicht lesbar.', 'The file is larger than 64 MB or cannot be read.'),
      );
    return { target, name: path.basename(target), extension: path.extname(target).slice(1).toLowerCase() };
  };
  // The polymer editor's coordinate files (PDB, PDBx/mmCIF; since 5.8.0): the text, read-only, at most 20 MB, since
  // it is kept inside the project file (40 MB at most).
  handler('readMacromolecule', async () => {
    const r = await dialog.showOpenDialog(window, {
      title: local('Strukturdatei öffnen', 'Open structure file'),
      properties: ['openFile'],
      // Since the 28.11.2026 test also sequence files, so “Laden → Datei” in the editor reads either.
      filters: [
        {
          name: local('Strukturen und Sequenzen', 'Structures and sequences'),
          extensions: ['pdb', 'ent', 'cif', 'mmcif', 'fasta', 'fa', 'faa', 'fna', 'fas', 'seq', 'helm', 'txt'],
        },
        {
          name: local('Strukturen (PDB, mmCIF)', 'Structures (PDB, mmCIF)'),
          extensions: ['pdb', 'ent', 'cif', 'mmcif'],
        },
        {
          name: local('Sequenzen (FASTA, HELM, Text)', 'Sequences (FASTA, HELM, text)'),
          extensions: ['fasta', 'fa', 'faa', 'fna', 'fas', 'seq', 'helm', 'txt'],
        },
      ],
    });
    if (r.canceled) return null;
    const target = r.filePaths[0];
    await userFiles.protect(target);
    const stat = await fs.stat(target);
    if (!stat.isFile() || stat.size > 20 * MB)
      throw Error(
        local(
          'Die Strukturdatei ist größer als 20 MB oder nicht lesbar. Sehr große Komplexe (z. B. Ribosomen) gehen hier noch nicht.',
          'The structure file is larger than 20 MB or cannot be read. Very large complexes (such as ribosomes) are not supported yet.',
        ),
      );
    const text = new TextDecoder('utf-8', { fatal: false }).decode(await fs.readFile(target));
    return { name: path.basename(target), text, size: stat.size };
  });
  // Public sequence and structure data for the polymer editor (desktop/online-data.cjs): only on the user's search
  // or choice, fixed HTTPS addresses, the search text or id is all that is sent.
  const onlineData = new (require('./online-data.cjs').OnlineData)({
    fetch: (url, init) => net.fetch(url, init),
    version: app.getVersion(),
  });
  handler('onlineData', async (action, args) => {
    try {
      return await onlineData.run(String(action || ''), args && typeof args === 'object' ? args : {});
    } catch (e) {
      const code = e?.code || '',
        host = String(e?.message || '').split(': ')[1] || '';
      const messages = {
        EMPTY: ['Bitte einen Namen oder eine Kennung eingeben.', 'Please enter a name or an id.'],
        TOO_LONG: ['Der Suchtext ist zu lang.', 'The search text is too long.'],
        BAD_ID: ['Diese Kennung hat nicht die erwartete Form.', 'This id does not have the expected form.'],
        NOT_FOUND: ['Dazu gibt es keinen Eintrag.', 'There is no entry for this.'],
        OFFLINE: [
          `Keine Verbindung zu ${host}. Ist der Rechner online?`,
          `No connection to ${host}. Is the computer online?`,
        ],
        TIMEOUT: [
          `${host} antwortet nicht rechtzeitig. Später noch einmal versuchen.`,
          `${host} did not answer in time. Try again later.`,
        ],
        BUSY: [
          `${host} ist gerade ausgelastet. In einer Minute noch einmal versuchen.`,
          `${host} is busy. Try again in a minute.`,
        ],
        TOO_BIG: [
          'Die Antwort ist zu groß (höchstens 20 MB für Strukturen).',
          'The answer is too large (at most 20 MB for structures).',
        ],
        HTML: ['Der Dienst hat eine Webseite statt Daten geschickt.', 'The service sent a web page instead of data.'],
        FORMAT: ['Die Antwort des Dienstes ist nicht lesbar.', 'The answer of the service cannot be read.'],
        HOST: ['Diese Adresse ist nicht vorgesehen.', 'This address is not allowed.'],
        REDIRECT: [
          'Der Dienst leitet auf eine unerwartete Adresse um.',
          'The service redirects to an unexpected address.',
        ],
        BAD_SEQUENCE: [
          'Die Sequenz enthält Zeichen, die keine Aminosäuren sind (z. B. X).',
          'The sequence holds characters that are not amino acids (such as X).',
        ],
        SHORT_SEQUENCE: [
          'Für die Sequenzsuche braucht es mindestens 20 Aminosäuren.',
          'The sequence search needs at least 20 amino acids.',
        ],
        LONG_SEQUENCE: [
          'Die Sequenz ist für die Suche zu lang (höchstens 5000 Aminosäuren).',
          'The sequence is too long to search (at most 5000 amino acids).',
        ],
        BAD_STRUCTURE: [
          'Diese Struktur lässt sich nicht für die Suche schreiben.',
          'This structure cannot be written for the search.',
        ],
        LONG_FOR_ESM: [
          'Der Online-Dienst von ESMFold rechnet höchstens 400 Aminosäuren. Für längere Proteine das lokale Modell nutzen.',
          'The ESMFold online service folds at most 400 amino acids. For longer proteins use the local model.',
        ],
      };
      const m = messages[code];
      throw Error(
        m ? local(m[0], m[1]) : local('Online-Abruf fehlgeschlagen: ', 'Online lookup failed: ') + (e?.message || e),
      );
    }
  });
  // The optional local protein structure model (desktop/protein-model.cjs): status, install, cancel, remove, predict.
  handler('proteinModel', async (action, args) => {
    if (action === 'status') return proteinModel.status();
    if (action === 'install') return proteinModel.install();
    if (action === 'cancel') return proteinModel.cancel();
    if (action === 'remove') return proteinModel.remove();
    if (action === 'predict') return proteinModel.predict(args?.sequence);
    if (action === 'stop') return proteinModel.stop();
    throw Error(local('Unbekannte Aktion.', 'Unknown action.'));
  });
  // A file's text, or a CDX file's bytes in base64 (as Octet reads them).
  const textOrCdx = async target => {
    const bytes = await fs.readFile(target);
    if (bytes.subarray(0, 8).toString('latin1') === 'VjCD0100') return bytes.toString('base64');
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  };
  handler('octetService', async (command, args = {}) => {
    const { serviceMessage } = require('./octet-services.cjs');
    try {
      if (command === 'search') return await octetServices.search(args);
      if (command === 'openPubChem') return await octetServices.openPubChem(args.cid);
      if (command === 'pubchemStructure') return await octetServices.structure(args.text);
      if (command === 'pubchemCas') return await octetServices.cas(args.key);
      if (command === 'pubchemHazards') return await octetServices.hazards(args.key);
    } catch (error) {
      throw Error(serviceMessage(error, local));
    }
    if (command === 'userName') return require('node:os').userInfo().username;
    if (command === 'insertFile') {
      const pictures = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'tif', 'tiff', 'webp'];
      const file = await pickFile(local('Datei einfügen', 'Insert file'), [
        {
          name: local('Zeichnungen und Bilder', 'Drawings and pictures'),
          extensions: ['oct', 'octet', 'cdxml', 'cdx', ...pictures],
        },
      ]);
      if (!file) return null;
      if (pictures.includes(file.extension))
        return {
          name: file.name,
          path: null,
          text: null,
          picture: (await fs.readFile(file.target)).toString('base64'),
          error: null,
          at: null,
        };
      try {
        return {
          name: file.name,
          path: null,
          text: await textOrCdx(file.target),
          picture: null,
          error: null,
          at: null,
        };
      } catch {
        return {
          name: file.name,
          path: null,
          text: null,
          picture: null,
          error: local('Diese Datei kann nicht gelesen werden.', 'This file cannot be read.'),
          at: null,
        };
      }
    }
    if (command === 'openCif') {
      const file = await pickFile(local('Kristallstruktur öffnen', 'Open crystal structure'), [
        { name: 'CIF, mmCIF', extensions: ['cif', 'mcif', 'mmcif'] },
      ]);
      return file && [file.name, await fs.readFile(file.target, 'utf8')];
    }
    if (command === 'pickStyleFile') {
      const file = await pickFile(local('Einstellungen aus Datei übernehmen', 'Apply settings from file'), [
        {
          name: local('Zeichnungen und ChemDraw-Stilvorlagen', 'Drawings and ChemDraw style sheets'),
          extensions: ['oct', 'cdxml', 'cdx', 'cds'],
        },
      ]);
      return file && textOrCdx(file.target);
    }
    if (command === 'saveFile') {
      // The editor's own exports Studio has no other place for: CML, connection table, chemfig (LaTeX), 3MF and
      // ChemDraw style sheets. Text, or bytes in base64.
      const kinds = {
        cml: [local('Chemical Markup Language', 'Chemical Markup Language'), 'utf8'],
        ct: [local('Connection Table', 'Connection table'), 'utf8'],
        tex: ['LaTeX (chemfig)', 'utf8'],
        '3mf': [local('3D-Druckmodell (3MF)', '3D print model (3MF)'), '3mf'],
        cds: [local('ChemDraw-Stilvorlage', 'ChemDraw style sheet'), 'base64'],
      };
      const kind = kinds[args.extension];
      if (!kind || typeof args.data !== 'string' || args.data.length > 40 * MB)
        throw Error(local('Ungültiges Austauschformat.', 'Invalid exchange format.'));
      const r = await dialog.showSaveDialog(window, {
        defaultPath: fileName(args.name, local('Zeichnung', 'Drawing')) + '.' + args.extension,
        filters: [{ name: kind[0], extensions: [args.extension] }],
      });
      if (r.canceled) return null;
      await userFiles.protect(r.filePath);
      const bytes =
        kind[1] === '3mf' ? require('./octet-services.cjs').make3mf(args.data) : Buffer.from(args.data, kind[1]);
      await fs.writeFile(r.filePath, bytes);
      return r.filePath;
    }
    throw Error(local('Diese Funktion ist nicht verfügbar.', 'This function is not available.'));
  });
  handler('writeChemical', async data => {
    // fasta, helm and txt: the polymer editor's sequences and its report (since 5.8.0).
    const allowed = [
      'mol',
      'sdf',
      'smi',
      'rxn',
      'json',
      'oct',
      'cdxml',
      'cdx',
      'csv',
      'xyz',
      'fasta',
      'helm',
      'txt',
      'dbn',
      'pdb',
      'cif',
    ];
    if (!allowed.includes(data.extension) || typeof data.text !== 'string' || Buffer.byteLength(data.text) > 27 * MB)
      throw Error(local('Ungültiges Austauschformat.', 'Invalid exchange format.'));
    const r = await dialog.showSaveDialog(window, {
      defaultPath: fileName(data.name, local('Struktur', 'Structure')) + '.' + data.extension,
      filters: [
        {
          name:
            data.extension === 'csv'
              ? local('Tabelle (CSV)', 'Table (CSV)')
              : data.extension === 'fasta'
                ? local('Sequenz (FASTA)', 'Sequence (FASTA)')
                : data.extension === 'helm'
                  ? local('Sequenz (HELM)', 'Sequence (HELM)')
                  : data.extension === 'pdb' || data.extension === 'cif'
                    ? local('Struktur', 'Structure') + (data.extension === 'pdb' ? ' (PDB)' : ' (mmCIF)')
                    : data.extension === 'dbn'
                      ? local('Sekundärstruktur (Punkt-Klammer)', 'Secondary structure (dot-bracket)')
                      : data.extension === 'txt'
                        ? local('Text', 'Text')
                        : local('Chemiedatei', 'Chemical file'),
          extensions: [data.extension],
        },
      ],
    });
    if (r.canceled) return null;
    await userFiles.protect(r.filePath);
    // CSV with BOM so that Excel recognises UTF-8 umlauts.
    await fs.writeFile(
      r.filePath,
      data.extension === 'csv' ? '﻿' + data.text : data.text,
      data.extension === 'cdx' ? 'base64' : 'utf8',
    );
    return r.filePath;
  });

  // Program
  handler('uninstallInfo', async () => {
    const { file, ...info } = await require('./uninstall.cjs').uninstallInfo(app.getPath('exe'), app.isPackaged);
    return info;
  });
  handler('uninstallStart', async () => {
    const info = await require('./uninstall.cjs').uninstallInfo(app.getPath('exe'), app.isPackaged);
    if (!info.available) throw Error(info.reason);
    const child = spawn(info.file, ['/STUDIO_PID=' + process.pid], {
      detached: true,
      stdio: 'ignore',
      cwd: app.getPath('temp'),
      env: { ...process.env, MOLECULE_STUDIO_UNINSTALL_DATA_ROOT: app.getPath('userData') },
      windowsHide: false,
    });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    child.unref();
    allowClose = true;
    setTimeout(() => app.quit(), 100);
    return true;
  });
  handler('runtimeInfo', () => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    quantum: true,
    mlModels: !!mlModelRoot(),
    installer: 'NSIS',
    testing: !!process.env.MOLECULE_STUDIO_TEST,
  }));
  /** kind: 'close' | 'open' | 'new' – asks what to do with unsaved changes. 0 = save, 1 = discard, 2 = cancel. */
  const unsavedDecision = async (kind = 'close') => {
    const detail =
      {
        close: local(
          'Du kannst die Änderungen speichern, verwerfen oder zur Zeichnung zurückkehren.',
          'Save or discard your changes, or return to the drawing.',
        ),
        open: local(
          'Bevor ein anderes Projekt geöffnet wird: Änderungen speichern oder verwerfen?',
          'Before another project opens: save or discard your changes?',
        ),
        new: local(
          'Bevor ein neues Projekt angelegt wird: Änderungen speichern oder verwerfen?',
          'Before a new project is created: save or discard your changes?',
        ),
      }[kind] || '';
    const result = await dialog.showMessageBox(window, {
      type: 'question',
      title: local('Ungespeicherte Änderungen', 'Unsaved changes'),
      message:
        kind === 'close'
          ? local('Änderungen vor dem Schließen speichern?', 'Save changes before closing?')
          : local('Ungespeicherte Änderungen speichern?', 'Save unsaved changes?'),
      detail,
      buttons: [
        local('Speichern', 'Save'),
        local('Änderungen verwerfen', 'Discard changes'),
        local('Abbrechen', 'Cancel'),
      ],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    return result.response;
  };
  handler('closeDecision', () => unsavedDecision('close'));
  handler('unsavedDecision', kind => unsavedDecision(kind));
  handler('confirmClose', () => {
    allowClose = true;
    window.close();
  });

  // Updates and the AI reaction models (desktop/updates.cjs). Downloads run in the background; progress arrives as
  // studio:updateProgress. The renderer asks about unsaved changes before updateApply and updateInstall.
  handler('updateStatus', () => updates.status());
  handler('updateCheck', options =>
    updates.check({
      startup: !!options?.startup,
      source: options?.source,
      orFallback: !!options?.startup || !!options?.orFallback,
    }),
  );
  handler('updateSettings', value => updates.setSettings(value && typeof value === 'object' ? value : {}));
  /** kind: 'program' (only changed parts), 'setup' / 'ml-addon' (complete setup), 'ml' (AI reaction models). */
  handler('updateStart', (kind, version) => {
    if (kind === 'ml') return updates.startMl();
    if (typeof version !== 'string') throw Error(local('Ungültige Version.', 'Invalid version.'));
    if (kind === 'program') return updates.startProgramUpdate(version);
    if (kind === 'setup' || kind === 'ml-addon') return updates.startSetup(version, kind);
    throw Error('Unbekannter Download.');
  });
  handler('updateCancel', () => updates.cancel());
  handler('updateLastResult', () => updates.takeLastResult());
  /** Installs the downloaded program update: closes the program; restart: start the new version afterwards. */
  handler('updateApply', async options => {
    if (!app.isPackaged) throw Error('Updates lassen sich nur in einer installierten Ausgabe anwenden.');
    await updates.applyProgram({ restart: options?.restart !== false, waitPid: process.pid, exe: app.getPath('exe') });
    allowClose = true;
    setTimeout(() => app.quit(), 100);
    return true;
  });
  handler('updateDiscard', () => updates.discardStaged().then(() => updates.status()));
  handler('mlStatus', () => updates.mlStatus());
  handler('mlRemove', () => updates.removeMl());
  handler('updateReveal', async (version, kind) => {
    const file = await updates.verifiedDownload(String(version), kind ?? 'setup');
    if (file) shell.showItemInFolder(file);
    return !!file;
  });
  handler('updateInstall', async (version, kind) => {
    const file = await updates.verifiedDownload(String(version), kind ?? 'setup');
    if (!file)
      throw Error(
        local(
          'Die Setup-Datei fehlt oder wurde verändert. Bitte erneut herunterladen.',
          'The setup file is missing or was changed. Please download it again.',
        ),
      );
    const child = spawn(file, [], { detached: true, stdio: 'ignore', cwd: path.dirname(file), windowsHide: false });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    child.unref();
    // The main setup replaces the running program: close it. The AI add-on installs beside it.
    if ((kind ?? 'setup') === 'setup') {
      allowClose = true;
      setTimeout(() => app.quit(), 100);
    }
    return true;
  });
  handler('setLanguage', next => {
    if (setLanguage(next)) updateMenu();
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Start

async function ready() {
  const userData = app.getPath('userData');
  userFiles = new (require('./user-files.cjs').UserFiles)(userData);
  await userFiles.init();
  storage = new ManagedStorage(userData);
  await storage.maintain({ startup: true });
  chemistryService = new ChemistryService({ root, storage, env: runtimeEnv });
  quantumService = new QuantumService({ root, chemistry: chemistryService, storage, env: runtimeEnv });
  recent = new RecentFiles(path.join(userData, 'recent-files.json'));
  await recent.init();
  officeClipboard = new OfficeClipboard({
    helper: app.isPackaged
      ? path.join(process.resourcesPath, 'bin', 'OfficeClipboard.exe')
      : path.join(root, 'build', 'bin', 'OfficeClipboard.exe'),
    work: path.join(app.getPath('temp'), 'molecule-studio'),
  });
  const testing = !!process.env.MOLECULE_STUDIO_TEST;
  const updateNetwork = session.fromPartition('updates', { cache: false });
  const appPackage = require(path.join(app.getAppPath(), 'package.json'));
  updates = new UpdateService({
    // The feed addresses and the fallback feed's public key come from package.json; tests point them elsewhere.
    feedUrl: (testing && process.env.MOLECULE_STUDIO_UPDATE_FEED) || appPackage.updateFeed || '',
    fallbackUrl: (testing && process.env.MOLECULE_STUDIO_UPDATE_FALLBACK) || appPackage.updateFeedFallback || '',
    feedKey: (testing && process.env.MOLECULE_STUDIO_UPDATE_KEY) || appPackage.updateFeedKey || '',
    version: app.getVersion(),
    fetch: updateNetwork.fetch.bind(updateNetwork),
    dataDir: userData,
    log: (where, error) => errorLog.write(where, error),
    downloads:
      (testing && process.env.MOLECULE_STUDIO_DOWNLOADS) || path.join(app.getPath('downloads'), 'Molecule Studio'),
    // Unpacked updates: local (not roaming) and on the same drive as the programs, so files move quickly.
    work: testing
      ? path.join(userData, 'updates')
      : path.join(process.env.LOCALAPPDATA || app.getPath('temp'), 'Molecule Studio', 'updates'),
    program: app.isPackaged
      ? { root: path.dirname(app.getPath('exe')), manifest: path.join(process.resourcesPath, 'install-manifest.json') }
      : {},
    ml: {
      defaultRoot: mlAddonRoot(),
      find: () => (fss.existsSync(path.join(mlAddonRoot(), 'runtime')) ? mlAddonRoot() : null),
    },
    updater: app.isPackaged
      ? path.join(process.resourcesPath, 'bin', 'StudioUpdater.exe')
      : path.join(root, 'build', 'bin', 'StudioUpdater.exe'),
    // Swapping model files while a calculation reads them would break it.
    busy: () => chemistryService.isolated.size > 0 || !!quantumService?.busy,
    allowLocal: testing,
    onProgress: job => {
      if (job?.phase === 'error') errorLog.write('update ' + job.set, job.message);
      send('studio:updateProgress', job);
    },
  });
  await updates.init();

  const testInterval = Number(process.env.MOLECULE_STUDIO_TEST_MAINTENANCE_MS);
  const maintenanceTimer = setInterval(
    () => {
      if (!quitting && !ai?.installController)
        storage.maintain().catch(error => errorLog.write('Speicherpflege', error));
    },
    process.env.MOLECULE_STUDIO_TEST && testInterval >= 1000 ? Math.min(10000, testInterval) : 5 * 60 * 1000,
  );
  maintenanceTimer.unref();
  app.once('will-quit', () => clearInterval(maintenanceTimer));

  const appSession = session.fromPartition('studio-ui', { cache: false });
  const dist = path.join(app.getAppPath(), 'dist');
  // The interface's own files, read directly (also from inside app.asar) and sent with their type. Before 5.7.0 they
  // were passed on to net.fetch(file://…), which now and then failed with ERR_UNEXPECTED (-9) at start (audit S01).
  appSession.protocol.handle('studio', async request => {
    const url = new URL(request.url);
    const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const target = path.resolve(dist, '.' + rel);
    if (url.host !== 'app' || !target.startsWith(dist + path.sep)) return new Response('Not found', { status: 404 });
    try {
      const body = await fs.readFile(target);
      return new Response(body, {
        status: 200,
        headers: { 'content-type': CONTENT_TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream' },
      });
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'EISDIR') errorLog.write('studio://', error);
      return new Response('Not found', { status: 404 });
    }
  });
  appSession.setPermissionRequestHandler((_, __, callback) => callback(false));

  files = new ProjectFiles(userData, userFiles);
  const assistantNetwork = session.fromPartition('reaction-assistant', { cache: false });
  ai = new AIRuntime({
    dataDir: userData,
    resourceRoot: root,
    safeStorage,
    fetcher: assistantNetwork.fetch.bind(assistantNetwork),
    test: !!process.env.MOLECULE_STUDIO_TEST,
    onChange: status => send('studio:aiStatus', status),
  });
  await ai.init();
  const proteinWork = path.join(app.getPath('userData'), 'work', 'protein');
  proteinModel = new (require('./protein-model.cjs').ProteinModel)({
    dataDir: userData,
    python: path.join(root, 'runtime/python/python.exe'),
    script: path.join(root, 'chemistry/esmfold_worker.py'),
    env: () => {
      fss.mkdirSync(proteinWork, { recursive: true });
      return { ...runtimeEnv(proteinWork), OMP_NUM_THREADS: String(Math.max(2, require('node:os').cpus().length - 1)) };
    },
    fetcher: assistantNetwork.fetch.bind(assistantNetwork),
    onChange: status => send('studio:proteinModel', status),
  });
  registerHandlers();

  window = new BrowserWindow({
    width: 1500,
    height: 960,
    minWidth: 900,
    minHeight: 620,
    show: !process.env.MOLECULE_STUDIO_TEST,
    title: 'Molecule Studio',
    icon: path.join(app.getAppPath(), 'build/icon.ico'),
    backgroundColor: '#f4f6f8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      session: appSession,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: !process.env.MOLECULE_STUDIO_TEST,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('before-input-event', shortcut);
  window.webContents.on('will-navigate', event => event.preventDefault());
  // If the page crashes, load it again: the start restores unsaved changes from the recovery data (session.json).
  let crashes = 0;
  window.webContents.on('render-process-gone', (_event, details) => {
    errorLog.write('renderer', details.reason + ' (exit ' + details.exitCode + ')');
    if (details.reason === 'clean-exit' || quitting || window.isDestroyed() || ++crashes > 3) return;
    window.webContents.reload();
    dialog
      .showMessageBox(window, {
        type: 'warning',
        title: 'Molecule Studio',
        message: local(
          'Die Oberfläche wurde nach einem Fehler neu geladen.',
          'The interface was reloaded after an error.',
        ),
        detail: local(
          'Ungespeicherte Änderungen werden aus der automatischen Wiederherstellung übernommen. Bitte prüfe die Zeichnung und speichere.',
          'Unsaved changes are taken from automatic recovery. Please check the drawing and save.',
        ),
      })
      .catch(() => {});
  });
  window.on('unresponsive', () => errorLog.write('renderer', 'reagiert nicht'));
  window.on('close', event => {
    if (!allowClose) {
      event.preventDefault();
      send('studio:closing');
    }
  });
  await updateMenu();
  await loadInterface(window);
}

/** Types of the interface's files (served by the studio:// protocol). */
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
  '.tsv': 'text/tab-separated-values; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

/** Loads the interface; a failed first load (e.g. ERR_UNEXPECTED, -9) is logged and tried once more. */
async function loadInterface(target) {
  for (let attempt = 1; ; attempt++) {
    try {
      await target.loadURL('studio://app/index.html');
      return;
    } catch (error) {
      errorLog.write(
        'start',
        `Laden der Oberfläche, Versuch ${attempt}: ${error?.code || ''} ${error?.message || error}`,
      );
      if (attempt >= 2 || target.isDestroyed()) throw error;
      await new Promise(resolve => setTimeout(resolve, 400));
    }
  }
}

app.on('second-instance', (_event, argv) => {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  const file = projectArgument(argv);
  if (file) send('studio:openRecent', file);
});

app.on('before-quit', event => {
  if (quitting || !storage || !ownsInstance) return;
  if (window && !window.isDestroyed() && !allowClose) {
    event.preventDefault();
    window.close();
    return;
  }
  event.preventDefault();
  quitting = true;
  (async () => {
    ai?.cancelInstall();
    ai?.abortAll();
    await ai?.stop();
    chemistryService?.close();
    quantumService?.close();
    for (let i = 0; i < 40 && chemistryService?.runningCount; i++) await new Promise(r => setTimeout(r, 100));
    await session.fromPartition('studio-ui').clearCache();
    await storage.maintain({ startup: true });
    // A running download continues next time (its .part files stay). A downloaded update is installed now.
    updates?.cancel();
    if (app.isPackaged && updates?.settings.staged) {
      await updates
        .applyProgram({ restart: false, waitPid: process.pid, exe: app.getPath('exe') })
        .catch(error => errorLog.write('update', error));
    }
    app.quit();
  })().catch(() => app.quit());
});

if (!ownsInstance) app.quit();
else
  app
    .whenReady()
    .then(ready)
    .catch(error => {
      errorLog.write('start', error);
      // Test runs end with the error in the log and an exit code, never with a dialog nobody can close.
      if (process.env.MOLECULE_STUDIO_TEST) {
        console.error('Molecule Studio konnte nicht starten: ' + (error?.stack || error));
        app.exit(1);
        return;
      }
      dialog.showErrorBox(
        local('Molecule Studio konnte nicht starten', 'Molecule Studio could not start'),
        String(error) +
          local(
            '\n\nBitte noch einmal starten. Das Fehlerprotokoll liegt unter %APPDATA%\\Molecule Studio\\logs.',
            '\n\nPlease start again. The error log is in %APPDATA%\\Molecule Studio\\logs.',
          ),
      );
      app.quit();
    });
app.on('will-quit', () => ai?.dispose());
app.on('window-all-closed', () => {
  ai?.dispose();
  chemistryService?.close();
  quantumService?.close();
  app.quit();
});
