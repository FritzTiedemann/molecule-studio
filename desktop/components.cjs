'use strict';
// Building blocks ("components") of an installation, so that an update downloads only what changed.
//
// An installation is described by an inventory: every file with size and SHA-256, and the component it belongs to.
// A component's hash is the SHA-256 over its sorted "path\0sha256" lines, so equal content gives an equal hash no
// matter when or where it was built. Used by the build (build/after-pack.cjs, scripts/ml-inventory.cjs), the release
// script (scripts/release-manifest.cjs) and the program itself (desktop/updates.cjs).
//
// Program (install folder of Molecule Studio): electron, app, chemistry, python, quantum, java.
// AI reaction models (add-on folder): ml-torch, ml-flower, ml-retro, ml-deps, ml-meta.

// Inside Electron, the normal fs treats .asar files as folders; installation files must be read as plain files.
const { tr } = require('./language.cjs');
const fs = process.versions.electron ? require('original-fs') : require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');

const PROGRAM = [
  { id: 'quantum', prefix: 'resources/runtime/quantum/' },
  { id: 'python', prefix: 'resources/runtime/python/' },
  { id: 'java', prefix: 'resources/runtime/java/' },
  { id: 'chemistry', prefix: 'resources/chemistry/' },
  { id: 'app', prefix: 'resources/' },
  // The program file itself changes with every version (version number, checksum of the interface), but only in
  // a few places: it is updated in 1-MB pieces (CHUNKED), the rest of Electron as a whole.
  { id: 'launcher', prefix: 'Molecule Studio.exe' },
  { id: 'electron', prefix: '' },
];
const ML = [
  { id: 'ml-torch', prefix: 'runtime/prediction/' },
  { id: 'ml-flower', prefix: 'runtime/prediction-model/' },
  { id: 'ml-retro', prefix: 'runtime/reaction-models/' },
  { id: 'ml-deps', prefix: 'runtime/reaction-deps/' },
  { id: 'ml-meta', prefix: '' },
];
const SETS = { program: PROGRAM, ml: ML };

/** Files that belong to the installation but not to any component (written by the installer or the updater). */
const NOT_COMPONENTS = new Set([
  'resources/install-manifest.json',
  'Uninstall Molecule Studio.exe',
  'uninstallerIcon.ico',
  'debug.log',
  'ml-manifest.json',
  'Deinstallieren.exe',
]);

const LABELS = {
  launcher: ['Programmdatei', 'Program file'],
  electron: ['Programmgerüst (Electron)', 'Program frame (Electron)'],
  app: ['Programmoberfläche', 'User interface'],
  chemistry: ['Chemie-Berechnungen', 'Chemistry calculations'],
  python: ['Python-Laufzeit', 'Python runtime'],
  quantum: ['Quantenchemie (Psi4)', 'Quantum chemistry (Psi4)'],
  java: ['Java-Laufzeit (Namen, Isomere)', 'Java runtime (names, isomers)'],
  'ml-torch': ['PyTorch-Laufzeit', 'PyTorch runtime'],
  'ml-flower': ['FlowER-Modell (Reaktionsvorhersage)', 'FlowER model (reaction prediction)'],
  'ml-retro': ['Vorläufersuche (ONNX)', 'Precursor search (ONNX)'],
  'ml-deps': ['Modell-Hilfsbibliotheken', 'Model support libraries'],
  'ml-meta': ['Lizenzen', 'Licences'],
};

function componentOf(relative, set) {
  return SETS[set].find(c => relative.startsWith(c.prefix)).id;
}

/** A path inside an installation: forward slashes, no "..", not absolute. */
function safeRelative(relative) {
  return (
    typeof relative === 'string' &&
    relative.length > 0 &&
    relative.length < 400 &&
    !/^[a-z]:|^[\\/]|(^|\/)\.\.(\/|$)|\\|\0/i.test(relative)
  );
}

