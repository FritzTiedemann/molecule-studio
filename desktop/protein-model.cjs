'use strict';
// The optional local protein structure model (since 5.8.0): ESMFold (Meta, MIT licence) with PyTorch for the CPU and
// the Hugging Face transformers library – downloaded only when the user asks in Settings → AI, never part of the
// setup (user's request 28.11.2026). Every file comes from its original source at a fixed address with its size and
// SHA-256 (desktop/protein-manifest.json, made by scripts/protein-manifest.py): the wheels from PyPI and the PyTorch
// index, the weights from Hugging Face at a fixed revision; the model's four small text files are in the manifest.
// Downloads resume (desktop/downloader.cjs). The packages are unpacked into the model's folder in the user's data and
// run by the program's own Python, in a process of their own that ends after each prediction (the model needs about
// 12 GB of memory while it runs).
const fss = require('node:fs'),
  fs = fss.promises,
  path = require('node:path'),
  { spawn } = require('node:child_process');
const { tr } = require('./language.cjs');
const { download, abortError } = require('./downloader.cjs');
const { removeOwned } = require('./ai-runtime.cjs');
const manifest = require('./protein-manifest.json');

const TOTAL = manifest.files.reduce((n, f) => n + f.bytes, 0);
const MAX_LENGTH = 1500;
// Not unpacked: C headers and CMake files of PyTorch (only for building extensions) and the modules of transformers'
// deprecated models. They hold the longest paths; Windows refuses paths over 260 characters (found in the first
// install test, 28.11.2026). The deprecated packages' __init__.py files stay: transformers imports those packages when
// it starts (second install test); their modules load only on use. Short folder names (c, n, p, m) for the same reason.
const SKIP = '^(torch/include/|torch/share/cmake/|transformers/models/deprecated/[^/]+/(?!__init__\\.py$))';

/** Unpacks a wheel (a zip) with Windows' own .NET archive reader, without the skipped parts; refuses links, paths
 * outside the folder and paths too long for Windows – before anything is written. */
async function unpack(zip, destination, signal) {
  const script = String.raw`$ErrorActionPreference='Stop'
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $dest=[IO.Path]::GetFullPath($env:STUDIO_UNPACK_TO).TrimEnd('\')+'\'
 [IO.Directory]::CreateDirectory($dest) | Out-Null
 $zip=[IO.Compression.ZipFile]::OpenRead($env:STUDIO_UNPACK_FROM)
 try {
  $todo=@()
  foreach($e in $zip.Entries){
   if($e.FullName -match $env:STUDIO_UNPACK_SKIP){continue}
   $name=$e.FullName.Replace('/','\')
   if([IO.Path]::IsPathRooted($name) -or $name.Contains(':')){throw 'BAD_PATH'}
   $file=[IO.Path]::GetFullPath([IO.Path]::Combine($dest,$name))
   if(-not $file.StartsWith($dest,[StringComparison]::OrdinalIgnoreCase)){throw 'BAD_PATH'}
   if((($e.ExternalAttributes -shr 16) -band 0xF000) -eq 0xA000){throw 'BAD_PATH'}
   if($file.Length -ge 259){throw ('LONG_PATH '+$file)}
   $todo+=,@($e,$file)
  }
  foreach($pair in $todo){
   $e=$pair[0];$file=$pair[1]
   if($e.Name -eq ''){[IO.Directory]::CreateDirectory($file) | Out-Null;continue}
   [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file)) | Out-Null
   [IO.Compression.ZipFileExtensions]::ExtractToFile($e,$file,$true)
  }
 } finally {$zip.Dispose()}`;
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const child = spawn(
    exe,
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    {
      windowsHide: true,
      env: { ...process.env, STUDIO_UNPACK_FROM: zip, STUDIO_UNPACK_TO: destination, STUDIO_UNPACK_SKIP: SKIP },
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  );
  let error = '';
  child.stderr.on('data', b => (error = (error + b).slice(-4000)));
  const stop = () => child.kill();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', code => {
        if (signal?.aborted) return reject(abortError());
        if (code === 0) return resolve();
        const long = /LONG_PATH ([^<"]+?)(?:_x000D_|<|")/.exec(error);
        reject(
          Error(
            long
              ? tr(
                  'Der Speicherort ist zu tief verschachtelt (Windows erlaubt höchstens 260 Zeichen je Pfad). Betroffen: ',
                  'The storage location is nested too deeply (Windows allows at most 260 characters per path). Affected: ',
                ) + long[1]
              : tr('Ein Paket ließ sich nicht entpacken: ', 'A package could not be unpacked: ') + path.basename(zip),
          ),
        );
      });
    });
  } finally {
    signal?.removeEventListener('abort', stop);
  }
}

