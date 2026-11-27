'use strict';
// Program updates and the AI reaction models add-on, downloaded in the background and piece by piece.
//
// Version list ("update feed", written by scripts/release-manifest.cjs, published with each GitHub release):
//   { "format": 1, "versions": [ {
//       "version": "5.6.0", "date": "…", "notes": "…",
//       "files":      [ { kind: "setup" | "ml-addon", name, url, size, sha256 } ],       complete setups
//       "components": [ { id, set: "program" | "ml", hash, archive: { name, url, size, sha256 } } ],
//       "manifests":  { program: { url, size, sha256 }, ml: { url, size, sha256 } } } ] }
//
// An update compares the installed file list (resources/install-manifest.json, ml-manifest.json) with the new one
// (desktop/components.cjs), downloads only the archives of changed components, unpacks them next to the
// installation and checks every file's SHA-256. The program's own files are swapped by StudioUpdater.exe after the
// program closed (immediately with restart, or when the user quits); the add-on is swapped right away.
// Installations without a file list (5.5.0 and older, or a copy without installer) get the complete setup instead.
//
// Safety: HTTPS only (plain http to this computer only in the test profile); every download and every unpacked
// file is checked against SHA-256 values from the version list; paths are checked by the updater as well.
//
// Two sources: GitHub ("updateFeed" in package.json) first; when it cannot be reached (offline, account blocked,
// file missing), Settings → Updates offers "Fallback-Update prüfen", which reads the version list from the
// developer's laptop ("updateFeedFallback", put there by scripts/publish-server.cjs). That list is accepted only with
// a valid Ed25519 signature (desktop/feed-signature.cjs, key "updateFeedKey"), as the laptop is easier to break into
// than GitHub; its files are then downloaded from the laptop. Later checks keep to the source that last answered.
// Privacy: the requests carry no personal data; the user agent names only the program and its version.

// Inside Electron, the normal fs treats .asar files as folders; installation files must be read as plain files.
const { tr } = require('./language.cjs');
const fss = process.versions.electron ? require('original-fs') : require('node:fs');
const fs = fss.promises;
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const crypto = require('node:crypto');
const { download, sha256Of, abortError } = require('./downloader.cjs');
const { verifyFeed, publicKey } = require('./feed-signature.cjs');
const components = require('./components.cjs');

const MAX_FEED_BYTES = 2 * 1024 * 1024;
const MAX_SIGNATURE_BYTES = 4096;
const MAX_DOWNLOAD_BYTES = 4 * 1024 * 1024 * 1024;
const CHECK_TIMEOUT_MS = 15000;
const KINDS = new Set(['setup', 'ml-addon']);
const SETS = new Set(['program', 'ml']);
const TAR = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'tar.exe');

