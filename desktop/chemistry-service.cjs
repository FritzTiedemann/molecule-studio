'use strict';
// Runs chemistry requests in Python (chemistry/worker.py).
//
// Short, frequent requests (validation, import, names, …) go to a small pool of persistent worker processes,
// so RDKit loads once (≈ 5 ms per request instead of ≈ 400 ms). Long or memory-hungry requests keep running in
// their own process, so a crash, a time limit or a cancel never affects other work.
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
// The worker writes its messages in the interface language (chemistry/i18n.py).
const { language, tr } = require('./language.cjs');

const MB = 1024 * 1024;
const MAX_REQUEST_CHARS = 12 * MB;
const MAX_RESULT_CHARS = 60 * MB;

/** Actions that are quick, need no special memory and are safe to run in a long-lived process. */
const PERSISTENT_ACTIONS = new Set([
  'validate',
  'validateMany',
  'automaticValidation',
  'analyze',
  'import',
  'importSDF',
  'importSMILES',
  'bootstrap',
  'catalog',
  'cleanup',
  'normalizeLayout',
  'molfile',
  'generateName',
  'oxidationNumbers',
  'partialCharges',
  'nonbondingElectrons',
  'abbreviations',
  'structureSearch',
  'reactionQuantities',
  'atomMapping',
  'automaticAtomMapping',
  'exportRXN',
  'importRXN',
  'exportSDF',
  'checkReaction',
  'predictNMR',
  'periodicTable',
  'runtime',
  'parseNameClaim',
  'aromaticRings',
  'coordinationAnalysis',
  'reactionSafety',
  'descriptors',
  'quantumPlan',
]);

/** Actions that need the optional AI reaction package or the opt-in assistant. */
const AI_ACTIONS = new Set([
  'planReaction',
  'exploreReaction',
  'aiPrepare',
  'aiCompile',
  'aiNextMoves',
  'aiStructureContext',
  'aiNameContext',
]);

function timeLimit(action) {
  if (['molecularOrbitals', 'orbitalSurface', 'potentialSurface'].includes(action)) return 11 * 60 * 1000;
  if (AI_ACTIONS.has(action) || ['identify', 'verifyNameAlternatives'].includes(action)) return 5 * 60 * 1000;
  return 3 * 60 * 1000;
}

function stopProcess(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32' && Number.isInteger(child.pid)) {
    spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } else {
    child.kill();
  }
}

const cancelled = () => Error(tr('Berechnung abgebrochen.', 'Calculation cancelled.'));
const tooLong = () =>
  Error(tr('Die Berechnung hat ihr Zeitlimit erreicht.', 'The calculation reached its time limit.'));

/** One long-lived `worker.py --serve` process. Handles one request at a time. */
class PersistentWorker {
  constructor(service) {
    this.service = service;
    this.child = null;
    this.current = null; // {id, resolve, reject, timer}
    this.buffer = '';
    this.errors = '';
    this.work = null;
  }

  get busy() {
    return !!this.current;
  }

  async ensureStarted() {
    if (this.child) return;
    this.work = await this.service.storage.job({ persistent: true });
    const child = spawn(this.service.python, [this.service.script, '--serve'], {
      cwd: this.work,
      env: this.service.env(this.work),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => this.receive(chunk));
    child.stderr.on('data', chunk => {
      this.errors = (this.errors + chunk).slice(-6000);
    });
    child.stdin.on('error', () => {});
    child.on('error', error => this.exited('Chemielaufzeit: ' + error.message));
    child.on('close', () => this.exited());
  }

  receive(chunk) {
    this.buffer += chunk;
    if (this.buffer.length > MAX_RESULT_CHARS) {
      this.fail(Error(tr('Das Ergebnis ist zu groß.', 'The result is too large.')));
      return;
    }
    let newline;
    while ((newline = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      if (!line.trim()) continue;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        continue;
      }
      const job = this.current;
      if (!job || message.id !== job.id) continue;
      this.finishJob();
      if (message.ok) job.resolve(message.result);
      else job.reject(Error(message.error));
    }
  }

  run(id, request) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.fail(tooLong()), timeLimit(request.action));
      this.current = { id, resolve, reject, timer };
      this.child.stdin.write(JSON.stringify({ id, work: this.work, language: language(), request }) + '\n');
    });
  }

  finishJob() {
    if (this.current) clearTimeout(this.current.timer);
    this.current = null;
    this.service.dispatch();
  }

  /** Ends the running request with an error and restarts the process on the next request. */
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
    const detail =
      reason ||
      (this.errors
        ? tr('Der Rechenprozess wurde beendet.\n', 'The calculation process ended.\n') + this.errors.slice(-1200)
        : tr('Der Rechenprozess wurde beendet.', 'The calculation process ended.'));
    this.current = null;
    this.child = null;
    this.buffer = '';
    if (job) {
      clearTimeout(job.timer);
      job.reject(Error(detail));
    }
    const work = this.work;
    this.work = null;
    if (work) this.service.storage.finish(work, { persistent: true }).catch(() => {});
    this.service.dispatch();
  }

  stop() {
    const child = this.child;
    if (!child) return;
    try {
      child.stdin.end();
    } catch {}
    stopProcess(child);
  }
}

