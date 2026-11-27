'use strict';
// Molecular orbitals and the surface potential in one long-lived Psi4 process (chemistry/qm_server.py).
//
// Before 5.6.3 every orbital started two new processes and computed the SCF again: 5–8 s per orbital even for
// ethene (measured 20.11.2026). The process here keeps the last wavefunctions, so another orbital of the same
// calculation only needs its grid. Each request is first checked by the chemistry service (action quantumPlan,
// a quick persistent worker): it returns a cached result, or the job for Psi4 and the file the result is kept in.
// Requests marked `prefetch` (orbitals next to HOMO/LUMO, prepared in the background) wait behind the user's own;
// a request for a result already on its way waits for that one instead of computing it twice.
const { tr } = require('./language.cjs');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { stopProcess } = require('./chemistry-service.cjs');

const ACTIONS = new Set(['molecularOrbitals', 'orbitalSurface', 'potentialSurface']);
const TIME_LIMIT = 11 * 60 * 1000;
const IDLE = 10 * 60 * 1000; // an unused process ends after this and frees its memory
const MAX_RESULT_CHARS = 60 * 1024 * 1024;

const cancelled = () => Error(tr('Berechnung abgebrochen.', 'Calculation cancelled.'));

class QuantumService {
  /** chemistry: the ChemistryService; env(work): the runtime environment (desktop/main.cjs). */
  constructor({ root, chemistry, storage, env }) {
    this.prefix = path.join(root, 'runtime/quantum');
    this.python = path.join(this.prefix, 'python.exe');
    this.script = path.join(root, 'chemistry/qm_server.py');
    this.chemistry = chemistry;
    this.storage = storage;
    this.env = env;
    this.child = null;
    this.work = null;
    this.buffer = '';
    this.errors = '';
    this.queue = []; // {id, file, job, prefetch, resolve, reject}
    this.current = null; // the job being computed, with its timer
    this.pending = new Map(); // result file -> promise of its result
    this.idleTimer = null;
    this.closed = false;
  }

  handles(action) {
    return ACTIONS.has(action);
  }

  async run(request) {
    if (this.closed) throw Error(tr('Das Programm wird beendet.', 'The program is closing.'));
    const id = String(request.requestId || crypto.randomUUID());
    const planned = await this.chemistry.run({
      ...request,
      action: 'quantumPlan',
      for: request.action,
      requestId: id + ':plan',
    });
    if (planned.cached) return planned.cached;
    const waiting = this.pending.get(planned.resultFile);
    if (waiting) {
      // The same result is on its way (a prefetch, or a second click): the user's request moves it up the queue.
      if (!request.prefetch) this.promote(planned.resultFile);
      return waiting;
    }
    const promise = new Promise((resolve, reject) => {
      this.queue.push({
        id,
        file: planned.resultFile,
        job: planned.job,
        prefetch: !!request.prefetch,
        resolve,
        reject,
      });
      this.order();
      this.next();
    }).finally(() => this.pending.delete(planned.resultFile));
    this.pending.set(planned.resultFile, promise);
    return promise;
  }

  /** The user's requests first, prefetches after them, each in the order they came. */
  order() {
    this.queue.sort((a, b) => Number(a.prefetch) - Number(b.prefetch));
  }

  promote(file) {
    const job = this.queue.find(j => j.file === file);
    if (job) {
      job.prefetch = false;
      this.order();
    }
  }

  async next() {
    if (this.current || this.starting || !this.queue.length || this.closed) return;
    clearTimeout(this.idleTimer);
    try {
      this.starting = true;
      await this.ensureStarted();
    } catch (error) {
      for (const job of this.queue.splice(0)) job.reject(error);
      return;
    } finally {
      this.starting = false;
    }
    const job = this.queue.shift();
    if (!job) return;
    job.timer = setTimeout(
      () =>
        this.fail(Error(tr('Die Berechnung hat ihr Zeitlimit erreicht.', 'The calculation reached its time limit.'))),
      TIME_LIMIT,
    );
    this.current = job;
    this.child.stdin.write(JSON.stringify({ id: job.id, request: job.job }) + '\n');
  }