/** Compares dotted version numbers: -1, 0 or 1 ("5.10.0" is newer than "5.9.3"). */
function compareVersions(a, b) {
  const pa = String(a)
      .split(/[.-]/)
      .map(n => parseInt(n, 10) || 0),
    pb = String(b)
      .split(/[.-]/)
      .map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** HTTPS only; plain http only to this computer and only in the test profile. */
function allowedUrl(value, { allowLocal = false } = {}) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return true;
    return allowLocal && url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

const validAsset = (a, options) =>
  a &&
  allowedUrl(a.url, options) &&
  /^[0-9a-f]{64}$/i.test(String(a.sha256)) &&
  Number.isSafeInteger(a.size) &&
  a.size > 0 &&
  a.size <= MAX_DOWNLOAD_BYTES;
const asset = a => ({ url: a.url, size: a.size, sha256: a.sha256.toLowerCase() });

/** Checks and normalises a feed. Throws for anything unexpected; unknown fields are ignored. */
function parseFeed(text, options = {}) {
  let feed;
  try {
    feed = JSON.parse(text);
  } catch {
    throw Error(tr('Die Versionsliste ist kein gültiges JSON.', 'The version list is not valid JSON.'));
  }
  if (!feed || feed.format !== 1 || !Array.isArray(feed.versions))
    throw Error(tr('Die Versionsliste hat ein unbekanntes Format.', 'The version list has an unknown format.'));
  const versions = [];
  for (const entry of feed.versions.slice(0, 500)) {
    if (!entry || !/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(String(entry.version))) continue;
    const files = (Array.isArray(entry.files) ? entry.files : [])
      .filter(
        file =>
          file &&
          KINDS.has(file.kind) &&
          typeof file.name === 'string' &&
          /^[\w .()+-]+\.exe$/i.test(file.name) &&
          validAsset(file, options),
      )
      .map(file => ({ kind: file.kind, name: file.name, ...asset(file) }));
    if (!files.some(file => file.kind === 'setup')) continue;
    const parts = (Array.isArray(entry.components) ? entry.components : [])
      .filter(
        c =>
          c &&
          SETS.has(c.set) &&
          /^[a-z-]{2,20}$/.test(String(c.id)) &&
          /^[0-9a-f]{64}$/.test(String(c.hash)) &&
          (c.chunked === true ||
            (c.archive && /^[\w.-]+\.zip$/.test(String(c.archive.name)) && validAsset(c.archive, options))),
      )
      .map(c =>
        c.chunked === true
          ? { id: c.id, set: c.set, hash: c.hash, chunked: true }
          : { id: c.id, set: c.set, hash: c.hash, archive: { name: c.archive.name, ...asset(c.archive) } },
      );
    // Packs of file pieces (desktop/components.cjs, CHUNKED): the pieces in order, one after another.
    const chunkPacks = (Array.isArray(entry.chunkPacks) ? entry.chunkPacks : [])
      .filter(
        p =>
          p &&
          /^[\w.-]+\.bin$/.test(String(p.name)) &&
          validAsset(p, options) &&
          Array.isArray(p.chunks) &&
          p.chunks.length < 100000 &&
          p.chunks.every(c => /^[0-9a-f]{64}$/.test(String(c.sha256)) && Number.isSafeInteger(c.size) && c.size > 0) &&
          p.chunks.reduce((n, c) => n + c.size, 0) === p.size,
      )
      .map(p => ({ name: p.name, ...asset(p), chunks: p.chunks.map(c => ({ sha256: c.sha256, size: c.size })) }));
    const manifests = {};
    for (const set of SETS)
      if (validAsset(entry.manifests?.[set], options)) manifests[set] = asset(entry.manifests[set]);
    versions.push({
      version: entry.version,
      date: typeof entry.date === 'string' ? entry.date.slice(0, 10) : '',
      notes: typeof entry.notes === 'string' ? entry.notes.slice(0, 4000) : '',
      files,
      components: parts,
      chunkPacks,
      manifests,
    });
  }
  versions.sort((a, b) => compareVersions(b.version, a.version));
  return versions;
}

function run(file, args, signal) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (signal?.aborted) reject(abortError());
      else if (error)
        reject(
          Error(
            String(stderr || error.message)
              .trim()
              .slice(0, 500),
          ),
        );
      else resolve(String(stdout));
    });
    signal?.addEventListener('abort', () => child.kill(), { once: true });
  });
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

/** Writes a file piece by piece; where: piece hash → { file, offset, size }. (Its SHA-256 is checked afterwards.) */
async function assemble(entry, where, target) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const out = await fs.open(target, 'w'),
    sources = new Map();
  try {
    for (const c of entry.chunks) {
      const from = where.get(c.sha256);
      if (!from) throw Error(tr('Ein Teil der Datei fehlt: ', 'Part of the file is missing: ') + entry.path);
      let handle = sources.get(from.file);
      if (!handle) {
        handle = await fs.open(from.file, 'r');
        sources.set(from.file, handle);
      }
      const buffer = Buffer.alloc(c.size);
      await handle.read(buffer, 0, c.size, from.offset);
      await out.write(buffer);
    }
  } finally {
    await out.close();
    for (const handle of sources.values()) await handle.close();
  }
}

