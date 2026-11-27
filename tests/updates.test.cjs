'use strict';
// Program updates (desktop/updates.cjs): feed checking, start-up prompt rules, background jobs, verified downloads.
// The piecewise part (inventories, plan, StudioUpdater.exe) is tested in components.test.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { UpdateService, compareVersions, parseFeed, allowedUrl } = require('../desktop/updates.cjs');

const root = path.resolve(__dirname, '..');
const scratch = path.join(root, '.test-data', 'updates-' + Date.now());
const setup = Buffer.from('MZ fake setup bytes '.repeat(1000));
const sha = crypto.createHash('sha256').update(setup).digest('hex');
const file = (version, extra = {}) => ({
  kind: 'setup',
  name: `MoleculeStudio-Setup-${version}-x64.exe`,
  url: `https://example.org/v${version}/setup.exe`,
  size: setup.length,
  sha256: sha,
  ...extra,
});
const feed = versions => JSON.stringify({ format: 1, product: 'Molecule Studio', versions });

/** fetch stand-in: the feed at the feed URL, the setup bytes everywhere else. */
function fakeFetch(feedText, body = setup) {
  const calls = [];
  const fetch = async url => {
    calls.push(url);
    if (url.endsWith('.json')) return { ok: true, status: 200, text: async () => feedText };
    let sent = false;
    return {
      ok: true,
      status: 200,
      body: {
        getReader: () => ({
          read: async () => (sent ? { done: true } : ((sent = true), { done: false, value: new Uint8Array(body) })),
        }),
      },
    };
  };
  return { fetch, calls };
}

function service(feedText, options = {}) {
  const dir = path.join(scratch, String(Math.random()).slice(2));
  fs.mkdirSync(dir, { recursive: true });
  const { fetch, calls } = fakeFetch(feedText, options.body);
  const events = [];
  const updates = new UpdateService({
    feedUrl: 'https://example.org/feed.json',
    version: '5.5.0',
    fetch,
    dataDir: dir,
    downloads: path.join(dir, 'downloads'),
    work: path.join(dir, 'work'),
    onProgress: job => events.push(job),
  });
  return { updates, calls, dir, events };
}

/** Resolves with the finished job (done, error or cancelled). */
const finished = events =>
  new Promise(resolve => {
    const timer = setInterval(() => {
      const last = events.at(-1);
      if (last && ['done', 'error', 'cancelled'].includes(last.phase)) {
        clearInterval(timer);
        resolve(last);
      }
    }, 10);
  });

test('version order is numeric', () => {
  assert.equal(compareVersions('5.10.0', '5.9.3'), 1);
  assert.equal(compareVersions('5.5.0', '5.5.0'), 0);
  assert.equal(compareVersions('5.4.9', '5.5'), -1);
});

test('only HTTPS addresses are accepted (http only for local tests)', () => {
  assert.ok(allowedUrl('https://github.com/a/b'));
  assert.ok(!allowedUrl('http://example.org/feed.json'));
  assert.ok(!allowedUrl('https://user:pw@example.org/'));
  assert.ok(!allowedUrl('file:///C:/feed.json'));
  assert.ok(allowedUrl('http://127.0.0.1:8123/feed.json', { allowLocal: true }));
});

test('feed entries without a valid setup file are dropped; invalid components are ignored', () => {
  const versions = parseFeed(
    feed([
      {
        version: '5.6.0',
        files: [file('5.6.0')],
        components: [
          {
            id: 'app',
            set: 'program',
            hash: sha,
            archive: { name: 'program-app-1.zip', url: 'https://example.org/a.zip', size: 10, sha256: sha },
          },
          {
            id: 'app',
            set: 'program',
            hash: sha,
            archive: { name: '../evil.zip', url: 'https://example.org/a.zip', size: 10, sha256: sha },
          },
          {
            id: 'app',
            set: 'program',
            hash: sha,
            archive: { name: 'x.zip', url: 'http://example.org/a.zip', size: 10, sha256: sha },
          },
        ],
      },
      { version: '5.7.0', files: [file('5.7.0', { url: 'http://example.org/x.exe' })] },
      { version: '5.8.0', files: [file('5.8.0', { sha256: 'abc' })] },
      { version: '5.9.0', files: [file('5.9.0', { name: '..\\evil.exe' })] },
      { version: 'x', files: [file('1.0.0')] },
      { version: '5.4.0', files: [file('5.4.0')] },
    ]),
  );
  assert.deepEqual(
    versions.map(v => v.version),
    ['5.6.0', '5.4.0'],
  );
  assert.equal(versions[0].components.length, 1);
  assert.throws(() => parseFeed('{"format":2}'));
  assert.throws(() => parseFeed('<html>'));
});

