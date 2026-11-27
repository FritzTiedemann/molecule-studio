const { tr } = require('./language.cjs');
const fs = require('node:fs/promises'),
  path = require('node:path');
class SessionFile {
  constructor(file) {
    this.file = file;
    this.chain = Promise.resolve();
  }
  write(value) {
    const text = JSON.stringify(value);
    if (Buffer.byteLength(text) > 40 * 1024 * 1024)
      throw Error(
        tr(
          'Die Wiederherstellungsdaten überschreiten 40 MB. Bitte das Projekt regulär speichern.',
          'The recovery data exceed 40 MB. Please save the project normally.',
        ),
      );
    const run = async () => {
      const temp = this.file + '.pending';
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      try {
        await fs.writeFile(temp, text, 'utf8');
        await fs.rename(temp, this.file);
      } catch (e) {
        await fs.unlink(temp).catch(() => {});
        throw e;
      }
    };
    const result = this.chain.catch(() => {}).then(run);
    this.chain = result;
    return result;
  }
}
module.exports = { SessionFile };