class UpdateService {
  /**
   * feedUrl: version list ('' = not set up). fallbackUrl: the same on the fallback server, accepted only when signed
   * with feedKey (Base64 public key). version: running program. fetch: Electron's net fetch.
   * dataDir: settings file. downloads: complete setups. work: unpacked updates (same drive as the programs).
   * program: { root, manifest } of this installation (manifest null when running from source).
   * ml: { find(): add-on folder or null, defaultRoot }. updater: StudioUpdater.exe.
   * busy(set): true while a calculation uses those files. onProgress(job).
   */
  constructor({
    feedUrl,
    fallbackUrl = '',
    feedKey = '',
    version,
    fetch,
    dataDir,
    downloads,
    work,
    program = {},
    ml = {},
    updater,
    busy = () => false,
    allowLocal = false,
    onProgress = () => {},
    log = () => {},
  }) {
    this.log = log; // (where, error): failures the service lives with, for the error log
    this.feedUrl = feedUrl || '';
    this.fallbackUrl = fallbackUrl || '';
    this.feedKey = feedKey || '';
    this.source = 'primary'; // the source that answered last: 'primary' (GitHub) or 'fallback' (the laptop)
    this.version = version;
    this.fetch = fetch;
    this.settingsFile = path.join(dataDir, 'update-settings.json');
    this.downloads = downloads;
    this.work = work;
    this.program = program;
    this.ml = ml;
    this.updater = updater;
    this.busy = busy;
    this.allowLocal = allowLocal;
    this.onProgress = onProgress;
    this.settings = { notify: true, skipped: [], lastCheck: 0, staged: null };
    this.job = null; // { id, set, kind, version, phase, done, total, message, controller }
    this.cache = null;
    this.userAgent = 'MoleculeStudio/' + version;
  }

  async init() {
    try {
      const saved = await readJson(this.settingsFile);
      this.settings = {
        notify: saved.notify !== false,
        skipped: Array.isArray(saved.skipped) ? saved.skipped.filter(v => typeof v === 'string').slice(-50) : [],
        lastCheck: Number(saved.lastCheck) || 0,
        staged:
          saved.staged && typeof saved.staged.plan === 'string' && fss.existsSync(saved.staged.plan)
            ? saved.staged
            : null,
      };
      // A staged update for this or an older version is no longer needed.
      if (this.settings.staged && compareVersions(this.settings.staged.version, this.version) <= 0)
        await this.discardStaged();
    } catch {
      /* first start or unreadable: defaults */
    }
  }

  async saveSettings() {
    await fs.mkdir(path.dirname(this.settingsFile), { recursive: true });
    const temporary = this.settingsFile + '.tmp';
    await fs.writeFile(temporary, JSON.stringify(this.settings, null, 2));
    await fs.rename(temporary, this.settingsFile);
  }

  configured() {
    return allowedUrl(this.feedUrl, { allowLocal: this.allowLocal });
  }

  fallbackConfigured() {
    return allowedUrl(this.fallbackUrl, { allowLocal: this.allowLocal }) && !!publicKey(this.feedKey);
  }

  jobInfo() {
    if (!this.job) return null;
    const { controller, ...info } = this.job;
    return info;
  }

  status() {
    return {
      version: this.version,
      configured: this.configured(),
      fallbackConfigured: this.fallbackConfigured(),
      source: this.source,
      notify: this.settings.notify,
      skipped: this.settings.skipped,
      lastCheck: this.settings.lastCheck,
      job: this.jobInfo(),
      staged: this.settings.staged ? { version: this.settings.staged.version } : null,
      // Kept for the 5.5 user interface.
      downloading:
        this.job?.phase === 'download'
          ? { version: this.job.version, kind: this.job.kind, received: this.job.done, size: this.job.total }
          : null,
    };
  }

