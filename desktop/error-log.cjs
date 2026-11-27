'use strict';
// A small local error log (userData/logs/molecule-studio.log), so that problems users report can be traced.
// Stays on this computer. Holds error messages and stack traces only, never project contents or arguments.
// At 1 MB the log moves to molecule-studio.1.log (one older file is kept).
const fs = require('node:fs');
const path = require('node:path');

const MAX_BYTES = 1024 * 1024;

class ErrorLog {
  constructor(folder) {
    this.folder = folder;
    this.file = path.join(folder, 'molecule-studio.log');
  }

  write(context, error) {
    try {
      fs.mkdirSync(this.folder, { recursive: true });
      if (fs.existsSync(this.file) && fs.statSync(this.file).size > MAX_BYTES) {
        fs.renameSync(this.file, path.join(this.folder, 'molecule-studio.1.log'));
      }
      const text = error instanceof Error ? error.stack || error.message : String(error);
      fs.appendFileSync(this.file, `${new Date().toISOString()} [${context}] ${text.slice(0, 4000)}\n`);
    } catch {
      // Logging must never cause a second error.
    }
  }
}

module.exports = { ErrorLog };