class ProteinModel {
  /** dataDir: the program's user data; python: the program's Python; script: chemistry/esmfold_worker.py; env: the
   * environment for Python (runtimeEnv); fetcher: fetch for downloads; onChange(status). */
  constructor({ dataDir, python, script, env, fetcher, onChange = () => {} }) {
    this.root = path.join(dataDir, 'models', 'esm');
    this.python = python;
    this.script = script;
    this.env = env;
    this.fetcher = fetcher;
    this.onChange = onChange;
    this.job = null;
    this.running = null;
  }
  get current() {
    return path.join(this.root, 'c');
  }
  installed() {
    try {
      const info = JSON.parse(fss.readFileSync(path.join(this.current, 'installed.json'), 'utf8'));
      return info.revision === manifest.revision && fss.existsSync(path.join(this.current, 'm', 'pytorch_model.bin'));
    } catch {
      return false;
    }
  }
  status() {
    return {
      installed: this.installed(),
      name: manifest.name,
      size: TOTAL,
      license: manifest.license,
      root: this.root,
      job: this.job
        ? { phase: this.job.phase, done: this.job.done, total: TOTAL, file: this.job.file, error: this.job.error }
        : null,
      busy: !!this.running,
    };
  }
  emit(patch) {
    if (patch && this.job) Object.assign(this.job, patch);
    this.onChange(this.status());
  }

  async install() {
    if (this.job && !this.job.error) return this.status();
    // Room for the download and the unpacked packages (the weights are moved, not copied).
    await fs.mkdir(this.root, { recursive: true });
    const disk = await fs.statfs(this.root).catch(() => null);
    const need = TOTAL + 2 * 1024 ** 3;
    if (disk && disk.bavail * disk.bsize < need)
      throw Error(
        tr(
          `Zu wenig freier Speicher: gebraucht werden etwa ${Math.ceil(need / 1024 ** 3)} GB.`,
          `Not enough free storage: about ${Math.ceil(need / 1024 ** 3)} GB are needed.`,
        ),
      );
    const controller = new AbortController();
    this.job = { phase: 'download', done: 0, file: '', controller };
    this.emit();
    // Not awaited: the window follows the progress through onChange.
    this.run(controller.signal).catch(error => {
      if (error?.name === 'AbortError') {
        this.job = null;
        this.emit();
      } else this.emit({ phase: 'failed', error: String(error?.message || error) });
    });
    return this.status();
  }
  async run(signal) {
    const downloads = path.join(this.root, 'd'),
      stage = path.join(this.root, 'n');
    await fs.rm(stage, { recursive: true, force: true });
    await fs.mkdir(path.join(stage, 'm'), { recursive: true });
    let finished = 0;
    for (const f of manifest.files) {
      if (signal.aborted) throw abortError();
      const target = path.join(downloads, f.file);
      this.emit({ phase: 'download', file: f.file, done: finished });
      await download({
        asset: { url: f.url, size: f.bytes, sha256: f.sha256 },
        target,
        fetch: this.fetcher,
        signal,
        userAgent: 'MoleculeStudio',
        onProgress: n => this.emit({ done: finished + n }),
      });
      finished += f.bytes;
      if (f.kind === 'wheel') {
        this.emit({ phase: 'extract', file: f.file, done: finished });
        await unpack(target, path.join(stage, 'p'), signal);
      } else await fs.rename(target, path.join(stage, 'm', f.file));
    }
    for (const [name, text] of Object.entries(manifest.inline))
      await fs.writeFile(path.join(stage, 'm', name), text, 'utf8');
    await fs.writeFile(
      path.join(stage, 'installed.json'),
      JSON.stringify({ revision: manifest.revision, name: manifest.name, installed: new Date().toISOString() }),
    );
    // The new installation replaces an older one in one step.
    await fs.rm(this.current, { recursive: true, force: true });
    await fs.rename(stage, this.current);
    await fs.rm(downloads, { recursive: true, force: true });
    this.job = null;
    this.emit();
  }
  cancel() {
    this.job?.controller?.abort();
    return this.status();
  }
  async remove() {
    if (this.running) throw Error(tr('Gerade läuft eine Vorhersage.', 'A prediction is running.'));
    this.cancel();
    if (fss.existsSync(this.root)) await removeOwned(path.dirname(this.root), this.root);
    this.job = null;
    this.emit();
    return this.status();
  }

