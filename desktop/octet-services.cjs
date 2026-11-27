'use strict';
// The drawing editor's online services (Octet 1.1.2, ported from octet/src-tauri/src/search.rs and pubchem.rs): the
// searches of a drawn structure on Reaxys, PubChem, SciFinder, Google Scholar and Google Patents (they open in the
// browser), a PubChem compound page, and three PubChem look-ups: a name or CAS number to a structure, a structure's CAS
// number and its GHS hazards (by its standard InChIKey). The editor calls them only when Online search is on
// (Settings → Import und Export) and only when the user asks (a search, Find hazards, a typed name).
// Nothing else is sent: the request carries the structure or name the user chose and a user agent with the version.

const REAXYS = 'https://www.reaxys.com/reaxys/secured/hopinto.do';
const PUBCHEM = 'https://pubchem.ncbi.nlm.nih.gov/';
const SCIFINDER = 'https://scifinder-n.cas.org/';
const SCHOLAR = 'https://scholar.google.com/scholar';
const PATENTS = 'https://patents.google.com/';
const BY_NAME = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/property/SMILES/TXT';
const BY_KEY = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/inchikey/';
const BY_CID = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug_view/data/compound/';
const LIMIT = 2000; // longest address a search opens
const MAX_INPUT = 20000; // longest SMILES, molfile or text a search takes
const MOST_TEXT = 300; // longest name sent to PubChem
const MOST_ANSWER = 64 * 1024;
const MOST_HAZARDS = 1024 * 1024;
const MOST_SMILES = 4000;
const OPTIONS = 'isotopes,stereo_absolute,salts,charges,radicals,mixtures';
const ROLES = ['starting_material', 'product', 'all_reactions'];

/** Every byte but letters and digits as %XX, as Octet sends it (Reaxys reads nothing else). */
const encode = text =>
  [...Buffer.from(String(text), 'utf8')]
    .map(b =>
      (b >= 48 && b <= 57) || (b >= 65 && b <= 90) || (b >= 97 && b <= 122)
        ? String.fromCharCode(b)
        : '%' + b.toString(16).toUpperCase().padStart(2, '0'),
    )
    .join('');

class ServiceError extends Error {}
const tooLong = () => new ServiceError('TOO_LONG');
const none = () => new ServiceError('NO_STRUCTURE');

function reaxys(smiles, molfile, exact, role, version) {
  let query;
  if (molfile) query = `MOLFILE='${String(molfile).replace(/\r/g, '').replace(/\n/g, '\\n')}'`;
  else if (smiles) query = `SMILES='${smiles}'`;
  else throw none();
  if (role !== undefined && role !== null && !ROLES.includes(role)) throw new ServiceError('NO_SUCH_SEARCH');
  const context = role ? 'R' : 'S',
    kind = exact ? 'exact' : 'substructure';
  const options = role ? `${role},${kind},${OPTIONS}` : `${kind},${OPTIONS}`;
  const url = `${REAXYS}?context=${context}&query=${encode(query)}&options=${options}&origin=MoleculeStudio${encode(version)}&ln=`;
  if (url.length > LIMIT) throw tooLong();
  return url;
}

/** The address of a search on one of the sites, and no other. */
function searchUrl({ site, smiles, molfile, exact, role, text }, version = '') {
  for (const s of [smiles, molfile, text])
    if (s !== undefined && s !== null && String(s).length > MAX_INPUT) throw tooLong();
  const check = url => {
    if (url.length > LIMIT) throw tooLong();
    return url;
  };
  if (site === 'reaxys') return reaxys(smiles, molfile, exact, role, version);
  if (['pubchem', 'scifinder', 'scholar', 'patents'].includes(site) && molfile)
    throw new ServiceError('GENERIC_REAXYS_ONLY');
  if (site === 'pubchem') {
    if (!smiles) throw none();
    return check(`${PUBCHEM}#query=${encode(smiles)}&input_type=smiles${exact ? '' : '&tab=substructure'}`);
  }
  // SciFinder has no public address that carries a structure: it opens at its start page (the editor puts the
  // SMILES on the clipboard).
  if (site === 'scifinder') {
    if (!smiles) throw none();
    return SCIFINDER;
  }
  if (site === 'scholar' || site === 'patents') {
    if (!text) throw none();
    return check(`${site === 'scholar' ? SCHOLAR : PATENTS}?q=${encode(text)}`);
  }
  throw new ServiceError('NO_SUCH_SEARCH');
}

