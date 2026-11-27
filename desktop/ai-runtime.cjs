'use strict';
const { tr } = require('./language.cjs');
const { isLocalAddress } = require('./network-guard.cjs');
const fs = require('node:fs/promises'),
  fss = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  net = require('node:net'),
  dns = require('node:dns/promises');
const { spawn, spawnSync } = require('node:child_process');
const catalog = require('./ai-manifest.json');
const abortError = () =>
  Object.assign(Error(tr('Vorgang abgebrochen.', 'Operation cancelled.')), { name: 'AbortError' });
function inside(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative !== '' && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative);
}
async function hash(file, signal) {
  const h = crypto.createHash('sha256');
  for await (const b of fss.createReadStream(file)) {
    if (signal?.aborted) throw abortError();
    h.update(b);
  }
  return h.digest('hex');
}
async function exists(file) {
  try {
    return await fs.stat(file);
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}
async function atomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const part = file + '.new';
  await fs.writeFile(part, data, { mode: 0o600 });
  await fs.rename(part, file);
}
function kill(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32')
    spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
      timeout: 8000,
    });
  else child.kill('SIGKILL');
}
async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function findFile(dir, name) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isSymbolicLink())
      throw Error(
        tr('Verknüpfungen sind im Modellpaket nicht erlaubt.', 'Links are not allowed in the model package.'),
      );
    if (e.isFile() && e.name.toLowerCase() === name.toLowerCase()) return f;
    if (e.isDirectory()) {
      const found = await findFile(f, name);
      if (found) return found;
    }
  }
  return null;
}
async function removeOwned(root, target) {
  if (!inside(root, target))
    throw Error(
      tr(
        'Der Löschpfad gehört nicht zum verwalteten Modellpaket.',
        'The path to delete does not belong to the managed model package.',
      ),
    );
  let current = path.resolve(target);
  while (current !== path.resolve(root)) {
    const stat = await fs.lstat(current).catch(e => {
      if (e.code === 'ENOENT') return null;
      throw e;
    });
    if (stat?.isSymbolicLink())
      throw Error(
        tr('Der Modellordner enthält eine unerwartete Verknüpfung.', 'The model folder contains an unexpected link.'),
      );
    current = path.dirname(current);
  }
  await fs.rm(target, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 });
}

async function extract(zip, destination, signal) {
  // Windows' included .NET archive reader; no external archive tool or installer.
  const script = String.raw`$ErrorActionPreference='Stop'
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $taskDestination=[IO.Path]::GetFullPath($env:STUDIO_AI_EXTRACT).TrimEnd('\')+'\'
 [IO.Directory]::CreateDirectory($taskDestination) | Out-Null
 $taskArchive=[IO.Compression.ZipFile]::OpenRead($env:STUDIO_AI_ARCHIVE)
 try {
  $taskSize=[long]0
  foreach($taskEntry in $taskArchive.Entries){
   $taskSize+=$taskEntry.Length
   if($taskSize -gt 4000000000){throw 'Archiv zu groß.'}
   $taskName=$taskEntry.FullName.Replace('/','\')
   if([IO.Path]::IsPathRooted($taskName) -or $taskName.Contains(':')){throw 'Ungültiger Archivpfad.'}
   $taskFile=[IO.Path]::GetFullPath([IO.Path]::Combine($taskDestination,$taskName))
   if(-not $taskFile.StartsWith($taskDestination,[StringComparison]::OrdinalIgnoreCase)){throw 'Archivpfad verlässt den Modellordner.'}
   if((($taskEntry.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000){throw 'Verknüpfung im Archiv.'}
  }
  foreach($taskEntry in $taskArchive.Entries){
   $taskFile=[IO.Path]::GetFullPath([IO.Path]::Combine($taskDestination,$taskEntry.FullName.Replace('/','\')))
   if($taskEntry.Name -eq ''){[IO.Directory]::CreateDirectory($taskFile) | Out-Null;continue}
   [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($taskFile)) | Out-Null
   [IO.Compression.ZipFileExtensions]::ExtractToFile($taskEntry,$taskFile,$true)
  }
 } finally {$taskArchive.Dispose()}`;
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const child = spawn(
    exe,
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    {
      windowsHide: true,
      env: { ...process.env, STUDIO_AI_ARCHIVE: zip, STUDIO_AI_EXTRACT: destination },
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  );
  let error = '';
  child.stderr.on('data', b => (error = (error + b).slice(-1200)));
  const stop = () => kill(child);
  signal?.addEventListener('abort', stop, { once: true });
  try {
    await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', code =>
        signal?.aborted
          ? reject(abortError())
          : code === 0
            ? resolve()
            : reject(
                Error(
                  tr('Modellarchiv konnte nicht entpackt werden. ', 'The model archive could not be unpacked. ') +
                    error,
                ),
              ),
      );
    });
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