test('start-up prompt: newer version offered, skipped versions and "do not notify" respected', async () => {
  const { updates } = service(
    feed([
      { version: '5.6.0', files: [file('5.6.0')] },
      { version: '5.5.0', files: [file('5.5.0')] },
    ]),
  );
  await updates.init();
  const first = await updates.check({ startup: true });
  assert.equal(first.offer.version, '5.6.0');
  assert.equal(first.delta, null, 'without a file list only the complete setup works');
  await updates.setSettings({ skip: '5.6.0' });
  assert.equal((await updates.check({ startup: true })).offer, null);
  assert.equal((await updates.check()).offer.version, '5.6.0', 'the settings still list it');
  await updates.setSettings({ unskip: '5.6.0', notify: false });
  assert.equal((await updates.check({ startup: true })).offer, null);
  const again = new UpdateService({
    feedUrl: updates.feedUrl,
    version: '5.5.0',
    fetch: updates.fetch,
    dataDir: path.dirname(updates.settingsFile),
    downloads: updates.downloads,
    work: updates.work,
  });
  await again.init();
  assert.equal(again.status().notify, false, 'settings survive a restart');
});

test('no newer version, no offer; no feed configured, no request', async () => {
  const { updates, calls } = service(feed([{ version: '5.5.0', files: [file('5.5.0')] }]));
  assert.equal((await updates.check({ startup: true })).offer, null);
  const unconfigured = new UpdateService({
    feedUrl: '',
    version: '5.5.0',
    fetch: async () => {
      throw Error('no');
    },
    dataDir: scratch,
    downloads: scratch,
    work: scratch,
  });
  assert.equal((await unconfigured.check({ startup: true })).configured, false);
  assert.equal(calls.length, 1);
});

test('complete setup downloads in the background, verified, and is reused', async () => {
  const { updates, calls, events } = service(feed([{ version: '5.4.0', files: [file('5.4.0')] }]));
  await updates.check();
  const job = updates.startSetup('5.4.0');
  assert.equal(job.phase, 'download', 'returns at once; the download runs in the background');
  assert.throws(() => updates.startSetup('5.4.0'), /bereits/, 'one download at a time');
  const done = await finished(events);
  assert.equal(done.phase, 'done', done.message);
  assert.deepEqual(fs.readFileSync(done.path), setup);
  assert.equal(await updates.verifiedDownload('5.4.0'), done.path);
  const before = calls.length;
  events.length = 0;
  updates.startSetup('5.4.0');
  await finished(events);
  assert.equal(calls.length, before, 'a verified file is not downloaded again');
});

test('a tampered download is deleted and reported', async () => {
  const tampered = Buffer.from(setup);
  tampered[10] ^= 1;
  const { updates, events } = service(feed([{ version: '5.4.0', files: [file('5.4.0')] }]), { body: tampered });
  await updates.check();
  updates.startSetup('5.4.0');
  const done = await finished(events);
  assert.equal(done.phase, 'error');
  assert.match(done.message, /Prüfsumme/);
  assert.deepEqual(fs.readdirSync(updates.downloads), []);
});

test('piecewise program update is refused for an installation without a file list', async () => {
  const { updates, events } = service(feed([{ version: '5.6.0', files: [file('5.6.0')] }]));
  await updates.check();
  updates.startProgramUpdate('5.6.0');
  const done = await finished(events);
  assert.equal(done.phase, 'error');
  assert.match(done.message, /vollständigen Setup/);
});

// Fallback server (the developer's laptop): its version list is accepted only with a valid signature.
const { newKeyPair, verifyFeed } = require('../desktop/feed-signature.cjs');

/** A service with GitHub (feed.json) and the fallback server (server.json + .sig); `github` false = unreachable. */
function withFallback({ serverText, signature, key, github = true, githubText }) {
  const dir = path.join(scratch, String(Math.random()).slice(2));
  fs.mkdirSync(dir, { recursive: true });
  const calls = [];
  const fetch = async url => {
    calls.push(url);
    if (url === 'https://example.org/feed.json') {
      if (!github) throw Object.assign(Error('fetch failed'), { cause: { code: 'ENOTFOUND' } });
      return { ok: true, status: 200, text: async () => githubText };
    }
    if (url === 'https://laptop.example.net/server.json')
      return { ok: true, status: 200, text: async () => serverText };
    if (url === 'https://laptop.example.net/server.json.sig')
      return { ok: true, status: 200, text: async () => signature };
    return { ok: false, status: 404, text: async () => '' };
  };
  const updates = new UpdateService({
    feedUrl: 'https://example.org/feed.json',
    fallbackUrl: 'https://laptop.example.net/server.json',
    feedKey: key,
    version: '5.5.0',
    fetch,
    dataDir: dir,
    downloads: path.join(dir, 'downloads'),
    work: path.join(dir, 'work'),
  });
  return { updates, calls };
}

test('feed signature: Ed25519 over the exact text; another key or a changed text fails', () => {
  const keys = newKeyPair(),
    other = newKeyPair();
  const text = feed([{ version: '5.6.0', files: [file('5.6.0')] }]);
  const signature = crypto.sign(null, Buffer.from(text), crypto.createPrivateKey(keys.privatePem)).toString('base64');
  assert.equal(verifyFeed(text, signature, keys.publicBase64), true);
  assert.equal(verifyFeed(text + ' ', signature, keys.publicBase64), false, 'changed text');
  assert.equal(verifyFeed(text, signature, other.publicBase64), false, 'other key');
  assert.equal(verifyFeed(text, 'kaputt', keys.publicBase64), false, 'no signature');
  assert.equal(verifyFeed(text, signature, 'kein Schlüssel'), false, 'no key');
});