/** A PubChem compound page by its CID (digits only). */
function pubchemPage(cid) {
  const c = String(cid ?? '').trim();
  if (!/^\d{1,12}$/.test(c)) throw new ServiceError('NO_SUCH_LINK');
  return `${PUBCHEM}compound/${c}`;
}

const isInchiKey = s => typeof s === 'string' && /^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(s);

/** The one SMILES PubChem gives (lines of SMILES); several different ones: the name is ambiguous. */
function structureOf(answer) {
  let found;
  for (const line of answer
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)) {
    if (line.length > MOST_SMILES || !/^[A-Za-z0-9@+\-[\]()=#$:/\\.%*]+$/.test(line))
      throw new ServiceError('UNREACHED');
    if (found !== undefined && found !== line) throw new ServiceError('SEVERAL');
    found = line;
  }
  return found ?? null;
}

/** The first valid CAS number among PubChem's synonyms (its check digit right). */
function casIn(synonyms) {
  for (const raw of synonyms.split(/\r?\n/)) {
    const line = raw.trim(),
      parts = line.split('-');
    if (
      parts.length !== 3 ||
      parts[0].length < 2 ||
      parts[0].length > 7 ||
      parts[1].length !== 2 ||
      parts[2].length !== 1
    )
      continue;
    if (!/^\d+-\d+-\d$/.test(line)) continue;
    const digits = line.replace(/-/g, '').split('').map(Number),
      check = digits.pop();
    const sum = digits.reverse().reduce((s, d, i) => s + d * (i + 1), 0);
    if (sum % 10 === check) return line;
  }
  return null;
}

const cidOf = answer => {
  const first = answer.split(/\r?\n/)[0]?.trim() ?? '';
  return /^\d{1,12}$/.test(first) ? first : null;
};

class OctetServices {
  /** fetch: Electron's net.fetch; open: opens an address in the browser; version: the program's. */
  constructor({ fetch, open, version = '' }) {
    this.fetch = fetch;
    this.open = open;
    this.version = version;
  }

  /** A body of at most `most` bytes, null for 404; anything else unexpected is UNREACHED. */
  async answer(url, init, most) {
    let response;
    try {
      response = await this.fetch(url, {
        ...init,
        signal: AbortSignal.timeout(10000),
        headers: { ...(init?.headers ?? {}), 'User-Agent': `Molecule Studio ${this.version}` },
      });
    } catch {
      throw new ServiceError('UNREACHED');
    }
    if (response.status === 404) return null;
    if (!response.ok) throw new ServiceError('UNREACHED');
    const body = Buffer.from(await response.arrayBuffer());
    if (body.length > most) throw new ServiceError('UNREACHED');
    return body.toString('utf8');
  }

  async search(args) {
    await this.open(searchUrl(args ?? {}, this.version));
  }

  async openPubChem(cid) {
    await this.open(pubchemPage(cid));
  }

  /** A name, a CAS number or an InChIKey to a SMILES (null: PubChem has none). */
  async structure(text) {
    const t = String(text ?? '').trim();
    if (!t || t.length > MOST_TEXT || /[\u0000-\u001f]/.test(t)) return null;
    const answer = isInchiKey(t)
      ? await this.answer(`${BY_KEY}${t}/property/SMILES/TXT`, {}, MOST_ANSWER)
      : await this.answer(
          BY_NAME,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'name=' + encode(t),
          },
          MOST_ANSWER,
        );
    return answer === null ? null : structureOf(answer);
  }

  async cas(key) {
    if (!isInchiKey(key)) return null;
    const answer = await this.answer(`${BY_KEY}${key}/synonyms/TXT`, {}, MOST_ANSWER);
    return answer === null ? null : casIn(answer);
  }

  /** PubChem's GHS classification (JSON text) for a structure's standard InChIKey. */
  async hazards(key) {
    if (!isInchiKey(key)) return null;
    const cids = await this.answer(`${BY_KEY}${key}/cids/TXT`, {}, MOST_ANSWER);
    if (cids === null) return null;
    const cid = cidOf(cids);
    if (!cid) throw new ServiceError('UNREACHED');
    return this.answer(`${BY_CID}${cid}/JSON?heading=GHS+Classification`, {}, MOST_HAZARDS);
  }
}