async function readCompletion(response, signal, progress = () => {}) {
  const decoder = new TextDecoder();
  let buffer = '',
    content = '',
    refusal = '',
    finish = null,
    usage = {},
    bytes = 0,
    chunks = 0,
    last = 0,
    dataLines = [];
  const streaming = String(response.headers.get('content-type')).includes('text/event-stream');
  const event = () => {
    if (!dataLines.length) return;
    const raw = dataLines.join('\n');
    dataLines = [];
    if (raw === '[DONE]') return;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw Object.assign(
        Error(
          tr('Der Anbieter liefert einen ungültigen Antwortblock.', 'The provider sent an invalid response block.'),
        ),
        { code: 'invalid-output' },
      );
    }
    if (data.error)
      throw Object.assign(
        Error(tr('Der Anbieter hat die laufende Antwort abgebrochen.', 'The provider stopped the running answer.')),
        { code: 'provider-stream' },
      );
    const choice = data.choices?.[0],
      delta = choice?.delta || {};
    content += delta.content || '';
    refusal += delta.refusal || '';
    if (choice?.finish_reason) finish = choice.finish_reason;
    if (data.usage) usage = data.usage;
    chunks++;
    if (Date.now() - last > 300) {
      progress({
        phase: delta.reasoning_content || delta.reasoning ? 'thinking' : 'answering',
        receivedChunks: chunks,
      });
      last = Date.now();
    }
  };
  for await (const part of response.body) {
    if (signal?.aborted) throw signal.reason || abortError();
    bytes += part.length;
    if (bytes > 2 * 1024 * 1024)
      throw Object.assign(Error(tr('Die Modellantwort ist zu groß.', 'The model answer is too large.')), {
        code: 'output-limit',
      });
    buffer += decoder.decode(part, { stream: true });
    if (streaming) {
      let pos;
      while ((pos = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, pos).replace(/\r$/, '');
        buffer = buffer.slice(pos + 1);
        if (!line) event();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      }
    }
  }
  buffer += decoder.decode();
  if (!streaming) {
    try {
      return JSON.parse(buffer);
    } catch {
      throw Object.assign(
        Error(
          tr('Der Anbieter liefert kein gültiges Antwortformat.', 'The provider did not send a valid answer format.'),
        ),
        { code: 'invalid-output' },
      );
    }
  }
  if (buffer.startsWith('data:')) dataLines.push(buffer.slice(5).trim());
  event();
  if (!finish)
    throw Object.assign(
      Error(
        tr(
          'Die Modellverbindung endete vor der vollständigen Antwort. Bereits geprüfte Wege bleiben verfügbar.',
          'The model connection ended before the complete answer. Routes already checked remain available.',
        ),
      ),
      { code: 'stream-incomplete' },
    );
  return { choices: [{ finish_reason: finish, message: { content, refusal: refusal || null } }], usage };
}

