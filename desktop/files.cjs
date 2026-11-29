'use strict';
// Project files: open, atomic save with external-change detection, and restorable earlier versions ("history").
const { tr } = require('./language.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const MB = 1024 * 1024;
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const MAX_PROJECT_BYTES = 40 * MB;
// Autosave runs about a second after every change. A version is only kept when the user saves explicitly
// or when the newest kept version is older than this interval.
const AUTO_VERSION_INTERVAL = 10 * MINUTE;
const MAX_VERSIONS = 60;
const MAX_MANUAL_VERSIONS = 30;
const MAX_HISTORY_BYTES_PER_PROJECT = 48 * MB;

const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const VERSION_NAME = /^([0-9]+)-([a-f0-9]+)(-m)?\.json$/;

function parseVersion(name) {
  const match = VERSION_NAME.exec(name);
  return match ? { id: name, time: Number(match[1]), manual: !!match[3] } : null;
}

/**
 * Decides which versions to keep, newest first: the newest always, everything from the last hour,
 * then the newest per hour for a day, then the newest per day. Manual saves are kept preferentially.
 * Exported for tests.
 */
function versionsToKeep(versions, now = Date.now()) {
  const sorted = [...versions].sort((a, b) => b.time - a.time);
  const keep = new Set();
  const buckets = new Set();
  let manual = 0;
  sorted.forEach((v, index) => {
    const age = now - v.time;
    if (index === 0 || age < HOUR) {
      keep.add(v.id);
      return;
    }
    if (v.manual && manual < MAX_MANUAL_VERSIONS) {
      manual++;
      keep.add(v.id);
      return;
    }
    const bucket = age < DAY ? 'h' + Math.floor(v.time / HOUR) : 'd' + Math.floor(v.time / DAY);
    if (!buckets.has(bucket)) {
      buckets.add(bucket);
      keep.add(v.id);
    }
  });
  return new Set(
    sorted
      .filter(v => keep.has(v.id))
      .slice(0, MAX_VERSIONS)
      .map(v => v.id),
  );
}

class ProjectFiles {
  constructor(dataDir, userFiles) {
    this.userFiles = userFiles;
    this.dataDir = dataDir;
    this.bindings = new Map();
    this.chain = Promise.resolve();
  }

  async open(file) {
    await this.userFiles?.protect(file);
    const stat = await fs.stat(file);
    if (stat.size > MAX_PROJECT_BYTES)
      throw Error(tr('Die Projektdatei ist größer als 40 MB.', 'The project file is larger than 40 MB.'));
    const text = await fs.readFile(file, 'utf8');
    const doc = JSON.parse(text.replace(/^﻿/, ''));
    if (!doc || typeof doc !== 'object' || (!Array.isArray(doc.projects) && !doc.project)) {
      throw Error(
        tr('Diese Datei enthält kein Molecule-Studio-Projekt.', 'This file contains no Molecule Studio project.'),
      );
    }
    const token = crypto.randomUUID();
    const canonical = path.resolve(file);
    this.bindings.set(token, { path: canonical, hash: digest(text), document: doc });
    return {
      token,
      path: canonical,
      document: doc,
      // Format 5 (since 5.8.0): projects with polymers. A newer format opens read-only.
      readonly: Number(doc.formatVersion || 1) > 5,
      legacy: !doc.formatVersion,
    };
  }

  /** Saves are queued so that two saves never write the same file at once. */
  save(token, document, savePath, { manual = true } = {}) {
    const task = this.chain.catch(() => {}).then(() => this.performSave(token, document, savePath, manual));
    this.chain = task;
    return task;
  }

  async performSave(token, document, savePath, manual) {
    const old = this.bindings.get(token);
    const target = savePath ? path.resolve(savePath) : old?.path;
    if (!target) throw Error(tr('Bitte zuerst einen Speicherort wählen.', 'Please choose a save location first.'));
    if (
      !document ||
      ![2, 3, 4, 5].includes(document.formatVersion) ||
      !Array.isArray(document.projects) ||
      document.projects.length < 1 ||
      document.projects.length > 200
    ) {
      throw Error(tr('Ungültiges Projektformat.', 'Invalid project format.'));
    }
    await this.userFiles?.protect(target);
    const text = JSON.stringify(document, null, 2);
    if (Buffer.byteLength(text) > MAX_PROJECT_BYTES)
      throw Error(tr('Das Projekt überschreitet 40 MB.', 'The project exceeds 40 MB.'));

    const sameFile = old && target.toLowerCase() === old.path.toLowerCase();
    let current = null;
    try {
      current = await fs.readFile(target, 'utf8');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      if (sameFile)
        throw Error(
          tr(
            'Die Projektdatei wurde verschoben oder entfernt. Bitte „Speichern unter“ verwenden.',
            'The project file was moved or removed. Please use “Save as”.',
          ),
        );
    }
    if (sameFile && current !== null && digest(current) !== old.hash) {
      throw Error(
        tr(
          'Die Datei wurde außerhalb des Programms geändert. Bitte als Kopie speichern.',
          'The file was changed outside the program. Please save as a copy.',
        ),
      );
    }
    if (current !== null && current !== text) await this.backup(target, current, { manual });

    const temporary = target + '.' + crypto.randomUUID() + '.tmp';
    let handle;
    try {
      handle = await fs.open(temporary, 'wx');
      await handle.writeFile(text, 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
      await renameWithRetry(temporary, target);
    } catch (e) {
      if (handle) await handle.close();
      await fs.unlink(temporary).catch(() => {});
      throw e;
    }
    const newToken = token || crypto.randomUUID();
    this.bindings.set(newToken, { path: target, hash: digest(text), document });
    return { token: newToken, path: target };
  }

  historyDir(file) {
    return path.join(this.dataDir, 'history', digest(path.resolve(file).toLowerCase()).slice(0, 24));
  }

  async versions(dir) {
    try {
      return (await fs.readdir(dir)).map(parseVersion).filter(Boolean);
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }

  /** Keeps the previous file content as a restorable version, then thins out older versions. */
  async backup(file, text, { manual = true, now = Date.now() } = {}) {
    const dir = this.historyDir(file);
    const existing = await this.versions(dir);
    const newest = existing.reduce((a, b) => (!a || b.time > a.time ? b : a), null);
    if (!manual && newest && now - newest.time < AUTO_VERSION_INTERVAL) return false;

    await fs.mkdir(dir, { recursive: true });
    const name = now + '-' + crypto.randomUUID().slice(0, 8) + (manual ? '-m' : '') + '.json';
    await fs.writeFile(path.join(dir, name), text, 'utf8');
    await this.prune(dir, now);
    return true;
  }

  async prune(dir, now = Date.now()) {
    const versions = await this.versions(dir);
    const keep = versionsToKeep(versions, now);
    let bytes = 0;
    const newestFirst = versions.sort((a, b) => b.time - a.time);
    for (const [index, v] of newestFirst.entries()) {
      const file = path.join(dir, v.id);
      const stat = await fs.stat(file).catch(e => {
        if (e.code === 'ENOENT') return null;
        throw e;
      });
      if (!stat) continue;
      bytes += stat.size;
      // The newest version is never removed, even when it alone exceeds the size budget.
      const overBudget = index > 0 && bytes > MAX_HISTORY_BYTES_PER_PROJECT;
      if (!keep.has(v.id) || overBudget) {
        await fs.unlink(file).catch(e => {
          if (e.code !== 'ENOENT') throw e;
        });
      }
    }
  }

  async history(token) {
    const file = this.bindings.get(token)?.path;
    if (!file) return [];
    return (await this.versions(this.historyDir(file))).sort((a, b) => b.time - a.time);
  }

  async restore(token, id) {
    const binding = this.bindings.get(token);
    if (!binding || !parseVersion(String(id))) throw Error(tr('Ungültiger Verlaufseintrag.', 'Invalid history entry.'));
    return JSON.parse(await fs.readFile(path.join(this.historyDir(binding.path), id), 'utf8'));
  }
}

/** Virus scanners and indexers briefly lock files on Windows; retry the final rename a few times. */
async function renameWithRetry(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fs.rename(from, to);
    } catch (e) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || attempt >= 5) throw e;
      await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
    }
  }
}

module.exports = { ProjectFiles, digest, versionsToKeep, parseVersion, AUTO_VERSION_INTERVAL };
