'use strict';
// Managed program data below the user profile: work folders of running calculations, cache and project history.
const { tr } = require('./language.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const MB = 1024 * 1024;
const DAY = 86400000;
const CHROMIUM_CACHES = ['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'ShaderCache'];

class ManagedStorage {
  constructor(root, limits = {}) {
    this.root = path.resolve(root);
    this.active = new Set(); // work folders of isolated calculations
    this.persistent = new Set(); // work folders of long-lived chemistry workers
    this.limits = { cacheBytes: 256 * MB, cacheAge: 14 * DAY, historyBytes: 64 * MB, historyAge: 60 * DAY, ...limits };
    this.chain = Promise.resolve();
  }

  /** True when `target` lies below the data folder and no part of the path is a link. */
  async safe(target) {
    const rel = path.relative(this.root, path.resolve(target));
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel))
      throw Error(
        tr(
          'Der Pfad gehört nicht zu den temporären Programmdaten.',
          'The path does not belong to the temporary program data.',
        ),
      );
    let current = this.root;
    for (const part of rel.split(path.sep)) {
      current = path.join(current, part);
      try {
        if ((await fs.lstat(current)).isSymbolicLink()) return false;
      } catch (e) {
        if (e.code === 'ENOENT') return true;
        throw e;
      }
    }
    return true;
  }

  async scan(folder) {
    if (!(await this.safe(folder))) return [];
    let entries;
    try {
      entries = await fs.readdir(folder, { withFileTypes: true });
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
    const found = [];
    for (const e of entries) {
      const p = path.join(folder, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) found.push(...(await this.scan(p)));
      else if (e.isFile()) {
        let stat;
        try {
          stat = await fs.lstat(p);
        } catch (err) {
          if (err.code === 'ENOENT') continue;
          throw err;
        }
        if (stat.isFile()) found.push({ path: p, bytes: stat.size, time: stat.mtimeMs });
      }
    }
    return found;
  }

  async erase(folder) {
    if (!(await this.safe(folder))) return false;
    let stat;
    try {
      stat = await fs.lstat(folder);
    } catch (e) {
      if (e.code === 'ENOENT') return true;
      throw e;
    }
    if (stat.isSymbolicLink()) return false;
    if (stat.isDirectory()) {
      for (const e of await fs.readdir(folder)) await this.erase(path.join(folder, e));
      await fs.rmdir(folder).catch(e => {
        if (!['ENOENT', 'ENOTEMPTY', 'EBUSY', 'EPERM'].includes(e.code)) throw e;
      });
    } else {
      await fs.unlink(folder).catch(e => {
        if (!['ENOENT', 'EBUSY', 'EPERM'].includes(e.code)) throw e;
      });
    }
    return true;
  }

  /** Creates a work folder for a calculation. Persistent workers keep theirs until they exit. */
  job({ persistent = false } = {}) {
    const work = async () => {
      const dir = path.join(this.root, 'work', crypto.randomUUID());
      if (!(await this.safe(dir)))
        throw Error(
          tr(
            'Der Arbeitsordner enthält eine unerwartete Verknüpfung.',
            'The working folder contains an unexpected link.',
          ),
        );
      await fs.mkdir(dir, { recursive: true });
      (persistent ? this.persistent : this.active).add(dir);
      return dir;
    };
    const next = this.chain.catch(() => {}).then(work);
    this.chain = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  async finish(dir, { persistent = false } = {}) {
    const set = persistent ? this.persistent : this.active;
    if (!set.has(dir)) return;
    await this.erase(dir);
    set.delete(dir);
    // Isolated jobs are rare and large: tidy up afterwards. Persistent workers only end on errors or at exit.
    if (!persistent) await this.maintain();
  }

  maintain({ startup = false, clearCache = false } = {}) {
    const work = async () => {
      try {
        await this.perform({ startup, clearCache });
        this.lastMaintenance = Date.now();
        this.lastError = null;
      } catch (e) {
        this.lastError = e.message;
        throw e;
      }
    };
    const next = this.chain.catch(() => {}).then(work);
    this.chain = next.then(
      () => {},
      () => {},
    );
    return next;
  }

  async trim(folder, bytes, age, unnecessary = () => false) {
    const rows = (await this.scan(folder)).sort((a, b) => b.time - a.time);
    let total = 0;
    for (const r of rows) {
      if (unnecessary(r) || Date.now() - r.time > age || total + r.bytes > bytes) await this.erase(r.path);
      else total += r.bytes;
    }
    await this.emptyDirs(folder);
  }

  async emptyDirs(folder) {
    if (!(await this.safe(folder))) return;
    let entries;
    try {
      entries = await fs.readdir(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries)
      if (e.isDirectory() && !e.isSymbolicLink()) await this.emptyDirs(path.join(folder, e.name));
    if (!entries.length) await fs.rmdir(folder).catch(() => {});
  }

  /** Removes leftover work folders, but never one that a running calculation or worker uses. */
  async eraseStaleWork() {
    const root = path.join(this.root, 'work');
    let entries;
    try {
      entries = await fs.readdir(root);
    } catch (e) {
      if (e.code === 'ENOENT') return;
      throw e;
    }
    for (const name of entries) {
      const dir = path.join(root, name);
      if (!this.active.has(dir) && !this.persistent.has(dir)) await this.erase(dir);
    }
  }

  async perform({ startup, clearCache }) {
    if (startup && !this.active.size) {
      await this.eraseStaleWork();
      for (const name of CHROMIUM_CACHES) await this.erase(path.join(this.root, name));
    }
    if (clearCache && this.active.size) throw Error('Zuerst laufende Berechnungen beenden.');
    await this.eraseStaleWork();
    if (!this.active.size) {
      const cache = path.join(this.root, 'cache');
      if (clearCache) await this.erase(cache);
      else
        await this.trim(cache, this.limits.cacheBytes, this.limits.cacheAge, r =>
          /\.(?:cube|log|tmp|dat|npy)$/i.test(r.path),
        );
    }
    await this.trim(path.join(this.root, 'history'), this.limits.historyBytes, this.limits.historyAge);
  }

  async status() {
    const size = async name => (await this.scan(path.join(this.root, name))).reduce((n, r) => n + r.bytes, 0);
    return {
      cacheBytes: await size('cache'),
      workBytes: await size('work'),
      historyBytes: await size('history'),
      modelBytes: await size('reaction-local/pack'),
      downloadBytes: await size('reaction-local/staging'),
      limits: this.limits,
      activeJobs: this.active.size,
      lastMaintenance: this.lastMaintenance || null,
      maintenanceError: this.lastError || null,
    };
  }
}

module.exports = { ManagedStorage };