  async ensureStarted() {
    if (this.child) return;
    if (!fs.existsSync(this.python)) {
      throw Error(
        tr(
          'Die native Molekülorbital-Laufzeit fehlt. Das vollständige Setup erneut installieren.',
          'The native molecular orbital runtime is missing. Install the complete setup again.',
        ),
      );
    }
    this.work = await this.storage.job({ persistent: true });
    const env = this.env(this.work);
    delete env.PYTHONHOME;
    delete env.PYTHONPATH;
    Object.assign(env, {
      PATH: [path.join(this.prefix, 'Library/bin'), this.prefix, env.PATH || ''].join(path.delimiter),
      PSIDATADIR: path.join(this.prefix, 'Library/share/psi4'),
      MOLECULE_STUDIO_QM_PREFIX: this.prefix,
      PSI_SCRATCH: this.work,
      PYTHONIOENCODING: 'utf-8',
    });
    const child = spawn(this.python, [this.script], {
      cwd: this.work,
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    this.buffer = '';
    this.errors = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => this.receive(chunk));
    child.stderr.on('data', chunk => {
      this.errors = (this.errors + chunk).slice(-6000);
    });
    child.stdin.on('error', () => {});
    child.on('error', error =>
      this.exited(tr('Quantenchemie-Laufzeit: ', 'Quantum chemistry runtime: ') + error.message),
    );
    child.on('close', () => this.exited());
  }

  receive(chunk) {
    this.buffer += chunk;
    if (this.buffer.length > MAX_RESULT_CHARS)
      return this.fail(Error(tr('Das Ergebnis ist zu groß.', 'The result is too large.')));
    let newline;
    while ((newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue; // Psi4 may print other lines
      }
      const job = this.current;
      if (!job || message.id !== job.id) continue;
      clearTimeout(job.timer);
      this.current = null;
      if (message.ok) {
        keep(job.file, message.result);
        job.resolve(message.result);
      } else job.reject(Error(message.error || 'Quantenrechnung fehlgeschlagen.'));
      this.afterJob();
    }
  }

  afterJob() {
    if (this.queue.length) return this.next();
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.stop(), IDLE);
    this.idleTimer.unref?.();
  }

  /** Ends the running request with an error; the process restarts for the next one (its wavefunctions are lost). */
  fail(error) {
    const job = this.current;
    this.current = null;
    if (job) {
      clearTimeout(job.timer);
      job.reject(error);
    }
    this.stop();
  }

  exited(reason) {
    const job = this.current;
    this.current = null;
    this.child = null;
    if (job) {
      clearTimeout(job.timer);
      job.reject(
        Error(
          reason || 'Der Quantenchemie-Prozess wurde beendet.' + (this.errors ? '\n' + this.errors.slice(-1200) : ''),
        ),
      );
    }
    const work = this.work;
    this.work = null;
    if (work) this.storage.finish(work, { persistent: true }).catch(() => {});
    if (!this.closed) this.next();
  }

  stop() {
    clearTimeout(this.idleTimer);
    const child = this.child;
    if (!child) return;
    try {
      child.stdin.end();
    } catch {}
    stopProcess(child);
  }

  cancel(id) {
    id = String(id);
    const queued = this.queue.findIndex(job => job.id === id);
    if (queued >= 0) return this.queue.splice(queued, 1)[0].reject(cancelled());
    if (this.current?.id === id) this.fail(cancelled());
    else this.chemistry.cancel(id + ':plan');
  }

  get busy() {
    return !!this.current || this.queue.length > 0;
  }

  close() {
    this.closed = true;
    for (const job of this.queue.splice(0)) job.reject(cancelled());
    if (this.current) this.fail(cancelled());
    else this.stop();
  }
}

/** Keeps a result for the next time, written whole or not at all (as chemistry/quantum.py, store). */
function keep(file, result) {
  try {
    const temporary = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(result));
    fs.renameSync(temporary, file);
  } catch {
    // Expected when the cache folder is gone or read-only: the result is still shown, only not kept.
  }
}

module.exports = { QuantumService };
