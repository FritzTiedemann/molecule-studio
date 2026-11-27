'use strict';
// Adds the version just built to the update feed (the version list desktop/updates.cjs reads).
//   scripts\node.cmd scripts\release-manifest.cjs [--feed <file>] [--base <url with {version}>] [--out <folder>]
//                                                [--complete]
//
// --complete: this version's release carries every file it needs (all component archives, the whole program file
// as one pack), so it works without any earlier release – for a new start of the releases on GitHub. Later versions
// refer back only as far as the newest complete version, and the version list published with a release
// (release\molecule-studio-updates.json) lists only the versions from there on; the list in Git keeps all versions
// (the fallback server publishes from it).
//
// Reads package.json (version, updateDownloadBase), release\win-unpacked (the program with its file list),
// build\.ml-stage (the AI reaction models, from scripts/build-ml-addon.ps1), the setups in release\ and the
// version's section of CHANGELOG.md. Writes:
//   updates/molecule-studio-updates.json   the feed (kept in Git, so older versions and their archives stay listed)
//   release/molecule-studio-updates.json   copy to publish
//   release/components/*.zip               archives of components that changed (unchanged ones keep their old URL)
//   release/program-manifest-<v>.json, release/ml-manifest-<v>.json   file lists of this version
//   release/upload-list.txt                 every file to attach to the GitHub release of this version
// Publish (see ENTWICKLUNG.md): the release must contain everything in upload-list.txt.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { checkManifest, CHUNKED } = require('../desktop/components.cjs');

const project = path.resolve(__dirname, '..');
const option = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const pkg = JSON.parse(fs.readFileSync(path.join(project, 'package.json'), 'utf8'));
const version = pkg.version;
const base = String(option('base', pkg.updateDownloadBase || ''));
const feedFile = path.resolve(project, option('feed', 'updates/molecule-studio-updates.json'));
const out = path.resolve(project, option('out', 'release'));
// Where electron-builder put the setups and win-unpacked (another folder for tests).
const built = path.resolve(project, option('release', 'release'));
fs.mkdirSync(out, { recursive: true });
const TAR = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'tar.exe');

if (!/^https?:\/\//.test(base)) {
  console.error(
    'package.json: "updateDownloadBase" fehlt (z. B. "https://github.com/NAME/molecule-studio/releases/download/v{version}/").',
  );
  process.exit(1);
}
const urlFor = name => base.replace('{version}', version) + encodeURIComponent(name);
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const feed = fs.existsSync(feedFile)
  ? JSON.parse(fs.readFileSync(feedFile, 'utf8'))
  : { format: 1, product: 'Molecule Studio', versions: [] };
const uploads = [];
const complete = process.argv.includes('--complete');
// Earlier versions only: running the script again for the same version builds its entry anew. Archives and program
// file pieces are taken from versions back to the newest complete one only: older releases need not exist.
const allEarlier = feed.versions.filter(v => v.version !== version);
const lastComplete = allEarlier.findIndex(v => v.complete);
const earlierVersions = complete ? [] : lastComplete < 0 ? allEarlier : allEarlier.slice(0, lastComplete + 1);
/** Archives of earlier versions, by content, for a complete version (copied into this release, not referred to). */
const knownArchives = allEarlier.flatMap(v => v.components || []).filter(c => c.archive);