test('GitHub unreachable: the fallback server answers with a signed list; downloads then come from there', async () => {
  const keys = newKeyPair();
  const serverText = feed([
    { version: '5.6.0', files: [file('5.6.0', { url: 'https://laptop.example.net/v5.6.0/setup.exe' })] },
  ]);
  const signature = crypto
    .sign(null, Buffer.from(serverText), crypto.createPrivateKey(keys.privatePem))
    .toString('base64');
  const { updates, calls } = withFallback({ serverText, signature, key: keys.publicBase64, github: false });
  await updates.init();
  assert.equal(updates.status().fallbackConfigured, true);
  await assert.rejects(updates.check(), /GitHub ist nicht erreichbar \(ENOTFOUND\)/);
  const r = await updates.check({ source: 'fallback' });
  assert.equal(r.source, 'fallback');
  assert.equal(r.latest.version, '5.6.0');
  assert.equal(r.offer.version, '5.6.0');
  assert.ok(calls.includes('https://laptop.example.net/server.json.sig'), 'signature fetched');
  // Later checks without a source (after a download) keep to the fallback server.
  calls.length = 0;
  await updates.check();
  assert.deepEqual(calls.slice(0, 1), ['https://laptop.example.net/server.json']);
});

// 23.11.2026: the start-up check and "Jetzt nach Updates suchen" ask GitHub first and the fallback server only when
// GitHub cannot be reached (GitHub had answered 404 since 20.11., so installed copies never heard of 5.6.4–5.6.6).
test('start-up check: GitHub first; the signed fallback list only when GitHub fails', async () => {
  const keys = newKeyPair();
  const sign = text =>
    crypto.sign(null, Buffer.from(text), crypto.createPrivateKey(keys.privatePem)).toString('base64');
  const serverText = feed([{ version: '5.6.0', files: [file('5.6.0')] }]);
  const githubText = feed([{ version: '5.5.1', files: [file('5.5.1')] }]);
  // GitHub answers: only GitHub is asked.
  const up = withFallback({ serverText, signature: sign(serverText), key: keys.publicBase64, githubText });
  const fine = await up.updates.check({ startup: true });
  assert.equal(fine.source, 'primary');
  assert.equal(fine.offer.version, '5.5.1');
  assert.equal(fine.primaryFailed, undefined);
  assert.deepEqual(up.calls, ['https://example.org/feed.json']);
  // GitHub unreachable: GitHub first, then the fallback server, which answers.
  const down = withFallback({ serverText, signature: sign(serverText), key: keys.publicBase64, github: false });
  const r = await down.updates.check({ startup: true });
  assert.equal(r.source, 'fallback');
  assert.equal(r.offer.version, '5.6.0');
  assert.match(r.primaryFailed, /GitHub ist nicht erreichbar/);
  assert.deepEqual(down.calls.slice(0, 2), ['https://example.org/feed.json', 'https://laptop.example.net/server.json']);
  // "Jetzt nach Updates suchen" (source primary, orFallback) does the same.
  const manual = withFallback({ serverText, signature: sign(serverText), key: keys.publicBase64, github: false });
  assert.equal((await manual.updates.check({ source: 'primary', orFallback: true })).source, 'fallback');
  // A plain GitHub check still reports GitHub's failure.
  await assert.rejects(manual.updates.check({ source: 'primary' }), /GitHub/);
  // GitHub down and a forged fallback list: GitHub's error, nothing from the forged list.
  const other = newKeyPair();
  const forged = crypto
    .sign(null, Buffer.from(serverText), crypto.createPrivateKey(other.privatePem))
    .toString('base64');
  const bad = withFallback({ serverText, signature: forged, key: keys.publicBase64, github: false });
  await assert.rejects(bad.updates.check({ startup: true }), /GitHub ist nicht erreichbar/);
  assert.equal(bad.updates.cache, null);
});

test('fallback list with a wrong signature, or without a key, is refused', async () => {
  const keys = newKeyPair(),
    other = newKeyPair();
  const serverText = feed([{ version: '5.6.0', files: [file('5.6.0')] }]);
  const forged = crypto
    .sign(null, Buffer.from(serverText), crypto.createPrivateKey(other.privatePem))
    .toString('base64');
  const { updates } = withFallback({ serverText, signature: forged, key: keys.publicBase64, github: false });
  await assert.rejects(updates.check({ source: 'fallback' }), /nicht gültig signiert/);
  assert.equal(updates.status().source, 'primary', 'the refused source is not remembered');
  assert.equal(updates.cache, null, 'nothing from the refused list is kept');
  const { updates: keyless } = withFallback({ serverText, signature: forged, key: '', github: false });
  assert.equal(keyless.status().fallbackConfigured, false);
  await assert.rejects(keyless.check({ source: 'fallback' }), /kein Ersatzserver/);
});

test.after(() => fs.rmSync(scratch, { recursive: true, force: true }));