function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(file)
      .on('data', chunk => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/** Components whose files are updated in pieces of CHUNK_SIZE bytes (only changed pieces are downloaded). */
const CHUNKED = new Set(['launcher']);
const CHUNK_SIZE = 1024 * 1024;

/** SHA-256 and size of each CHUNK_SIZE piece of a file. */
async function chunksOf(file) {
  const handle = await fsp.open(file, 'r');
  try {
    const chunks = [],
      buffer = Buffer.alloc(CHUNK_SIZE);
    for (let position = 0; ; position += CHUNK_SIZE) {
      const { bytesRead } = await handle.read(buffer, 0, CHUNK_SIZE, position);
      if (!bytesRead) break;
      chunks.push({
        sha256: crypto.createHash('sha256').update(buffer.subarray(0, bytesRead)).digest('hex'),
        size: bytesRead,
      });
      if (bytesRead < CHUNK_SIZE) break;
    }
    return chunks;
  } finally {
    await handle.close();
  }
}

/** Component hashes and sizes from inventory entries. */
function summarize(entries) {
  const groups = new Map();
  for (const entry of [...entries].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    const group = groups.get(entry.component) || { hash: crypto.createHash('sha256'), size: 0, files: 0 };
    group.hash.update(entry.path + '\0' + entry.sha256 + '\n');
    group.size += entry.size;
    group.files += 1;
    groups.set(entry.component, group);
  }
  return Object.fromEntries(
    [...groups].map(([id, g]) => [id, { hash: g.hash.digest('hex'), size: g.size, files: g.files }]),
  );
}

/** Walks `root` and hashes every file. onProgress(doneBytes, totalBytes). Symbolic links are refused. */
async function inventory(root, set, { onProgress = () => {}, signal } = {}) {
  const files = [];
  const walk = async dir => {
    for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink())
        throw Error(
          tr('Unerwartete Verknüpfung in der Installation: ', 'Unexpected link in the installation: ') + full,
        );
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) {
        const relative = path.relative(root, full).replaceAll('\\', '/');
        if (!NOT_COMPONENTS.has(relative)) files.push({ path: relative, full, size: (await fsp.stat(full)).size });
      }
    }
  };
  await walk(root);
  const total = files.reduce((n, f) => n + f.size, 0);
  let done = 0;
  const entries = [];
  for (const file of files) {
    if (signal?.aborted) throw Error('Abgebrochen.');
    const component = componentOf(file.path, set);
    const entry = { path: file.path, size: file.size, sha256: await hashFile(file.full), component };
    if (CHUNKED.has(component)) entry.chunks = await chunksOf(file.full);
    entries.push(entry);
    done += file.size;
    onProgress(done, total);
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : 1));
  return { entries, components: summarize(entries) };
}

/** Checks a manifest read from disk or the network. Returns it or throws. */
function checkManifest(manifest, set) {
  if (!manifest || !Array.isArray(manifest.entries) || !manifest.components || manifest.entries.length > 200000) {
    throw Error(
      tr('Das Dateiverzeichnis der Installation ist unvollständig.', "The installation's file list is incomplete."),
    );
  }
  for (const e of manifest.entries) {
    if (
      !safeRelative(e.path) ||
      !/^[0-9a-f]{64}$/.test(e.sha256) ||
      !Number.isSafeInteger(e.size) ||
      e.component !== componentOf(e.path, set)
    ) {
      throw Error(
        tr('Das Dateiverzeichnis enthält einen ungültigen Eintrag.', 'The file list contains an invalid entry.'),
      );
    }
    if (
      e.chunks &&
      (!Array.isArray(e.chunks) ||
        e.chunks.reduce((n, c) => n + c.size, 0) !== e.size ||
        e.chunks.some(
          c => !/^[0-9a-f]{64}$/.test(c.sha256) || !Number.isSafeInteger(c.size) || c.size <= 0 || c.size > CHUNK_SIZE,
        ))
    ) {
      throw Error(
        tr('Das Dateiverzeichnis enthält ungültige Dateistücke.', 'The file list contains invalid file pieces.'),
      );
    }
  }
  const recomputed = summarize(manifest.entries);
  for (const [id, info] of Object.entries(manifest.components)) {
    if (recomputed[id]?.hash !== info.hash)
      throw Error(
        tr('Das Dateiverzeichnis ist in sich nicht stimmig (', 'The file list is not consistent (') + id + ').',
      );
  }
  return manifest;
}

/**
 * What an update from `installed` to `target` needs: components to download, files to replace and to remove.
 * Only files of changed components are touched; within them only files whose content differs.
 */
function plan(installed, target) {
  const changed = Object.keys(target.components).filter(
    id => installed.components?.[id]?.hash !== target.components[id].hash,
  );
  const have = new Map(installed.entries.map(e => [e.path.toLowerCase(), e]));
  const want = new Set(target.entries.map(e => e.path.toLowerCase()));
  const replace = target.entries.filter(
    e => changed.includes(e.component) && have.get(e.path.toLowerCase())?.sha256 !== e.sha256,
  );
  const remove = installed.entries.filter(e => !want.has(e.path.toLowerCase())).map(e => e.path);
  return { changed, replace, remove };
}

module.exports = {
  PROGRAM,
  ML,
  LABELS,
  NOT_COMPONENTS,
  CHUNKED,
  CHUNK_SIZE,
  componentOf,
  safeRelative,
  hashFile,
  chunksOf,
  summarize,
  inventory,
  checkManifest,
  plan,
};