class ChemistryService {
  constructor({ root, storage, env, poolSize = 2 }) {
    this.python = path.join(root, 'runtime/python/python.exe');
    this.script = path.join(root, 'chemistry/worker.py');
    this.storage = storage;
    this.env = env;
    this.pool = Array.from({ length: poolSize }, () => new PersistentWorker(this));
    this.queue = []; // persistent requests waiting for a free worker
    this.isolated = new Map(); // id -> child process (null while the work folder is created)
    this.cancelledIds = new Set();
    this.closed = false;
  }

  run(request) {
    if (!request || typeof request.action !== 'string' || JSON.stringify(request).length > MAX_REQUEST_CHARS) {
      return Promise.reject(Error(tr('Ungültiger Berechnungsauftrag.', 'Invalid calculation request.')));
    }
    if (this.closed) return Promise.reject(Error(tr('Das Programm wird beendet.', 'The program is closing.')));
    const id = String(request.requestId || crypto.randomUUID());
    if (this.isolated.has(id) || this.queue.some(job => job.id === id) || this.pool.some(w => w.current?.id === id)) {
      return Promise.reject(Error(tr('Diese Berechnung läuft bereits.', 'This calculation is already running.')));
    }
    if (PERSISTENT_ACTIONS.has(request.action)) {
      return new Promise((resolve, reject) => {
        this.queue.push({ id, request, resolve, reject });
        this.dispatch();
      });
    }
    return this.runIsolated(id, request);
  }

  dispatch() {
    if (this.closed) return;
    for (const worker of this.pool) {
      if (!this.queue.length) return;
      if (worker.busy || worker.starting) continue;
      const job = this.queue.shift();
      worker.starting = true;
      worker
        .ensureStarted()
        .then(() => {
          worker.starting = false;
          return worker.run(job.id, job.request);
        })
        .then(job.resolve, error => {
          worker.starting = false;
          job.reject(error);
        });
    }
  }

  async runIsolated(id, request) {
    this.isolated.set(id, null);
    let work;
    try {
      work = await this.storage.job();
      if (this.cancelledIds.has(id)) throw cancelled();
      return await new Promise((resolve, reject) => {
        const child = spawn(this.python, [this.script], {
          cwd: work,
          env: this.env(work),
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        this.isolated.set(id, child);
        let output = '',
          errors = '',
          failure = null;
        const timer = setTimeout(() => {
          failure = tooLong();
          stopProcess(child);
        }, timeLimit(request.action));
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', chunk => {
          output += chunk;
          if (output.length > MAX_RESULT_CHARS) {
            failure = Error(tr('Das Ergebnis ist zu groß.', 'The result is too large.'));
            stopProcess(child);
          }
        });
        child.stderr.on('data', chunk => {
          errors = (errors + chunk).slice(-6000);
        });
        child.on('error', error => {
          failure = Error('Chemielaufzeit: ' + error.message);
        });
        child.on('close', () => {
          clearTimeout(timer);
          if (failure) return reject(failure);
          if (this.cancelledIds.has(id)) return reject(cancelled());
          try {
            const result = JSON.parse(output);
            if (!result.ok) throw Error(result.error);
            resolve(result.result);
          } catch (error) {
            reject(
              Error(
                error.message +
                  (output
                    ? ''
                    : errors
                      ? '\n' + errors
                      : tr('\nDer Rechenprozess wurde beendet.', '\nThe calculation process ended.')),
              ),
            );
          }
        });
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify({ ...request, language: language() }));
      });
    } finally {
      try {
        if (work) await this.storage.finish(work);
      } finally {
        this.isolated.delete(id);
        this.cancelledIds.delete(id);
      }
    }
  }

  cancel(id) {
    id = String(id);
    const queued = this.queue.findIndex(job => job.id === id);
    if (queued >= 0) {
      this.queue.splice(queued, 1)[0].reject(cancelled());
      return;
    }
    const worker = this.pool.find(w => w.current?.id === id);
    if (worker) {
      worker.fail(cancelled());
      return;
    }
    if (this.isolated.has(id)) {
      this.cancelledIds.add(id);
      stopProcess(this.isolated.get(id));
    }
  }

  get activeCount() {
    return this.isolated.size + this.queue.length + this.pool.filter(w => w.busy).length;
  }

  /** Stops every process. Used when the program quits. */
  close() {
    this.closed = true;
    for (const job of this.queue.splice(0)) job.reject(cancelled());
    for (const worker of this.pool) {
      if (worker.current) worker.fail(cancelled());
      else worker.stop();
    }
    for (const child of this.isolated.values()) stopProcess(child);
  }

  get runningCount() {
    return this.isolated.size + this.pool.filter(w => w.child).length;
  }
}

module.exports = { ChemistryService, PERSISTENT_ACTIONS, AI_ACTIONS, stopProcess };
