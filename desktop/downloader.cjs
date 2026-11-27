'use strict';
// Verified, resumable download of one file: the bytes go to "<target>.part"; an interrupted download continues
// where it stopped (HTTP Range), and the file is renamed to its target only when size and SHA-256 match.
// A target that already exists with the right checksum is not downloaded again.
// Inside Electron, the normal fs treats .asar files as folders; installation files must be read as plain files.
const { tr } = require('./language.cjs');
const fss = process.versions.electron ? require('original-fs') : require('node:fs');
const fs = fss.promises;
const path = require('node:path');
const crypto = require('node:crypto');

async function sha256Of(file, signal) {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fss.createReadStream(file)) {
    if (signal?.aborted) throw abortError();
    hash.update(chunk);
  }
  return hash.digest('hex');
}

function abortError() {
  const error = Error(tr('Download abgebrochen.', 'Download cancelled.'));
  error.name = 'AbortError';
  return error;
}

/**
 * asset: { url, size, sha256 }. fetch: fetch implementation. onProgress(bytesOfThisFile).
 * Returns the target path. Throws on HTTP errors, wrong size or wrong checksum (the partial file is deleted then).
 */
async function download({ asset, target, fetch, signal, onProgress = () => {}, userAgent }) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const existing = await fs.stat(target).catch(() => null);
  if (existing?.size === asset.size && (await sha256Of(target, signal)) === asset.sha256) {
    onProgress(asset.size);
    return target;
  }
  const part = target + '.part';
  let offset = (await fs.stat(part).catch(() => null))?.size || 0;
  if (offset > asset.size) {
    await fs.rm(part, { force: true });
    offset = 0;
  }
  let hash = crypto.createHash('sha256');
  if (offset) for await (const chunk of fss.createReadStream(part)) hash.update(chunk);
  if (offset < asset.size) {
    const headers = {
      ...(userAgent ? { 'User-Agent': userAgent } : {}),
      ...(offset ? { Range: 'bytes=' + offset + '-' } : {}),
    };
    const response = await fetch(asset.url, { signal, headers, cache: 'no-store' });
    if (!response.ok) throw Error('Download fehlgeschlagen (HTTP ' + response.status + ').');
    let file;
    if (offset && response.status !== 206) {
      // The server ignored Range and sends the whole file: start again from the beginning.
      offset = 0;
      hash = crypto.createHash('sha256');
    }
    try {
      file = await fs.open(part, offset ? 'a' : 'w');
      let size = offset,
        last = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (signal?.aborted) throw abortError();
        size += value.length;
        if (size > asset.size)
          throw Error(
            tr(
              'Die Datei ist größer als angekündigt; der Download wurde verworfen.',
              'The file is larger than announced; the download was discarded.',
            ),
          );
        hash.update(value);
        await file.write(value);
        if (Date.now() - last > 200) {
          last = Date.now();
          onProgress(size);
        }
      }
      offset = size;
    } catch (error) {
      if (signal?.aborted || error.name === 'AbortError') throw abortError();
      throw error;
    } finally {
      await file?.close();
    }
  }
  if (offset !== asset.size || hash.digest('hex') !== asset.sha256) {
    await fs.rm(part, { force: true });
    throw Error(
      tr(
        'Die heruntergeladene Datei ist beschädigt oder verändert (Prüfsumme stimmt nicht). Sie wurde gelöscht.',
        'The downloaded file is damaged or changed (checksum does not match). It was deleted.',
      ),
    );
  }
  await fs.rm(target, { force: true });
  await fs.rename(part, target);
  onProgress(asset.size);
  return target;
}

module.exports = { download, sha256Of, abortError };