  async setSettings({ notify, skip, unskip }) {
    if (typeof notify === 'boolean') this.settings.notify = notify;
    if (typeof skip === 'string' && !this.settings.skipped.includes(skip)) this.settings.skipped.push(skip);
    if (typeof unskip === 'string') this.settings.skipped = this.settings.skipped.filter(v => v !== unskip);
    await this.saveSettings();
    return this.status();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Version list

  /** A small text file (the version list or its signature); an error naming `what` when it cannot be read. */
  async fetchText(url, limit, what) {
    let response;
    try {
      response = await this.fetch(url, {
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
        cache: 'no-store',
        headers: { 'User-Agent': this.userAgent, Accept: 'application/json, text/plain' },
      });
    } catch (error) {
      throw Error(
        what +
          tr(' ist nicht erreichbar (', ' is not reachable (') +
          (error?.cause?.code || error?.message || tr('keine Verbindung', 'no connection')) +
          ').',
      );
    }
    if (!response.ok)
      throw Error(what + tr(' ist nicht erreichbar (HTTP ', ' is not reachable (HTTP ') + response.status + ').');
    const text = await response.text();
    if (text.length > limit) throw Error(what + tr(' ist zu groß.', ' is too large.'));
    return text;
  }

  /** The version list. source: 'primary' (GitHub) or 'fallback' (the laptop, signed); without one the source that
   *  answered last – a download after a fallback check comes from the fallback server. The start-up check always
   *  asks GitHub first. orFallback (start-up, "Jetzt nach Updates suchen"): only when GitHub cannot be reached or
   *  answers with an error, the signed version list of the fallback server is asked instead (since 5.6.7;
   *  before, an unreachable GitHub meant that installed copies never heard of a new version). The answer
   *  then says why (primaryFailed); when the fallback fails too, GitHub's error is the one reported. */
  async check({ startup = false, source, orFallback = startup } = {}) {
    if (orFallback && (startup || source === 'primary') && this.configured() && this.fallbackConfigured()) {
      try {
        return await this.check({ startup, source: 'primary', orFallback: false });
      } catch (primary) {
        try {
          const answer = await this.check({ startup, source: 'fallback', orFallback: false });
          return { ...answer, primaryFailed: primary instanceof Error ? primary.message : String(primary) };
        } catch {
          throw primary;
        }
      }
    }
    const from = startup ? source || 'primary' : source === 'fallback' || source === 'primary' ? source : this.source;
    if (from === 'fallback' && !this.fallbackConfigured())
      throw Error(
        tr(
          'Für diese Ausgabe ist kein Ersatzserver für Updates eingerichtet.',
          'No fallback update server is set up for this edition.',
        ),
      );
    if (from === 'primary' && !this.configured())
      return { ...this.status(), versions: [], latest: null, offer: null, delta: null };
    const url = from === 'fallback' ? this.fallbackUrl : this.feedUrl;
    const text = await this.fetchText(
      url,
      MAX_FEED_BYTES,
      from === 'fallback'
        ? tr('Die Versionsliste auf dem Ersatzserver', 'The version list on the fallback server')
        : tr('Die Versionsliste auf GitHub', 'The version list on GitHub'),
    );
    if (from === 'fallback') {
      const signature = await this.fetchText(
        url + '.sig',
        MAX_SIGNATURE_BYTES,
        tr('Die Signatur der Versionsliste', 'The signature of the version list'),
      );
      if (!verifyFeed(text, signature, this.feedKey))
        throw Error(
          tr(
            'Die Versionsliste auf dem Ersatzserver ist nicht gültig signiert und wird nicht verwendet.',
            'The version list on the fallback server is not validly signed and is not used.',
          ),
        );
    }
    const versions = parseFeed(text, { allowLocal: this.allowLocal });
    this.source = from;
    for (const entry of versions) {
      for (const file of entry.files) {
        file.downloaded = await fs
          .stat(path.join(this.downloads, file.name))
          .then(s => s.size === file.size)
          .catch(() => false);
      }
    }
    this.cache = versions;
    this.settings.lastCheck = Date.now();
    await this.saveSettings().catch(error => this.log('Update-Einstellungen speichern', error));
    const latest = versions[0] || null;
    const newer = latest && compareVersions(latest.version, this.version) > 0 ? latest : null;
    // The start-up prompt respects "do not notify" and skipped versions; the settings always show everything.
    const offer =
      newer && (!startup || (this.settings.notify && !this.settings.skipped.includes(newer.version))) ? newer : null;
    const delta = newer ? await this.programDelta(newer).catch(() => null) : null;
    return { ...this.status(), versions, latest, offer, delta };
  }

  entry(version) {
    const found = this.cache?.find(v => v.version === version);
    if (!found)
      throw Error(
        tr(
          'Diese Version ist in der Versionsliste nicht (mehr) vorhanden.',
          'This version is not (or no longer) in the version list.',
        ),
      );
    return found;
  }

  /** Target file list of a version (downloaded once, checked against the version list). */
  async targetManifest(entry, set, signal) {
    const info = entry.manifests[set];
    if (!info)
      throw Error(tr('Für diese Version gibt es kein Dateiverzeichnis.', 'There is no file list for this version.'));
    const file = await download({
      asset: info,
      target: path.join(this.work, 'manifests', set + '-' + entry.version + '.json'),
      fetch: this.fetch,
      signal,
      userAgent: this.userAgent,
    });
    return { file, manifest: components.checkManifest(await readJson(file), set) };
  }

  async installedProgram() {
    if (!this.program.manifest) return null;
    try {
      const manifest = await readJson(this.program.manifest);
      return manifest.entries ? components.checkManifest(manifest, 'program') : null;
    } catch {
      return null;
    }
  }

  /** Size of the piecewise update (or null: only the complete setup works for this installation). */
  async programDelta(entry) {
    const installed = await this.installedProgram();
    if (!installed || !entry.manifests.program || !(await this.writable(this.program.root))) return null;
    const { manifest } = await this.targetManifest(entry, 'program');
    const { changed } = components.plan(installed, manifest);
    const parts = changed.map(id =>
      entry.components.find(c => c.set === 'program' && c.id === id && c.hash === manifest.components[id].hash),
    );
    if (parts.some(p => !p)) return null;
    const pieced = components.plan(installed, manifest).replace.filter(e => e.chunks);
    const chunks = pieced.length ? await this.chunkPlan(pieced, this.program.root) : { packs: [] };
    const size =
      parts.filter(p => !p.chunked).reduce((n, p) => n + p.archive.size, 0) +
      chunks.packs.reduce((n, p) => n + p.size, 0);
    return { size, components: changed };
  }

  /**
   * For files updated in pieces: which pieces the installed files already have (local) and which packs of the
   * version list hold the others.
   */
  async chunkPlan(entries, root) {
    const local = new Map();
    for (const e of entries) {
      const file = path.join(root, ...e.path.split('/'));
      if (!fss.existsSync(file)) continue;
      let offset = 0;
      for (const c of await components.chunksOf(file)) {
        local.set(c.sha256, { file, offset, size: c.size });
        offset += c.size;
      }
    }
    const missing = new Set(entries.flatMap(e => e.chunks.map(c => c.sha256)).filter(hash => !local.has(hash)));
    const packs = [];
    for (const pack of (this.cache || []).flatMap(v => v.chunkPacks || [])) {
      if (!missing.size) break;
      if (!pack.chunks.some(c => missing.has(c.sha256))) continue;
      packs.push(pack);
      for (const c of pack.chunks) missing.delete(c.sha256);
    }
    if (missing.size)
      throw Error(
        tr(
          'Teile der Programmdatei fehlen in der Versionsliste.',
          'Parts of the program file are missing from the version list.',
        ),
      );
    return { local, packs };
  }

  async writable(folder) {
    if (!folder) return false;
    const probe = path.join(folder, '.write-test-' + process.pid);
    try {
      await fs.writeFile(probe, '');
      await fs.rm(probe);
      return true;
    } catch {
      return false;
    }
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Background jobs: one at a time, progress through onProgress(job).

  begin(job) {
    if (this.job)
      throw Error(tr('Es läuft bereits ein Download: ', 'A download is already running: ') + (this.job.title || ''));
    this.job = { id: crypto.randomUUID(), done: 0, total: 0, message: '', ...job, controller: new AbortController() };
    this.emit();
    return this.job;
  }

  emit() {
    this.onProgress(this.jobInfo());
  }

  progress(patch) {
    if (!this.job) return;
    Object.assign(this.job, patch);
    const now = Date.now();
    if (patch.phase || !this.lastEmit || now - this.lastEmit > 250) {
      this.lastEmit = now;
      this.emit();
    }
  }

  /** Runs `work` in the background; the caller gets the job at once. */
  launch(job, work) {
    const current = this.begin(job);
    (async () => {
      try {
        const result = await work(current.controller.signal);
        this.finish({ phase: 'done', ...result });
      } catch (error) {
        this.finish({
          phase: current.controller.signal.aborted ? 'cancelled' : 'error',
          message: current.controller.signal.aborted ? 'Abgebrochen.' : error.message,
        });
      }
    })();
    return this.jobInfo();
  }

  finish(patch) {
    const done = { ...this.jobInfo(), ...patch };
    this.job = null;
    this.onProgress(done);
  }

  cancel() {
    this.job?.controller.abort();
  }

  // Complete setup (fallback, and for installing an older version) --------------------------------------------------

  startSetup(version, kind = 'setup') {
    const entry = this.entry(version),
      file = entry.files.find(f => f.kind === kind);
    if (!file)
      throw Error(tr('Diese Datei gibt es für diese Version nicht.', 'This file does not exist for this version.'));
    return this.launch(
      {
        set: 'setup',
        kind,
        version,
        title: (kind === 'setup' ? 'Setup ' : 'KI-Setup ') + version,
        phase: 'download',
        total: file.size,
      },
      async signal => {
        const target = await download({
          asset: file,
          target: path.join(this.downloads, file.name),
          fetch: this.fetch,
          signal,
          userAgent: this.userAgent,
          onProgress: done => this.progress({ done }),
        });
        return { path: target };
      },
    );
  }

  /** Path of a verified complete setup of `version`, or null. */
  async verifiedDownload(version, kind = 'setup') {
    const file = this.cache?.find(v => v.version === version)?.files.find(f => f.kind === kind);
    if (!file) return null;
    const target = path.join(this.downloads, file.name);
    const stat = await fs.stat(target).catch(() => null);
    return stat?.size === file.size && (await sha256Of(target)) === file.sha256 ? target : null;
  }

  // Piecewise updates -------------------------------------------------------------------------------------------------

  /** Downloads and unpacks what changed between `installed` and the version's file list; writes the updater plan. */
  async stage({ set, entry, installed, root, signal, registry }) {
    const folder = path.join(this.work, set + '-' + entry.version);
    const files = path.join(folder, 'files');
    await fs.rm(files, { recursive: true, force: true });
    await fs.mkdir(files, { recursive: true });
    const { file: manifestFile, manifest } = await this.targetManifest(entry, set, signal);
    const { changed, replace, remove } = components.plan(installed, manifest);
    const parts = changed.map(id =>
      entry.components.find(c => c.set === set && c.id === id && c.hash === manifest.components[id].hash),
    );
    if (parts.some(p => !p))
      throw Error(
        tr(
          'Ein Baustein dieser Version fehlt in der Versionsliste.',
          'A component of this version is missing from the version list.',
        ),
      );
    const pieced = replace.filter(e => e.chunks);
    const chunks = pieced.length ? await this.chunkPlan(pieced, root) : { local: new Map(), packs: [] };
    const archives = parts.filter(p => !p.chunked);
    const total = archives.reduce((n, p) => n + p.archive.size, 0) + chunks.packs.reduce((n, p) => n + p.size, 0);
    let finished = 0;
    this.progress({ phase: 'download', done: 0, total, parts: changed });
    // Files in pieces: the pieces this computer already has come from the installed file, the rest from packs.
    const where = new Map(chunks.local);
    for (const pack of chunks.packs) {
      const file = path.join(folder, 'archives', pack.name);
      await download({
        asset: pack,
        target: file,
        fetch: this.fetch,
        signal,
        userAgent: this.userAgent,
        onProgress: n => this.progress({ done: finished + n }),
      });
      finished += pack.size;
      let offset = 0;
      for (const c of pack.chunks) {
        where.set(c.sha256, { file, offset, size: c.size });
        offset += c.size;
      }
    }
    for (const e of pieced) await assemble(e, where, path.join(files, ...e.path.split('/')));
    for (const pack of chunks.packs) await fs.rm(path.join(folder, 'archives', pack.name), { force: true });
    for (const part of archives) {
      const archive = path.join(folder, 'archives', part.archive.name);
      await download({
        asset: part.archive,
        target: archive,
        fetch: this.fetch,
        signal,
        userAgent: this.userAgent,
        onProgress: n => this.progress({ done: finished + n }),
      });
      finished += part.archive.size;
      this.progress({ phase: 'extract', message: part.id });
      // Windows' own tar refuses absolute paths and "..": nothing lands outside the folder.
      await run(TAR, ['-xf', archive, '-C', files], signal);
      await fs.rm(archive, { force: true });
    }
    // Every new file must be there with the right checksum before the updater may use it.
    this.progress({ phase: 'verify', done: 0, total: replace.reduce((n, e) => n + e.size, 0) });
    let checked = 0;
    for (const e of replace) {
      const file = path.join(files, ...e.path.split('/'));
      if ((await sha256Of(file, signal).catch(() => '')) !== e.sha256)
        throw Error(
          tr(
            'Eine entpackte Datei stimmt nicht mit dem Dateiverzeichnis überein: ',
            'An unpacked file does not match the file list: ',
          ) + e.path,
        );
      checked += e.size;
      this.progress({ done: checked });
    }
    const planFile = path.join(folder, 'plan.json');
    await fs.writeFile(
      planFile,
      JSON.stringify({
        root,
        staging: files,
        backup: path.join(folder, 'backup'),
        version: entry.version,
        registry: !!registry,
        replace: replace.map(e => ({ path: e.path, sha256: e.sha256 })),
        remove,
        manifest: {
          from: manifestFile,
          to: set === 'program' ? 'resources/install-manifest.json' : 'ml-manifest.json',
        },
        result: path.join(this.work, 'last-result.json'),
      }),
    );
    return { planFile, folder, changed, replaceCount: replace.length, removeCount: remove.length, size: total };
  }

  /** Program update in the background; afterwards staged until restart or quit. */
  startProgramUpdate(version) {
    const entry = this.entry(version);
    return this.launch(
      { set: 'program', kind: 'update', version, title: 'Molecule Studio ' + version, phase: 'prepare' },
      async signal => {
        const installed = await this.installedProgram();
        if (!installed || !(await this.writable(this.program.root)))
          throw Error(
            tr(
              'Diese Installation lässt sich nur mit dem vollständigen Setup aktualisieren.',
              'This installation can only be updated with the complete setup.',
            ),
          );
        const staged = await this.stage({
          set: 'program',
          entry,
          installed,
          root: this.program.root,
          signal,
          registry: true,
        });
        this.settings.staged = { version, plan: staged.planFile, folder: staged.folder };
        await this.saveSettings();
        return { staged: true, size: staged.size, parts: staged.changed };
      },
    );
  }

  async discardStaged() {
    const staged = this.settings.staged;
    this.settings.staged = null;
    if (staged?.folder?.startsWith(this.work))
      await fs.rm(staged.folder, { recursive: true, force: true }).catch(() => {});
    await this.saveSettings().catch(error => this.log('Update-Einstellungen speichern', error));
  }

  /** Starts the updater for the staged program update. restart: start the new version afterwards. */
  async applyProgram({ restart, waitPid, exe }) {
    const staged = this.settings.staged;
    if (!staged || !fss.existsSync(staged.plan))
      throw Error(tr('Es ist kein heruntergeladenes Update vorhanden.', 'There is no downloaded update.'));
    const plan = await readJson(staged.plan);
    plan.waitPid = waitPid;
    if (restart) plan.restart = exe;
    await fs.writeFile(staged.plan, JSON.stringify(plan));
    // The installed updater may itself be replaced: run a copy.
    const copy = path.join(this.work, 'StudioUpdater-' + process.pid + '.exe');
    await fs.copyFile(this.updater, copy);
    const child = spawn(copy, ['apply', staged.plan], { detached: true, stdio: 'ignore', windowsHide: true });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    });
    child.unref();
    this.settings.staged = null;
    await this.saveSettings();
    return true;
  }