function notesFor(v) {
  const changelog = fs.readFileSync(path.join(project, 'CHANGELOG.md'), 'utf8');
  const start = changelog.search(new RegExp('^## \\[?' + v.replace(/\./g, '\\.') + '\\b', 'm'));
  if (start < 0) return '';
  const rest = changelog.slice(start).split('\n').slice(1);
  const end = rest.findIndex(line => /^## /.test(line));
  return rest
    .slice(0, end < 0 ? undefined : end)
    .join('\n')
    .trim()
    .slice(0, 4000);
}

/** A file published with this release: name, URL, size, SHA-256. */
function published(file, name = path.basename(file)) {
  uploads.push(file);
  return { name, url: urlFor(name), size: fs.statSync(file).size, sha256: sha256(file) };
}

/** Archives for the components of one installation; reuses archives of earlier versions with the same content. */
function componentsOf(set, root, manifestFile) {
  const manifest = checkManifest(JSON.parse(fs.readFileSync(manifestFile, 'utf8')), set);
  const copy = path.join(out, `${set}-manifest-${version}.json`);
  fs.copyFileSync(manifestFile, copy);
  const parts = [],
    chunkPacks = [];
  for (const [id, info] of Object.entries(manifest.components)) {
    if (CHUNKED.has(id)) {
      // Pieces not published by any earlier version go into one pack file of this version.
      const known = new Set(earlierVersions.flatMap(v => v.chunkPacks || []).flatMap(p => p.chunks.map(c => c.sha256)));
      const fresh = [];
      for (const e of manifest.entries.filter(e => e.component === id)) {
        const data = fs.readFileSync(path.join(root, ...e.path.split('/')));
        let offset = 0;
        for (const c of e.chunks) {
          if (!known.has(c.sha256)) {
            known.add(c.sha256);
            fresh.push({ ...c, bytes: data.subarray(offset, offset + c.size) });
          }
          offset += c.size;
        }
      }
      if (fresh.length) {
        const name = `${set}-${id}-chunks-${version}.bin`,
          pack = path.join(out, 'components', name);
        fs.mkdirSync(path.dirname(pack), { recursive: true });
        fs.writeFileSync(pack, Buffer.concat(fresh.map(c => c.bytes)));
        chunkPacks.push({ ...published(pack), chunks: fresh.map(({ sha256, size }) => ({ sha256, size })) });
        console.log(`  neu: ${name} (${fresh.length} Stücke, ${(fs.statSync(pack).size / 1048576).toFixed(1)} MB)`);
      }
      parts.push({ id, set, hash: info.hash, chunked: true });
      continue;
    }
    const earlier = earlierVersions
      .flatMap(v => v.components || [])
      .find(c => c.set === set && c.id === id && c.hash === info.hash && c.archive);
    if (earlier) {
      parts.push(earlier);
      continue;
    }
    const before = complete && knownArchives.find(c => c.set === set && c.id === id && c.hash === info.hash);
    const name = before ? before.archive.name : `${set}-${id}-${info.hash.slice(0, 12)}.zip`;
    const archive = path.join(out, 'components', name);
    if (before) {
      // The archive an earlier version published, attached once more to this release (same file, same checksum).
      if (!fs.existsSync(archive) || sha256(archive) !== before.archive.sha256)
        throw Error(
          `${name} fehlt in ${path.dirname(archive)} oder hat eine andere Prüfsumme als in der Versionsliste.`,
        );
      parts.push({ id, set, hash: info.hash, archive: published(archive) });
      console.log(`  Baustein (erneut): ${name} (${(fs.statSync(archive).size / 1048576).toFixed(1)} MB)`);
      continue;
    }
    fs.mkdirSync(path.dirname(archive), { recursive: true });
    // The name carries the content hash: an archive already packed (and maybe already uploaded) is used as it is,
    // because packing again would give the same content with a different checksum.
    if (!fs.existsSync(archive)) {
      const list = path.join(out, 'components', name + '.files.txt');
      fs.writeFileSync(
        list,
        manifest.entries
          .filter(e => e.component === id)
          .map(e => e.path)
          .join('\n') + '\n',
      );
      // Windows' tar writes ZIP (deflate) from a file list; paths stay relative to the installation folder.
      execFileSync(TAR, ['-a', '-c', '-f', archive + '.tmp.zip', '-C', root, '-T', list], {
        stdio: 'inherit',
        windowsHide: true,
      });
      fs.renameSync(archive + '.tmp.zip', archive);
      fs.rmSync(list);
    }
    parts.push({ id, set, hash: info.hash, archive: published(archive) });
    console.log(`  Baustein: ${name} (${(fs.statSync(archive).size / 1048576).toFixed(1)} MB)`);
  }
  return { parts, chunkPacks, manifest: published(copy) };
}

function setupFile(kind, name) {
  const file = path.join(built, name);
  return fs.existsSync(file) ? { kind, ...published(file) } : null;
}

const files = [
  setupFile('setup', `MoleculeStudio-Setup-${version}-x64.exe`),
  setupFile('ml-addon', `MoleculeStudio-KI-Reaktionsmodelle-Setup-${version}-x64.exe`),
].filter(Boolean);
if (!files.some(f => f.kind === 'setup')) {
  console.error(`release\\MoleculeStudio-Setup-${version}-x64.exe fehlt. Zuerst das Setup bauen.`);
  process.exit(1);
}
// No unversioned copy of the setup any more: it only served a direct download link in the README, and GitHub does
// not allow links to executable files there (GitHub Support, 25.11.2026). Releases carry the versioned files only.
fs.rmSync(path.join(out, 'MoleculeStudio-Setup-x64.exe'), { force: true });

const programRoot = path.join(built, 'win-unpacked');
const program = componentsOf('program', programRoot, path.join(programRoot, 'resources', 'install-manifest.json'));
const mlRoot = path.join(project, 'build', '.ml-stage');
const ml = fs.existsSync(path.join(mlRoot, 'ml-manifest.json'))
  ? componentsOf('ml', mlRoot, path.join(mlRoot, 'ml-manifest.json'))
  : null;
if (!ml)
  console.log(
    '  Hinweis: build\\.ml-stage fehlt – KI-Reaktionsmodelle dieser Version nicht als Bausteine veröffentlicht.',
  );

const entry = {
  version,
  ...(complete ? { complete: true } : {}),
  date: new Date().toISOString().slice(0, 10),
  notes: notesFor(version),
  files,
  components: [...program.parts, ...(ml?.parts || [])],
  chunkPacks: [...program.chunkPacks, ...(ml?.chunkPacks || [])],
  manifests: { program: program.manifest, ...(ml ? { ml: ml.manifest } : {}) },
};
feed.versions = [entry, ...feed.versions.filter(v => v.version !== version)];
fs.mkdirSync(path.dirname(feedFile), { recursive: true });
const text = JSON.stringify(feed, null, 2) + '\n';
fs.writeFileSync(feedFile, text);
// The list published with the release: back to the newest complete version, whose release has all files.
const since = feed.versions.findIndex(v => v.complete);
const releaseFeed = since < 0 ? feed : { ...feed, versions: feed.versions.slice(0, since + 1) };
const published_feed = path.join(out, 'molecule-studio-updates.json');
fs.writeFileSync(published_feed, JSON.stringify(releaseFeed, null, 2) + '\n');
uploads.push(published_feed);
fs.writeFileSync(path.join(out, 'upload-list.txt'), uploads.join('\n') + '\n');
const newBytes = uploads.reduce((n, f) => n + fs.statSync(f).size, 0);
console.log(
  `Versionsliste: ${version} · ${entry.components.length} Bausteine · hochzuladen: ${uploads.length} Dateien, ${(newBytes / 1048576).toFixed(0)} MB → ${path.relative(project, path.join(out, 'upload-list.txt'))}`,
);