class AIRuntime {
  constructor({
    dataDir,
    resourceRoot,
    safeStorage,
    fetcher = globalThis.fetch,
    onChange = () => {},
    manifest = catalog,
    test = false,
  }) {
    this.dataDir = path.resolve(dataDir);
    this.localRoot = path.join(this.dataDir, 'reaction-local');
    this.configFile = path.join(this.dataDir, 'reaction-assistant.json');
    this.resources = resourceRoot;
    this.storage = safeStorage;
    this.fetcher = fetcher;
    this.changed = onChange;
    this.manifest = manifest;
    this.test = test;
    this.config = {
      version: 1,
      qualityVersion: 2,
      mode: 'off',
      online: { baseUrl: 'https://api.openai.com/v1', model: '', format: 'schema' },
      maxCalls: 3,
      maxTokens: 6144,
      maxSeconds: 600,
      thinking: true,
      thinkingBudget: 2048,
    };
    this.activity = { phase: 'idle' };
    this.receipt = null;
    this.installController = null;
    this.running = null;
    this.starting = null;
    this.controllers = new Map();
    this.localExists = false;
  }
  async setGlossary(enable) {
    if (this.glossaryBusy)
      throw Error(tr('Wissenspaket wird gerade bearbeitet.', 'The knowledge package is being processed.'));
    this.glossaryBusy = true;
    try {
      if (enable) {
        const { data, rows } = await require('./reaction-glossary.cjs').download(this.fetcher);
        await atomic(this.glossaryFile, data);
        this.glossary = rows;
      } else {
        await fs.rm(this.glossaryFile, { force: true });
        this.glossary = [];
      }
      this.emit();
      return this.status();
    } finally {
      this.glossaryBusy = false;
    }
  }
  async init() {
    this.glossaryFile = path.join(this.dataDir, 'reaction-rxno.obo');
    this.glossary = [];
    try {
      this.glossary = require('./reaction-glossary.cjs').parse(await fs.readFile(this.glossaryFile));
    } catch {}
    const oldTemp = path.join(this.localRoot, 'temp');
    if (await exists(oldTemp)) await removeOwned(this.dataDir, oldTemp);
    let qualityUpgrade = false;
    try {
      const c = JSON.parse(await fs.readFile(this.configFile, 'utf8'));
      if (c.version === 1 && ['off', 'local', 'online'].includes(c.mode)) {
        qualityUpgrade = !c.qualityVersion;
        this.config = { ...this.config, ...c, online: { ...this.config.online, ...c.online } };
        this.config.qualityVersion = 2;
      }
    } catch (e) {
      if (e.code !== 'ENOENT') this.config.mode = 'off';
    }
    if (!Number.isFinite(this.config.maxSeconds)) this.config.maxSeconds = 600;
    if (![16384, 32768].includes(this.config.contextTokens)) this.config.contextTokens = 16384;
    if (qualityUpgrade && this.config.mode === 'local' && this.config.maxTokens < 4096) this.config.maxTokens = 6144;
    this.localExists = !!(await exists(this.localRoot));
    try {
      const r = JSON.parse(await fs.readFile(path.join(this.localRoot, 'pack/receipt.json'), 'utf8'));
      if (
        r.modelHash === this.manifest.model.sha256 &&
        r.runtimeVersion === this.manifest.runtimeVersion &&
        (await exists(path.join(this.localRoot, 'pack/model.gguf')))?.size === this.manifest.model.bytes
      )
        this.receipt = r;
      else this.previousReceipt = r;
    } catch {}
    return this.status();
  }
  status() {
    return {
      glossaryCount: this.glossary?.length || 0,
      mode: this.config.mode,
      enabled: this.config.mode !== 'off',
      online: {
        baseUrl: this.config.online.baseUrl,
        model: this.config.online.model,
        format: this.config.online.format,
        keyStored: !!this.config.online.encryptedKey,
      },
      maxCalls: this.config.maxCalls,
      maxTokens: this.config.maxTokens,
      maxSeconds: this.config.maxSeconds,
      thinking: this.config.thinking,
      thinkingBudget: this.config.thinkingBudget,
      contextTokens: this.config.contextTokens || 16384,
      local: {
        installed: !!this.receipt,
        exists: this.localExists,
        name: this.manifest.name,
        accelerator: this.receipt?.accelerator,
        managedFolder: this.localRoot,
        cpuDownloadBytes:
          this.manifest.model.bytes +
          this.manifest.runtime.filter(r => r.id === 'cpu').reduce((n, r) => n + r.bytes, 0),
        downloadBytes:
          this.manifest.model.bytes +
          this.manifest.runtime
            .filter(r => r.id === 'cpu' || r.id === 'cuda' || r.id === 'cuda-dll')
            .reduce((n, r) => n + r.bytes, 0),
        running: !!this.running,
        backend: this.running?.backend,
        update: this.updateInfo(),
      },
      activity: this.activity,
    };
  }
  // Studio: an installed package from an older manifest is updated piece by piece (model and runtime separately).
  updateInfo() {
    const old = this.previousReceipt;
    if (this.receipt || !old) return null;
    const modelChanged = old.modelHash !== this.manifest.model.sha256,
      runtimeChanged = old.runtimeVersion !== this.manifest.runtimeVersion;
    const runtimeBytes = this.manifest.runtime
      .filter(r => r.id === 'cpu' || old.accelerator === 'cuda')
      .reduce((n, r) => n + r.bytes, 0);
    return {
      from: old.runtimeVersion,
      modelChanged,
      runtimeChanged,
      accelerator: old.accelerator,
      bytes: (modelChanged ? this.manifest.model.bytes : 0) + (runtimeChanged ? runtimeBytes : 0),
    };
  }
  emit(activity) {
    if (activity) this.activity = activity;
    this.changed(this.status());
  }
  async persist() {
    await atomic(this.configFile, JSON.stringify(this.config, null, 2));
    this.emit();
    return this.status();
  }
  async configure(data) {
    if (!data || !['off', 'local', 'online'].includes(data.mode))
      throw Error(tr('Ausführungsart auswählen.', 'Choose how to run it.'));
    if (this.installController)
      throw Error(tr('Installation zuerst abschließen oder abbrechen.', 'Finish or cancel the installation first.'));
    const next = structuredClone(this.config);
    next.mode = data.mode;
    if (data.mode === 'local' && !this.receipt)
      throw Error(tr('Zuerst das lokale Modellpaket installieren.', 'Install the local model package first.'));
    if (data.mode === 'online') {
      const base = String(data.baseUrl || '').replace(/\/+$/, '');
      await this.onlineUrl(base);
      const model = String(data.model || '').trim();
      if (!model || model.length > 160 || /[\r\n\x00]/.test(model))
        throw Error(tr('Eine gültige Modellkennung eintragen.', 'Enter a valid model identifier.'));
      next.online = { ...next.online, baseUrl: base, model, format: data.format === 'json' ? 'json' : 'schema' };
      if (data.apiKey) {
        const key = String(data.apiKey).trim();
        if (key.length > 2000 || /[\r\n\x00]/.test(key))
          throw Error(tr('Der API-Schlüssel enthält ungültige Zeichen.', 'The API key contains invalid characters.'));
        if (!this.storage.isEncryptionAvailable())
          throw Error(
            tr(
              'Windows-Schlüsselschutz ist nicht verfügbar. Der Schlüssel wird nicht unverschlüsselt gespeichert.',
              'Windows key protection is not available. The key is not saved unencrypted.',
            ),
          );
        next.online.encryptedKey = this.storage.encryptString(key).toString('base64');
      }
      if (!next.online.encryptedKey) throw Error(tr('Einen API-Schlüssel eintragen.', 'Enter an API key.'));
      if (next.online.baseUrl !== this.config.online.baseUrl && !data.apiKey)
        throw Error(
          tr(
            'Für einen anderen Anbieter den Schlüssel erneut eingeben.',
            'Enter the key again for a different provider.',
          ),
        );
    }
    next.contextTokens = [16384, 32768].includes(Number(data.contextTokens))
      ? Number(data.contextTokens)
      : this.config.contextTokens || 16384;
    next.maxCalls = Math.max(1, Math.min(12, Math.floor(Number(data.maxCalls) || this.config.maxCalls)));
    next.maxTokens = Math.max(512, Math.min(65536, Math.floor(Number(data.maxTokens) || this.config.maxTokens)));
    next.maxSeconds = Math.max(
      120,
      Math.min(1800, Math.floor(Number(data.maxSeconds) || this.config.maxSeconds || 600)),
    );
    next.thinking = data.thinking === undefined ? this.config.thinking : !!data.thinking;
    next.thinkingBudget = Math.max(
      512,
      Math.min(4096, Math.floor(Number(data.thinkingBudget) || this.config.thinkingBudget || 2048)),
    );
    this.abortAll();
    await this.stop();
    this.config = next;
    return this.persist();
  }
  async forgetKey() {
    this.abortAll();
    if (this.config.mode === 'online') this.config.mode = 'off';
    delete this.config.online.encryptedKey;
    return this.persist();
  }
  async onlineUrl(base) {
    let u;
    try {
      u = new URL(base);
    } catch {
      throw Error(tr('Eine vollständige HTTPS-API-Adresse eintragen.', 'Enter a complete HTTPS API address.'));
    }
    if (u.username || u.password || u.search || u.hash || u.pathname.includes('..'))
      throw Error(
        tr(
          'Die API-Adresse darf keine Zugangsdaten oder Zusatzparameter enthalten.',
          'The API address must not contain credentials or extra parameters.',
        ),
      );
    if (this.test && u.protocol === 'http:' && u.hostname === '127.0.0.1') return u;
    if (u.protocol !== 'https:' || (u.port && u.port !== '443'))
      throw Error(
        tr('Für Online-Anbieter ist eine HTTPS-Adresse erforderlich.', 'Online providers need an HTTPS address.'),
      );
    const h = u.hostname.toLowerCase();
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.localhost') || net.isIP(h.replace(/^\[|\]$/g, '')))
      throw Error(
        tr(
          'Für Online-Anbieter eine öffentliche HTTPS-Adresse verwenden.',
          'Use a public HTTPS address for online providers.',
        ),
      );
    const addresses = await dns.lookup(h, { all: true });
    if (!addresses.length || addresses.some(a => isLocalAddress(a.address)))
      throw Error(
        tr('Die Online-Adresse verweist auf ein lokales Netz.', 'The online address points to a local network.'),
      );
    return u;
  }
  key() {
    try {
      return this.storage.decryptString(Buffer.from(this.config.online.encryptedKey, 'base64'));
    } catch {
      throw Error(
        tr(
          'Der gespeicherte API-Schlüssel kann unter diesem Windows-Konto nicht gelesen werden. Bitte erneut eingeben.',
          'The saved API key cannot be read under this Windows account. Please enter it again.',
        ),
      );
    }
  }
  async testConnection() {
    if (this.config.mode !== 'online')
      throw Error(
        tr('Online-Anbindung zuerst speichern und aktivieren.', 'Save and activate the online connection first.'),
      );
    await this.onlineUrl(this.config.online.baseUrl);
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 20000);
    try {
      const r = await this.fetcher(this.config.online.baseUrl + '/models', {
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + this.key() },
        redirect: 'error',
        signal: controller.signal,
      });
      if (!r.ok)
        throw Error(
          r.status === 401
            ? tr('API-Schlüssel wurde abgelehnt.', 'The API key was rejected.')
            : tr('Anbieter meldet HTTP ', 'Provider reports HTTP ') + r.status + '.',
        );
      const text = await r.text();
      if (text.length > 2000000)
        throw Error(tr('Die Anbieterauskunft ist zu groß.', "The provider's answer is too large."));
      const data = JSON.parse(text);
      return {
        ok: true,
        models: (data.data || [])
          .map(m => String(m.id))
          .filter(s => s.length < 160)
          .slice(0, 200),
      };
    } catch (e) {
      if (e.name === 'AbortError')
        throw Error(tr('Der Anbieter antwortet nicht rechtzeitig.', 'The provider does not answer in time.'));
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  async download(asset, target, signal, progress) {
    if (!inside(this.localRoot, target))
      throw Error(tr('Downloadziel nicht zulässig.', 'Download target not allowed.'));
    await fs.mkdir(path.dirname(target), { recursive: true });
    if ((await exists(target))?.size === asset.bytes && (await hash(target, signal)) === asset.sha256) {
      progress(asset.bytes);
      return;
    }
    const part = target + '.part';
    let offset = (await exists(part))?.size || 0;
    if (offset === asset.bytes) {
      if ((await hash(part, signal)) === asset.sha256) {
        await fs.rename(part, target);
        progress(offset);
        return;
      }
      await fs.unlink(part);
      offset = 0;
    }
    if (offset > asset.bytes) {
      await fs.unlink(part);
      offset = 0;
    }
    const r = await this.fetcher(asset.url, {
      cache: 'no-store',
      headers: offset ? { Range: 'bytes=' + offset + '-' } : {},
      signal,
      redirect: 'follow',
    });
    if (!r.ok)
      throw Error(
        tr('Download fehlgeschlagen (HTTP ', 'Download failed (HTTP ') +
          r.status +
          tr('). Erneut versuchen oder Paket entfernen.', '). Try again or remove the package.'),
      );
    if (offset && r.status !== 206) {
      offset = 0;
      await fs.writeFile(part, '');
    }
    if (r.status === 206 && !String(r.headers.get('content-range')).startsWith('bytes ' + offset + '-'))
      throw Error(tr('Die Fortsetzung des Downloads ist inkonsistent.', 'The resumed download is inconsistent.'));
    const h = crypto.createHash('sha256');
    if (offset) for await (const b of fss.createReadStream(part)) h.update(b);
    const file = await fs.open(part, offset ? 'a' : 'w');
    let size = offset,
      last = 0;
    try {
      for await (const chunk of r.body) {
        if (signal.aborted) throw abortError();
        size += chunk.length;
        if (size > asset.bytes)
          throw Error(
            tr('Download ist größer als das freigegebene Paket.', 'The download is larger than the approved package.'),
          );
        h.update(chunk);
        await file.write(chunk);
        if (Date.now() - last > 200) {
          progress(size);
          last = Date.now();
        }
      }
    } finally {
      await file.close();
    }
    if (size !== asset.bytes || h.digest('hex') !== asset.sha256) {
      await fs.unlink(part).catch(() => {});
      throw Error(
        tr(
          'Die Prüfsumme des Downloads stimmt nicht. Es wird nichts gestartet.',
          "The download's checksum does not match. Nothing is started.",
        ),
      );
    }
    await fs.rename(part, target);
    progress(size);
  }
  async install(accelerator = 'cuda') {
    if (this.installController)
      throw Error(tr('Eine Installation läuft bereits.', 'An installation is already running.'));
    if (this.receipt)
      throw Error(
        tr(
          'Das lokale Paket ist bereits installiert. Für einen Wechsel zuerst entfernen.',
          'The local package is already installed. Remove it first to switch.',
        ),
      );
    this.abortAll();
    await this.stop();
    const controller = (this.installController = new AbortController()),
      signal = controller.signal;
    this.localExists = true;
    const stage = path.join(this.localRoot, 'staging');
    try {
      await fs.mkdir(stage, { recursive: true });
      const disk = await fs.statfs(this.localRoot);
      if (Number(disk.bavail) * Number(disk.bsize) < 9e9)
        throw Error(
          tr(
            'Für die Installation werden mindestens 9 GB freier Speicher benötigt.',
            'The installation needs at least 9 GB of free space.',
          ),
        );
      const selected = this.manifest.runtime.filter(a => a.id === 'cpu' || accelerator === 'cuda');
      const total = selected.reduce((n, a) => n + a.bytes, 0) + this.manifest.model.bytes;
      let finished = 0;
      const old = this.previousReceipt,
        oldPack = path.join(this.localRoot, 'pack');
      // Studio: parts that did not change are taken over from the installed package instead of downloaded again.
      const sameRuntime = old && old.runtimeVersion === this.manifest.runtimeVersion;
      for (const a of selected) {
        if (
          sameRuntime &&
          (await exists(path.join(oldPack, 'runtime', a.id))) &&
          !(await exists(path.join(stage, 'runtime', a.id)))
        ) {
          await fs.cp(path.join(oldPack, 'runtime', a.id), path.join(stage, 'runtime', a.id), { recursive: true });
          finished += a.bytes;
          this.emit({ phase: 'download', file: a.file, done: finished, total });
          continue;
        }
        if (await exists(path.join(stage, 'runtime', a.id, '.complete'))) {
          finished += a.bytes;
          continue;
        }
        const zip = path.join(stage, a.file);
        await this.download(a, zip, signal, n =>
          this.emit({ phase: 'download', file: a.file, done: finished + n, total }),
        );
        this.emit({ phase: 'extract', file: a.file, done: finished + a.bytes, total });
        await extract(zip, path.join(stage, 'runtime', a.id), signal);
        await fs.writeFile(path.join(stage, 'runtime', a.id, '.complete'), '');
        finished += a.bytes;
      }
      if (
        old &&
        old.modelHash === this.manifest.model.sha256 &&
        !(await exists(path.join(stage, 'model.gguf'))) &&
        (await exists(path.join(oldPack, 'model.gguf')))
      )
        await fs.rename(path.join(oldPack, 'model.gguf'), path.join(stage, 'model.gguf'));
      await this.download(this.manifest.model, path.join(stage, 'model.gguf'), signal, n =>
        this.emit({ phase: 'download', file: this.manifest.model.file, done: finished + n, total }),
      );
      if (signal.aborted) throw abortError();
      const cpu = await findFile(path.join(stage, 'runtime/cpu'), 'llama-server.exe');
      if (!cpu)
        throw Error(
          tr('Die geprüfte Laufzeit enthält keinen Modellprozess.', 'The checked runtime contains no model process.'),
        );
      const gpu = accelerator === 'cuda' ? await findFile(path.join(stage, 'runtime/cuda'), 'llama-server.exe') : null;
      const dll =
        accelerator === 'cuda' ? await findFile(path.join(stage, 'runtime/cuda-dll'), 'cublas64_12.dll') : null;
      if (accelerator === 'cuda' && (!gpu || !dll))
        throw Error(tr('Die Grafikkarten-Laufzeit ist unvollständig.', 'The graphics card runtime is incomplete.'));
      const receipt = {
        version: 1,
        modelHash: this.manifest.model.sha256,
        runtimeVersion: this.manifest.runtimeVersion,
        accelerator,
        cpu: path.relative(stage, cpu),
        gpu: gpu && path.relative(stage, gpu),
        cudaDllDir: dll && path.relative(stage, path.dirname(dll)),
        cpuHash: await hash(cpu),
        gpuHash: gpu && (await hash(gpu)),
      };
      for (const a of selected) await fs.unlink(path.join(stage, a.file)).catch(() => {});
      const licenseDir = path.join(stage, 'licenses');
      await fs.mkdir(licenseDir, { recursive: true });
      for (const name of ['llama-cpp-MIT.txt', 'Qwen3-Apache-2.0.txt']) {
        const source = path.join(this.resources, 'licenses', name);
        if (await exists(source)) await fs.copyFile(source, path.join(licenseDir, name));
      }
      await fs.writeFile(path.join(stage, 'receipt.json'), JSON.stringify(receipt, null, 2));
      const pack = path.join(this.localRoot, 'pack');
      if (await exists(pack)) await removeOwned(this.dataDir, pack);
      await fs.rename(stage, pack);
      this.receipt = receipt;
      this.previousReceipt = null;
      this.emit({ phase: 'installed' });
      return this.status();
    } catch (e) {
      if (signal.aborted) {
        // Studio: the staging folder stays, so the next attempt continues the download (remove() deletes it).
        this.emit({ phase: 'cancelled' });
        throw abortError();
      }
      this.emit({
        phase: 'error',
        message: tr(
          'Installation nicht abgeschlossen. Du kannst fortsetzen oder alle Dateien entfernen.',
          'Installation not completed. You can continue or remove all files.',
        ),
      });
      throw e;
    } finally {
      this.installController = null;
      this.emit();
    }
  }
  cancelInstall() {
    this.installController?.abort();
  }
  async remove() {
    this.cancelInstall();
    this.abortAll();
    await this.stop();
    for (let i = 0; this.installController && i < 120; i++) await new Promise(r => setTimeout(r, 100));
    if (this.installController)
      throw Error(
        tr(
          'Der Download wird noch beendet. Kurz warten und erneut entfernen.',
          'The download is still finishing. Wait a moment and remove again.',
        ),
      );
    this.emit({ phase: 'removing' });
    if (this.config.mode === 'local') {
      this.config.mode = 'off';
      await this.persist();
    }
    if (await exists(this.localRoot)) await removeOwned(this.dataDir, this.localRoot);
    if (await exists(this.localRoot))
      throw Error(
        tr(
          'Einige Modell-Dateien konnten noch nicht entfernt werden. Das Programm schließen und erneut versuchen.',
          'Some model files could not be removed yet. Close the program and try again.',
        ),
      );
    this.receipt = null;
    this.localExists = false;
    this.emit({ phase: 'removed' });
    return this.status();
  }
  async start(signal) {
    if (this.config.mode !== 'local' || !this.receipt)
      throw Error(
        tr(
          'Lokalen Assistenten in den Einstellungen installieren und aktivieren.',
          'Install and activate the local assistant in the settings.',
        ),
      );
    if (this.running) return this.running;
    if (this.starting) return this.starting;
    this.starting = (async () => {
      const pack = path.join(this.localRoot, 'pack');
      this.emit({ phase: 'checking' });
      await this.verifyModel(pack, signal);
      const receipt = this.receipt,
        backends = receipt.accelerator === 'cuda' ? ['cuda', 'cpu'] : ['cpu'];
      let last = '';
      for (const backend of backends) {
        if (signal?.aborted) throw abortError();
        const relative = backend === 'cuda' ? receipt.gpu : receipt.cpu,
          exe = path.resolve(pack, relative || '');
        if (!inside(pack, exe) || (await hash(exe)) !== (backend === 'cuda' ? receipt.gpuHash : receipt.cpuHash))
          throw Error(
            tr(
              'Die lokale Laufzeit stimmt nicht mit dem geprüften Paket überein.',
              'The local runtime does not match the checked package.',
            ),
          );
        const port = await freePort(),
          key = crypto.randomBytes(32).toString('hex'),
          temp = path.join(this.localRoot, 'temp');
        await fs.mkdir(temp, { recursive: true });
        const paths = [
          path.dirname(exe),
          receipt.cudaDllDir && path.join(pack, receipt.cudaDllDir),
          path.join(this.resources, 'runtime/quantum/Library/bin'),
          path.join(this.resources, 'runtime/python'),
        ].filter(Boolean);
        const args = [
          '-m',
          path.join(pack, 'model.gguf'),
          '--host',
          '127.0.0.1',
          '--port',
          String(port),
          '--api-key',
          key,
          '--jinja',
          '--ctx-size',
          String(this.config.contextTokens || 16384),
          '--reasoning-format',
          'deepseek',
          '--reasoning-budget',
          String(Math.max(256, Math.min(this.config.thinkingBudget || 2048, this.config.maxTokens - 1024))),
          ...(backend === 'cuda' ? ['--flash-attn', 'on', '--cache-type-k', 'q8_0', '--cache-type-v', 'q8_0'] : []),
          '--parallel',
          '1',
          '--n-gpu-layers',
          backend === 'cuda' ? '99' : '0',
          '--no-webui',
          '--log-disable',
        ];
        const child = spawn(
          path.join(this.resources, 'runtime/python/python.exe'),
          ['-u', path.join(this.resources, 'chemistry/llama_supervisor.py'), String(process.pid), exe, ...args],
          {
            cwd: path.dirname(exe),
            windowsHide: true,
            env: {
              ...process.env,
              PATH: paths.join(path.delimiter) + path.delimiter + process.env.PATH,
              TEMP: temp,
              TMP: temp,
              HF_HOME: path.join(temp, 'hf'),
              LLAMA_CACHE: path.join(temp, 'llama'),
              CUDA_CACHE_DISABLE: '1',
              PYTHONNOUSERSITE: '1',
              PYTHONDONTWRITEBYTECODE: '1',
            },
            stdio: ['ignore', 'ignore', 'pipe'],
          },
        );
        let error = '';
        child.stderr.on(
          'data',
          b =>
            (error = (error + b.toString().replaceAll(key, tr('[Schlüssel entfernt]', '[key removed]'))).slice(-1800)),
        );
        child.on('error', e => (error = e.message));
        const stop = () => kill(child);
        signal?.addEventListener('abort', stop, { once: true });
        this.running = { child, backend, url: 'http://127.0.0.1:' + port + '/v1', key };
        child.once('exit', () => {
          if (this.running?.child === child) {
            this.running = null;
            this.emit();
          }
        });
        this.emit({ phase: 'loading', backend });
        try {
          for (let i = 0; i < 180; i++) {
            if (signal?.aborted) throw abortError();
            if (child.exitCode !== null) throw Error(error || 'Der lokale Modellprozess wurde beendet.');
            try {
              const r = await this.fetcher('http://127.0.0.1:' + port + '/health', {
                cache: 'no-store',
                headers: { Authorization: 'Bearer ' + key },
                signal: AbortSignal.timeout(1000),
              });
              if (r.ok) {
                this.emit({ phase: 'ready', backend });
                return this.running;
              }
            } catch {}
            await new Promise(r => setTimeout(r, 500));
          }
          throw Error(
            tr('Das Modell konnte nicht rechtzeitig geladen werden.', 'The model could not be loaded in time.'),
          );
        } catch (e) {
          last = e.message;
          kill(child);
          if (this.running?.child === child) this.running = null;
          if (signal?.aborted) throw abortError();
        } finally {
          signal?.removeEventListener('abort', stop);
        }
      }
      throw Error(
        tr('Lokale Laufzeit konnte nicht gestartet werden. ', 'The local runtime could not be started. ') + last,
      );
    })();
    try {
      return await this.starting;
    } finally {
      this.starting = null;
    }
  }
  // The full SHA-256 of the multi-gigabyte model is computed once; afterwards size and modification time identify it.
  async verifyModel(pack, signal) {
    const file = path.join(pack, 'model.gguf'),
      stat = await fs.stat(file),
      mark = stat.size + ':' + Math.round(stat.mtimeMs);
    if (this.verifiedModel === mark || this.receipt?.modelMark === mark) {
      this.verifiedModel = mark;
      return;
    }
    if ((await hash(file, signal)) !== this.manifest.model.sha256)
      throw Error(
        tr(
          'Das lokale Modell wurde verändert. Paket entfernen und neu installieren.',
          'The local model has been changed. Remove the package and install it again.',
        ),
      );
    this.verifiedModel = mark;
    if (this.receipt) {
      this.receipt = { ...this.receipt, modelMark: mark };
      await atomic(path.join(pack, 'receipt.json'), JSON.stringify(this.receipt, null, 2)).catch(() => {});
    }
  }
  async clearTemp() {
    const temp = path.join(this.localRoot, 'temp');
    if (!this.running && !this.starting && (await exists(temp))) await removeOwned(this.dataDir, temp);
  }
  async stop() {
    const running = this.running;
    this.running = null;
    if (running) {
      kill(running.child);
      for (let i = 0; i < 30 && running.child.exitCode === null; i++) await new Promise(r => setTimeout(r, 100));
    }
    await this.clearTemp();
    this.emit();
  }
  abortAll() {
    for (const c of this.controllers.values()) c.abort();
    this.controllers.clear();
  }
  // Cancelling ends the request only; the local model stays loaded for the next question (idle timer stops it later).
  cancel(id) {
    this.controllers.get(String(id))?.abort();
  }
  async withJob(id, work) {
    if (this.config.mode === 'off')
      throw Error(
        tr(
          'Reaktionsassistent zuerst in den Einstellungen aktivieren.',
          'Activate the reaction assistant in the settings first.',
        ),
      );
    if (this.controllers.size)
      throw Error(
        tr(
          'Eine Assistentensuche läuft bereits. Zuerst abbrechen oder abwarten.',
          'An assistant search is already running. Cancel it or wait first.',
        ),
      );
    clearTimeout(this.idleTimer);
    const controller = new AbortController();
    this.controllers.set(String(id), controller);
    this.jobStarted = Date.now();
    const limit = setTimeout(
      () =>
        controller.abort(
          Object.assign(
            Error(
              tr(
                'Das eingestellte Suchzeitlimit wurde erreicht. Bereits geprüfte Wege bleiben verfügbar.',
                'The set search time limit was reached. Routes already checked remain available.',
              ),
            ),
            { code: 'time-limit' },
          ),
        ),
      (this.config.maxSeconds || 600) * 1000,
    );
    limit.unref?.();
    try {
      return await work(controller.signal);
    } finally {
      clearTimeout(limit);
      this.controllers.delete(String(id));
      this.jobStarted = null;
      if (['request', 'thinking', 'answering'].includes(this.activity.phase)) this.emit({ phase: 'ready' });
      if (this.config.mode === 'local' && this.running) {
        this.idleTimer = setTimeout(() => this.stop().catch(() => {}), 90000);
        this.idleTimer.unref?.();
      }
    }
  }
  async promptTokens(runtime, messages, signal) {
    const base = runtime.url.slice(0, -3),
      headers = { Authorization: 'Bearer ' + runtime.key, 'Content-Type': 'application/json' };
    const formatted = await this.fetcher(base + '/apply-template', {
      cache: 'no-store',
      method: 'POST',
      headers,
      body: JSON.stringify({ messages, chat_template_kwargs: { enable_thinking: !!this.config.thinking } }),
      signal,
    });
    if (!formatted.ok)
      throw Error(
        tr('Lokale Kontextgröße konnte nicht geprüft werden.', 'The local context size could not be checked.'),
      );
    const { prompt } = await formatted.json();
    const tokenized = await this.fetcher(base + '/tokenize', {
      cache: 'no-store',
      method: 'POST',
      headers,
      body: JSON.stringify({ content: prompt, add_special: true }),
      signal,
    });
    if (!tokenized.ok)
      throw Error(tr('Lokaler Textumfang konnte nicht geprüft werden.', 'The local text length could not be checked.'));
    const data = await tokenized.json();
    if (!Array.isArray(data.tokens)) throw Error(tr('Ungültige lokale Tokenzählung.', 'Invalid local token count.'));
    return data.tokens.length;
  }
  async complete(messages, schema, { signal, used = 0, compact = false } = {}) {
    if (this.config.mode === 'off')
      throw Error(tr('Reaktionsassistent ist ausgeschaltet.', 'The reaction assistant is switched off.'));
    if (used >= this.config.maxCalls)
      throw Object.assign(Error('Das eingestellte Anfragelimit wurde erreicht.'), { code: 'request-limit' });
    messages = messages.map((m, i) =>
      i === 0
        ? {
            ...m,
            content:
              m.content +
              '\n\nRequired final JSON contract (use these exact keys and types): ' +
              JSON.stringify(schema),
          }
        : m,
    );
    let base,
      key,
      local = this.config.mode === 'local',
      inputTokens = 0;
    const thinking = local && this.config.thinking && !compact;
    if (local) {
      const runtime = await this.start(signal);
      base = runtime.url;
      key = runtime.key;
      inputTokens = await this.promptTokens(runtime, messages, signal);
    } else {
      await this.onlineUrl(this.config.online.baseUrl);
      base = this.config.online.baseUrl;
      key = this.key();
    }
    const format =
      !local && this.config.online.format === 'json'
        ? { type: 'json_object' }
        : { type: 'json_schema', json_schema: { name: 'reaction_assistant', strict: true, schema } };
    const maxTokens = local
      ? Math.min(this.config.maxTokens, (this.config.contextTokens || 16384) - inputTokens - 768)
      : this.config.maxTokens;
    if (
      maxTokens < 1024 ||
      (thinking &&
        maxTokens < Math.max(256, Math.min(this.config.thinkingBudget || 2048, this.config.maxTokens - 1024)) + 512)
    )
      throw Object.assign(
        Error(
          tr(
            'Der Fachkontext lässt zu wenig Platz für eine vollständige Antwort. Weniger Stoffe oder Teilreaktionen getrennt prüfen.',
            'The technical context leaves too little room for a complete answer. Check fewer substances or partial reactions separately.',
          ),
        ),
        { code: 'context-limit' },
      );
    const body = {
      model: local ? 'local-model' : this.config.online.model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      response_format: format,
    };
    if (local) {
      body.max_tokens = maxTokens;
      body.temperature = thinking ? 0.6 : 0.2;
      body.top_p = thinking ? 0.95 : 0.8;
      body.top_k = 20;
      body.min_p = 0;
      body.seed = 46;
      body.chat_template_kwargs = { enable_thinking: thinking };
    } else if (this.config.online.baseUrl === 'https://api.openai.com/v1') body.max_completion_tokens = maxTokens;
    else body.max_tokens = maxTokens;
    const timeout = AbortSignal.timeout((this.config.maxSeconds || 600) * 1000),
      combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
    this.emit({
      phase: 'request',
      provider: local ? 'local' : 'online',
      request: used + 1,
      limit: this.config.maxCalls,
      thinking,
      inputTokens,
      started: Date.now(),
    });
    try {
      const r = await this.fetcher(base + '/chat/completions', {
        cache: 'no-store',
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: combined,
        redirect: 'error',
      });
      if (!r.ok)
        throw Object.assign(
          Error(
            r.status === 401
              ? tr('API-Schlüssel wurde abgelehnt.', 'The API key was rejected.')
              : r.status === 429
                ? tr(
                    'Der Anbieter meldet ein Limit oder fehlendes Guthaben.',
                    'The provider reports a limit or missing credit.',
                  )
                : r.status === 404
                  ? tr(
                      'Modell oder API-Adresse nicht gefunden. Modellkennung und Anbieteradresse prüfen.',
                      'Model or API address not found. Check the model identifier and provider address.',
                    )
                  : r.status === 400
                    ? tr(
                        'Der Anbieter akzeptiert das gewählte Modell oder Ausgabeformat nicht. Einstellungen und Schema-/JSON-Modus prüfen.',
                        'The provider does not accept the chosen model or output format. Check the settings and schema/JSON mode.',
                      )
                    : tr('Modellanfrage fehlgeschlagen (HTTP ', 'Model request failed (HTTP ') + r.status + ').',
          ),
          { code: 'provider-' + r.status },
        );
      const data = await readCompletion(r, combined, phase =>
        this.emit({ ...this.activity, ...phase, request: used + 1, limit: this.config.maxCalls }),
      );
      const choice = data.choices?.[0];
      if (choice?.message?.refusal)
        throw Object.assign(Error(tr('Das Modell hat die Anfrage abgelehnt.', 'The model refused the request.')), {
          code: 'refusal',
        });
      if (choice?.finish_reason === 'length')
        throw Object.assign(
          Error(
            tr(
              'Die Modellantwort war am Ausgabelimit unvollständig. Ein kompakter neuer Versuch kann innerhalb des Anfragelimits folgen; bereits geprüfte Wege bleiben verfügbar.',
              'The model answer was incomplete at the output limit. A compact new attempt can follow within the request limit; routes already checked remain available.',
            ),
          ),
          { code: 'output-limit' },
        );
      const text = choice?.message?.content;
      if (typeof text !== 'string')
        throw Object.assign(
          Error(
            tr(
              'Der Anbieter hat keine strukturierte Antwort geliefert.',
              'The provider did not send a structured answer.',
            ),
          ),
          {
            code: 'invalid-output',
          },
        );
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw Object.assign(
          Error(
            tr(
              'Die Modellantwort enthält kein gültiges JSON. Die Antwort wird verworfen.',
              'The model answer contains no valid JSON. The answer is discarded.',
            ),
          ),
          {
            code: 'invalid-output',
          },
        );
      }
      const usage = {};
      for (const n of ['prompt_tokens', 'completion_tokens', 'total_tokens'])
        if (Number.isSafeInteger(data.usage?.[n]) && data.usage[n] >= 0) usage[n] = data.usage[n];
      const reasoning = data.usage?.completion_tokens_details?.reasoning_tokens;
      if (Number.isSafeInteger(reasoning) && reasoning >= 0) usage.reasoning_tokens = reasoning;
      return {
        value: parsed,
        usage,
        provider: local ? 'local' : 'online',
        backend: this.running?.backend,
        thinking,
        inputTokens,
      };
    } catch (e) {
      if (signal?.aborted) {
        if (signal.reason?.code === 'time-limit') throw signal.reason;
        throw abortError();
      }
      if (combined.aborted)
        throw Object.assign(Error('Das eingestellte Wartezeitlimit wurde erreicht.'), { code: 'time-limit' });
      throw e;
    } finally {
      this.emit({ phase: 'ready', backend: this.running?.backend });
    }
  }
  dispose() {
    clearTimeout(this.idleTimer);
    this.cancelInstall();
    this.abortAll();
    if (this.running) kill(this.running.child);
    this.running = null;
  }
}
module.exports = { AIRuntime, inside, hash, removeOwned, extract, readCompletion };