  /** Result of the last updater run (once), e.g. to tell the user after the restart. */
  async takeLastResult() {
    const file = path.join(this.work, 'last-result.json');
    try {
      const result = await readJson(file);
      await fs.rm(file, { force: true });
      // Leftovers of finished updates.
      for (const name of await fs.readdir(this.work).catch(() => [])) {
        if (/^StudioUpdater-\d+\.exe$/.test(name) || (/^program-/.test(name) && !this.settings.staged))
          await fs.rm(path.join(this.work, name), { recursive: true, force: true }).catch(() => {});
      }
      return {
        ok: !!result.ok,
        version: String(result.version || ''),
        message: String(result.message || '').slice(0, 500),
      };
    } catch {
      return null;
    }
  }

  // AI reaction models add-on ------------------------------------------------------------------------------------

  async mlInstalled({ signal, scan = false } = {}) {
    const root = this.ml.find?.() || null;
    if (!root) return { root: this.ml.defaultRoot, installed: false, manifest: { entries: [], components: {} } };
    try {
      const manifest = components.checkManifest(await readJson(path.join(root, 'ml-manifest.json')), 'ml');
      return { root, installed: true, version: manifest.version, manifest };
    } catch {
      if (!scan) return { root, installed: true, version: '', manifest: null };
      // Installed with the 5.5 setup, which wrote no file list: check the files once.
      const found = await components.inventory(root, 'ml', {
        signal,
        onProgress: (done, total) => this.progress({ phase: 'scan', done, total }),
      });
      return { root, installed: true, version: '', manifest: found };
    }
  }

