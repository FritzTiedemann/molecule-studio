'use strict';
// "Recently opened" list for the File menu and the file drop-down (max. 10 entries, newest first).
const fs = require('node:fs/promises');
const path = require('node:path');

const LIMIT = 10;

class RecentFiles {
  constructor(file) {
    this.file = file;
    this.items = [];
    this.chain = Promise.resolve();
  }

  async init() {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8'));
      if (Array.isArray(data)) this.items = data.filter(p => typeof p === 'string').slice(0, LIMIT);
    } catch {
      this.items = [];
    }
  }

  /** Only entries whose file still exists. */
  async list() {
    const present = [];
    for (const item of this.items) {
      if (
        await fs.stat(item).then(
          s => s.isFile(),
          () => false,
        )
      )
        present.push(item);
    }
    return present;
  }

  add(file) {
    const resolved = path.resolve(file);
    this.items = [resolved, ...this.items.filter(p => p.toLowerCase() !== resolved.toLowerCase())].slice(0, LIMIT);
    return this.persist();
  }

  clear() {
    this.items = [];
    return this.persist();
  }

  persist() {
    const task = this.chain
      .catch(() => {})
      .then(async () => {
        const temp = this.file + '.pending';
        await fs.writeFile(temp, JSON.stringify(this.items, null, 2));
        await fs.rename(temp, this.file);
      });
    this.chain = task;
    return task;
  }
}

module.exports = { RecentFiles };
