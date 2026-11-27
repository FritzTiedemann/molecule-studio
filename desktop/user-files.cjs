'use strict';
// Ledger of files the user opened or saved. The uninstaller (build/cleanup.ps1) never deletes listed files.
const { tr } = require('./language.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');

const product = 'org.moleculestudio.desktop';
const RESERVED = [
  'session.json',
  'user-files.json',
  'user-files.json.pending',
  '.molecule-studio-owner.json',
  'reaction-assistant.json',
];

class UserFiles {
  constructor(root) {
    this.root = path.resolve(root);
    this.file = path.join(this.root, 'user-files.json');
    this.chain = Promise.resolve();
    this.paths = new Set();
    /** Set when a damaged ledger was set aside at start; the app shows it once. */
    this.warning = null;
  }

  async init() {
    await fs.mkdir(this.root, { recursive: true });
    await fs.writeFile(path.join(this.root, '.molecule-studio-owner.json'), JSON.stringify({ product }));
    let text;
    try {
      text = await fs.readFile(this.file, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return;
      throw e;
    }
    try {
      const data = JSON.parse(text);
      if (data.product !== product || !Array.isArray(data.paths)) throw Error('invalid ledger');
      this.paths = new Set(data.paths.filter(p => typeof p === 'string').map(p => path.resolve(p)));
    } catch {
      // A damaged ledger must never stop the program from starting. Keep it for inspection and start empty.
      const aside = this.file + '.defekt-' + Date.now();
      await fs.rename(this.file, aside).catch(() => {});
      this.paths = new Set();
      this.warning =
        tr(
          'Die Liste gespeicherter Dateien war beschädigt und wurde neu angelegt (',
          'The list of saved files was damaged and has been recreated (',
        ) +
        path.basename(aside) +
        ').';
    }
  }

  isReserved(file) {
    const lower = path.resolve(file).toLowerCase();
    return RESERVED.some(name => lower === path.join(this.root, name).toLowerCase());
  }

  protect(file) {
    if (this.isReserved(file)) {
      return Promise.reject(
        Error(
          tr(
            'Dieser Dateiname ist für Programmdaten reserviert. Bitte einen anderen Speicherort wählen.',
            'This file name is reserved for program data. Please choose another location.',
          ),
        ),
      );
    }
    const resolved = path.resolve(file);
    // Autosave calls this for every save; only write the ledger when a new path appears.
    if (this.paths.has(resolved)) return this.chain.catch(() => {});
    const task = this.chain
      .catch(() => {})
      .then(async () => {
        this.paths.add(resolved);
        const temp = this.file + '.pending';
        await fs.writeFile(temp, JSON.stringify({ product, paths: [...this.paths] }, null, 2));
        await fs.rename(temp, this.file);
      });
    this.chain = task;
    return task;
  }
}

module.exports = { UserFiles, product };