/** A zip file of parts ([name, bytes]), each deflated, with its CRC-32 and sizes, then the central directory. */
function zip(parts) {
  const zlib = require('node:zlib');
  const local = [],
    central = [];
  let offset = 0;
  for (const [name, data] of parts) {
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8'),
      packed = zlib.deflateRawSync(bytes, { level: 6 }),
      file = Buffer.from(name, 'utf8'),
      crc = zlib.crc32(bytes);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(8, 8); // deflate
    head.writeUInt32LE(0x00210000, 10); // 1 January 1980
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(bytes.length, 22);
    head.writeUInt16LE(file.length, 26);
    local.push(head, file, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(0x00210000, 12);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(bytes.length, 24);
    entry.writeUInt16LE(file.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, file);
    offset += head.length + file.length + packed.length;
  }
  const dir = Buffer.concat(central),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, dir, end]);
}

/** A 3MF file (3D Manufacturing Format) of a model the editor made (octet/src/model3mf.ts), as Octet packs it. */
function make3mf(model) {
  if (typeof model !== 'string' || model.length > 40 * 1024 * 1024) throw new ServiceError('TOO_LARGE');
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const types =
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n';
  const rels =
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Target="/3D/3dmodel.model" Id="rel0" ' +
    'Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n';
  return zip([
    ['[Content_Types].xml', xml + types],
    ['_rels/.rels', xml + rels],
    ['3D/3dmodel.model', model],
  ]);
}

/** The message for a service error, in the program's language (tr: desktop/language.cjs). */
function serviceMessage(error, tr) {
  const code = error instanceof ServiceError ? error.message : 'UNREACHED';
  const text = {
    TOO_LONG: [
      'Diese Struktur ist zu groß für einen Suchlink. Wähle einen kleineren Teil.',
      'This structure is too large for a search link. Select a smaller part.',
    ],
    NO_STRUCTURE: ['Wähle eine Struktur für die Suche.', 'Select a structure to search.'],
    GENERIC_REAXYS_ONLY: [
      'Nur die Reaxys-Suche nimmt allgemeine Atome wie X oder Q.',
      'Only Search Reaxys takes generic labels such as X or Q.',
    ],
    NO_SUCH_SEARCH: ['Diese Suche gibt es nicht.', 'There is no such search.'],
    NO_SUCH_LINK: ['Diesen Link gibt es nicht.', 'There is no such link.'],
    SEVERAL: [
      'PubChem kennt mehrere Strukturen zu diesem Namen. Gib einen genaueren Namen ein.',
      'PubChem has more than one structure for this name. Type a more exact name.',
    ],
    UNREACHED: ['PubChem ist nicht erreichbar.', 'PubChem cannot be reached.'],
  }[code] ?? ['PubChem ist nicht erreichbar.', 'PubChem cannot be reached.'];
  return tr(text[0], text[1]);
}

module.exports = {
  OctetServices,
  ServiceError,
  serviceMessage,
  searchUrl,
  pubchemPage,
  casIn,
  structureOf,
  encode,
  isInchiKey,
  zip,
  make3mf,
};