  /** A predicted structure (PDB text) for an amino acid sequence. */
  async predict(sequence) {
    const seq = String(sequence || '').toUpperCase();
    if (!/^[ACDEFGHIKLMNPQRSTVWY]+$/.test(seq))
      throw Error(
        tr(
          'Die Sequenz enthält Zeichen, die keine der 20 Aminosäuren sind (z. B. X).',
          'The sequence holds characters that are not one of the 20 amino acids (such as X).',
        ),
      );
    if (seq.length > MAX_LENGTH)
      throw Error(
        tr(
          `Höchstens ${MAX_LENGTH} Aminosäuren: längere Proteine brauchen mehr Arbeitsspeicher, als ein Arbeitsplatzrechner hat.`,
          `At most ${MAX_LENGTH} amino acids: longer proteins need more memory than a desktop computer has.`,
        ),
      );
    if (!this.installed())
      throw Error(
        tr('Das lokale Strukturmodell ist nicht installiert.', 'The local structure model is not installed.'),
      );
    if (this.running) throw Error(tr('Es läuft schon eine Vorhersage.', 'A prediction is already running.'));
    const child = spawn(this.python, ['-I', this.script, this.current], {
      windowsHide: true,
      env: this.env(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.running = child;
    this.emit();
    let out = '',
      err = '';
    child.stdout.on('data', b => (out += b));
    child.stderr.on('data', b => (err = (err + b).slice(-4000)));
    child.stdin.end(JSON.stringify({ sequence: seq, language: tr('de', 'en') }));
    const timer = setTimeout(() => child.kill(), 60 * 60 * 1000);
    try {
      const code = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', resolve);
      });
      const line = out.trim().split('\n').pop() || '';
      let r = null;
      try {
        r = JSON.parse(line);
      } catch {
        // reported below
      }
      if (r?.ok && /^ATOM {2}/m.test(r.text || '')) return { text: r.text, seconds: r.seconds };
      throw Error(
        r?.error ||
          (code
            ? tr('Die Vorhersage wurde abgebrochen', 'The prediction stopped') +
              ` (${code}). ` +
              (/memory|alloc/i.test(err)
                ? tr('Wahrscheinlich reicht der Arbeitsspeicher nicht.', 'Probably there is not enough memory.')
                : err.split('\n').filter(Boolean).pop() || '')
            : tr('Die Vorhersage lieferte keine Struktur.', 'The prediction gave no structure.')),
      );
    } finally {
      clearTimeout(timer);
      this.running = null;
      this.emit();
    }
  }
  stop() {
    this.running?.kill();
  }
}

module.exports = { ProteinModel, TOTAL, MAX_LENGTH, SKIP, unpack };