  async mlStatus() {
    const info = await this.mlInstalled();
    const latest = this.cache?.find(v => v.manifests.ml);
    let update = null;
    if (latest && info.manifest) {
      const target = await this.targetManifest(latest, 'ml').catch(() => null);
      if (target) {
        const { changed } = components.plan(info.manifest, target.manifest);
        const size = changed.reduce(
          (n, id) => n + (latest.components.find(c => c.set === 'ml' && c.id === id)?.archive.size || 0),
          0,
        );
        update = { version: latest.version, changed, size, total: Object.keys(target.manifest.components).length };
      }
    }
    return { installed: info.installed, root: info.root, version: info.version, update, available: !!latest };
  }

  /** Installs or updates the add-on in the background: only changed components are downloaded. */
  startMl() {
    const entry = this.cache?.find(v => v.manifests.ml);
    if (!entry)
      throw Error(
        tr(
          'Die Versionsliste enthält noch keine KI-Reaktionsmodelle zum Herunterladen. Bitte nach Updates suchen.',
          'The version list does not contain AI reaction models to download yet. Please check for updates.',
        ),
      );
    return this.launch(
      { set: 'ml', kind: 'ml', version: entry.version, title: 'KI-Reaktionsmodelle', phase: 'prepare' },
      async signal => {
        const info = await this.mlInstalled({ signal, scan: true });
        const staged = await this.stage({ set: 'ml', entry, installed: info.manifest, root: info.root, signal });
        if (!staged.replaceCount && !staged.removeCount) return { installed: true, size: 0, unchanged: true };
        if (this.busy('ml'))
          throw Error(
            tr(
              'Eine KI-Reaktionsberechnung läuft gerade. Danach erneut versuchen.',
              'An AI reaction calculation is running. Try again afterwards.',
            ),
          );
        this.progress({ phase: 'install' });
        await fs.mkdir(info.root, { recursive: true });
        const copy = path.join(this.work, 'StudioUpdater-' + process.pid + '.exe');
        await fs.copyFile(this.updater, copy);
        await run(copy, ['apply', staged.planFile], signal).catch(async error => {
          const result = await readJson(path.join(this.work, 'last-result.json')).catch(() => null);
          throw Error(result?.message || error.message);
        });
        await fs.rm(path.join(this.work, 'last-result.json'), { force: true });
        await fs.rm(staged.folder, { recursive: true, force: true }).catch(() => {});
        return { installed: true, size: staged.size, parts: staged.changed };
      },
    );
  }

  async removeMl() {
    if (this.job?.set === 'ml')
      throw Error(tr('Bitte zuerst den laufenden Download abbrechen.', 'Please cancel the running download first.'));
    if (this.busy('ml'))
      throw Error(tr('Eine KI-Reaktionsberechnung läuft gerade.', 'An AI reaction calculation is running.'));
    const root = this.ml.find?.();
    if (!root) return false;
    // Only the folder that holds our file list (or our runtime folder) is removed.
    if (!fss.existsSync(path.join(root, 'runtime')))
      throw Error(
        tr('Unerwarteter Ordner; bitte manuell prüfen: ', 'Unexpected folder; please check it by hand: ') + root,
      );
    await fs.rm(path.join(root, 'runtime'), { recursive: true, force: true, maxRetries: 6, retryDelay: 300 });
    await fs.rm(path.join(root, 'ml-manifest.json'), { force: true });
    return true;
  }
}

module.exports = { UpdateService, compareVersions, parseFeed, allowedUrl };
