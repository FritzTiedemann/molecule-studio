'use strict';
// Public data for the polymer editor (since 5.8.0), fetched only when the user searches or picks an entry:
// - RCSB PDB: search by text (search.rcsb.org), entry facts (data.rcsb.org), coordinates as mmCIF (files.rcsb.org);
// - UniProt: search by text and a protein's sequence with its features (rest.uniprot.org);
// - AlphaFold DB: the predicted model of a UniProt protein, with its confidence (alphafold.ebi.ac.uk);
// - ENA: a nucleotide sequence by accession (www.ebi.ac.uk); RNAcentral: an RNA by its URS id (rnacentral.org);
// - a structure for a sequence the user typed: the RCSB sequence search (MMseqs2) over measured PDB entries and the
//   AlphaFold DB models (search.rcsb.org), and a prediction by ESMFold at the ESM Atlas (api.esmatlas.com, at most
//   400 amino acids). Both send the sequence – the editor says so before.
// Fixed HTTPS addresses only, built here from a checked id or the search text; redirects must stay on the expected
// hosts; answers are size-limited, must have the expected content type and are checked before use. What is sent is
// the search text or the id the user chose – no project data. One retry when a service asks to slow down (429).
// Answers are kept for the session under their address.

const HOSTS = new Set([
  'search.rcsb.org',
  'data.rcsb.org',
  'files.rcsb.org',
  'rest.uniprot.org',
  'alphafold.ebi.ac.uk',
  'www.ebi.ac.uk',
  'rnacentral.org',
  'api.esmatlas.com',
  'user-upload.rcsb.org',
]);
const MB = 1024 * 1024;
const TIMEOUT = 25000;

const PATTERNS = {
  pdb: /^(?:[0-9][A-Za-z0-9]{3}|pdb_[0-9]{4}[0-9a-z]{4})$/i,
  uniprot: /^(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})(?:-\d{1,3})?$/,
  alphafold: /^AF-([A-Z0-9]{6,10})-F\d+$/,
  rnacentral: /^URS[0-9A-F]{10}(?:_\d{1,7})?$/i,
  ena: /^[A-Z]{1,2}[0-9]{5,8}(?:\.[0-9]{1,3})?$/,
};

class OnlineError extends Error {
  constructor(code, detail = '') {
    super(code + (detail ? ': ' + detail : ''));
    this.code = code;
  }
}

/** What a typed text is: an id of one of the sources, or free text for a search. */
function classify(text) {
  const t = String(text || '').trim();
  if (!t) throw new OnlineError('EMPTY');
  if (t.length > 200) throw new OnlineError('TOO_LONG');
  if (PATTERNS.alphafold.test(t.toUpperCase()))
    return { kind: 'alphafold', id: PATTERNS.alphafold.exec(t.toUpperCase())[1] };
  if (PATTERNS.rnacentral.test(t)) return { kind: 'rnacentral', id: t.toUpperCase() };
  if (PATTERNS.pdb.test(t) && /\d/.test(t[0])) return { kind: 'pdb', id: t.toUpperCase() };
  if (PATTERNS.uniprot.test(t.toUpperCase())) return { kind: 'uniprot', id: t.toUpperCase() };
  if (PATTERNS.ena.test(t.toUpperCase())) return { kind: 'ena', id: t.toUpperCase() };
  return { kind: 'text', text: t };
}

class OnlineData {
  /** fetch: Electron's net.fetch (or a stand-in in tests); version: for the user agent. */
  constructor({ fetch, version = '' }) {
    this.fetch = fetch;
    this.version = version;
    this.cache = new Map();
  }

  async request(
    url,
    { json = true, limit = 2 * MB, method = 'GET', body, sendType = 'application/json', timeout = TIMEOUT } = {},
  ) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) throw new OnlineError('HOST', u.hostname);
    const key = method + ' ' + url + (body ? ' ' + body : '');
    if (this.cache.has(key)) return this.cache.get(key);
    let response;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await this.fetch(url, {
          method,
          body,
          headers: {
            Accept: json ? 'application/json' : 'text/plain, chemical/x-mmcif, */*',
            'User-Agent': 'MoleculeStudio/' + this.version,
            ...(body ? { 'Content-Type': sendType } : {}),
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(timeout),
        });
      } catch (e) {
        throw new OnlineError(e?.name === 'TimeoutError' ? 'TIMEOUT' : 'OFFLINE', u.hostname);
      }
      if (response.status !== 429 || attempt) break;
      const wait = Math.min(5, Number(response.headers.get('retry-after')) || 2);
      await new Promise(r => setTimeout(r, wait * 1000));
    }
    // A redirect must end on one of the expected hosts.
    const final = new URL(response.url || url);
    if (final.protocol !== 'https:' || !HOSTS.has(final.hostname)) throw new OnlineError('REDIRECT', final.hostname);
    if (response.status === 404 || response.status === 400) throw new OnlineError('NOT_FOUND');
    if (response.status === 429) throw new OnlineError('BUSY', u.hostname);
    if (!response.ok) throw new OnlineError('HTTP', String(response.status));
    const type = (response.headers.get('content-type') || '').toLowerCase();
    if (type.includes('text/html')) throw new OnlineError('HTML');
    const declared = Number(response.headers.get('content-length'));
    if (declared > limit) throw new OnlineError('TOO_BIG', String(declared));
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > limit) throw new OnlineError('TOO_BIG', String(bytes.length));
    const text = bytes.toString('utf8');
    let value = text;
    if (json) {
      if (!/json/.test(type) && !/^\s*[[{]/.test(text)) throw new OnlineError('FORMAT');
      try {
        value = JSON.parse(text);
      } catch {
        throw new OnlineError('FORMAT');
      }
    }
    this.cache.set(key, value);
    return value;
  }

  // ——— Searches ———
  /** A typed text: an id is looked up directly; free text searches UniProt (proteins) and the PDB (structures). */
  async search(text) {
    const what = classify(text);
    if (what.kind === 'pdb') return [await this.pdbEntry(what.id)];
    if (what.kind === 'uniprot') return [await this.uniprotSummary(what.id)];
    if (what.kind === 'alphafold') return [{ ...(await this.uniprotSummary(what.id)), source: 'alphafold' }];
    if (what.kind === 'rnacentral') return [await this.rnacentralSummary(what.id)];
    if (what.kind === 'ena') return [await this.enaSummary(what.id)];
    const [proteins, structures] = await Promise.allSettled([this.uniprotSearch(what.text), this.pdbSearch(what.text)]);
    const rows = [
      ...(proteins.status === 'fulfilled' ? proteins.value : []),
      ...(structures.status === 'fulfilled' ? structures.value : []),
    ];
    if (!rows.length && proteins.status === 'rejected' && structures.status === 'rejected') throw proteins.reason;
    return rows;
  }

  async uniprotSearch(text) {
    const fields = 'accession,protein_name,organism_name,length,reviewed';
    const q = (query, size) =>
      `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(query)}&fields=${fields}&format=json&size=${size}`;
    // Reviewed (Swiss-Prot) entries first: for “haemoglobin” these are the curated proteins a student means.
    const reviewed = await this.request(q(`(${text}) AND (reviewed:true)`, 8));
    const rows = Array.isArray(reviewed?.results) ? reviewed.results : [];
    return rows.slice(0, 8).map(r => this.uniprotRow(r));
  }

  uniprotRow(r) {
    const name =
      r?.proteinDescription?.recommendedName?.fullName?.value ||
      r?.proteinDescription?.submissionNames?.[0]?.fullName?.value ||
      '';
    return {
      source: 'uniprot',
      id: String(r.primaryAccession || ''),
      title: name,
      organism: r?.organism?.scientificName || '',
      length: Number(r?.sequence?.length) || undefined,
      reviewed: /reviewed/i.test(String(r.entryType || '')) && !/unreviewed/i.test(String(r.entryType || '')),
      kind: 'peptide',
    };
  }

  async uniprotSummary(id) {
    const r = await this.request(`https://rest.uniprot.org/uniprotkb/${encodeURIComponent(id)}.json`);
    if (!r?.primaryAccession) throw new OnlineError('FORMAT');
    return this.uniprotRow(r);
  }

  async pdbSearch(text) {
    const body = JSON.stringify({
      query: { type: 'terminal', service: 'full_text', parameters: { value: text } },
      return_type: 'entry',
      request_options: { paginate: { start: 0, rows: 8 } },
    });
    const r = await this.request('https://search.rcsb.org/rcsbsearch/v2/query', { method: 'POST', body });
    const ids = (Array.isArray(r?.result_set) ? r.result_set : [])
      .map(x => String(x.identifier || ''))
      .filter(id => PATTERNS.pdb.test(id))
      .slice(0, 8);
    const rows = await Promise.allSettled(ids.map(id => this.pdbEntry(id)));
    return rows.filter(x => x.status === 'fulfilled').map(x => x.value);
  }

  async pdbEntry(id) {
    const r = await this.request(`https://data.rcsb.org/rest/v1/core/entry/${encodeURIComponent(id)}`);
    if (!r?.rcsb_id) throw new OnlineError('FORMAT');
    return {
      source: 'pdb',
      id: String(r.rcsb_id),
      title: String(r?.struct?.title || ''),
      method: String(r?.exptl?.[0]?.method || ''),
      resolution: Number(r?.rcsb_entry_info?.resolution_combined?.[0]) || undefined,
      // NMR entries hold several models (an ensemble).
      models: Math.max(1, Math.min(500, Number(r?.rcsb_entry_info?.deposited_model_count) || 1)),
      released: String(r?.rcsb_accession_info?.initial_release_date || '').slice(0, 10),
      kind: 'structure',
    };
  }

  async rnacentralSummary(id) {
    const r = await this.request(
      `https://rnacentral.org/api/v1/rna/${encodeURIComponent(id.replace(/_\d+$/, ''))}/?format=json`,
    );
    if (!r?.sequence) throw new OnlineError('FORMAT');
    return {
      source: 'rnacentral',
      id,
      title: String(r.description || r.short_description || ''),
      length: String(r.sequence).length,
      kind: 'rna',
      rnaType: String(r.rna_type || ''),
    };
  }

  async enaSummary(id) {
    const fasta = await this.request(`https://www.ebi.ac.uk/ena/browser/api/fasta/${encodeURIComponent(id)}`, {
      json: false,
      limit: 12 * MB,
    });
    const m = /^>(.*)\n([\s\S]*)$/.exec(String(fasta).replace(/\r/g, ''));
    if (!m) throw new OnlineError('FORMAT');
    return {
      source: 'ena',
      id,
      title: m[1].replace(/^\S+\s*/, ''),
      length: m[2].replace(/\s/g, '').length,
      kind: 'dna',
    };
  }

  // ——— Getting one entry ———
  /** A UniProt protein: sequence, version, organism and the features the editor can show. */
  async uniprotEntry(id) {
    if (!PATTERNS.uniprot.test(id)) throw new OnlineError('BAD_ID');
    const r = await this.request(`https://rest.uniprot.org/uniprotkb/${encodeURIComponent(id)}.json`);
    const sequence = String(r?.sequence?.value || '');
    if (!/^[A-Z]+$/.test(sequence)) throw new OnlineError('FORMAT');
    const features = (Array.isArray(r.features) ? r.features : [])
      .map(f => ({
        type: String(f.type || ''),
        start: Number(f?.location?.start?.value),
        end: Number(f?.location?.end?.value),
        description: String(f.description || ''),
      }))
      .filter(f => Number.isInteger(f.start) && Number.isInteger(f.end) && f.start >= 1 && f.end <= sequence.length);
    return {
      ...this.uniprotRow(r),
      sequence,
      version: Number(r?.entryAudit?.sequenceVersion) || undefined,
      features,
      url: `https://www.uniprot.org/uniprotkb/${r.primaryAccession}`,
      license: 'CC BY 4.0 (UniProt)',
    };
  }

  /** A PDB entry's coordinates (mmCIF) with its facts. */
  async pdbStructure(id) {
    if (!PATTERNS.pdb.test(id)) throw new OnlineError('BAD_ID');
    const entry = await this.pdbEntry(id);
    const text = await this.request(`https://files.rcsb.org/download/${encodeURIComponent(entry.id)}.cif`, {
      json: false,
      limit: 20 * MB,
    });
    if (!/^data_/m.test(String(text).slice(0, 200))) throw new OnlineError('FORMAT');
    return { ...entry, text, url: `https://www.rcsb.org/structure/${entry.id}`, license: 'CC0 1.0 (wwPDB)' };
  }

  /** The AlphaFold DB model of a UniProt protein: coordinates (mmCIF, pLDDT in B-factor) and its version. */
  async alphafoldModel(id) {
    if (!PATTERNS.uniprot.test(id)) throw new OnlineError('BAD_ID');
    const list = await this.request(`https://alphafold.ebi.ac.uk/api/prediction/${encodeURIComponent(id)}`);
    const m = Array.isArray(list) ? list[0] : null;
    if (!m?.cifUrl) throw new OnlineError('NOT_FOUND');
    const cif = new URL(m.cifUrl);
    if (cif.protocol !== 'https:' || cif.hostname !== 'alphafold.ebi.ac.uk')
      throw new OnlineError('HOST', cif.hostname);
    const text = await this.request(cif.href, { json: false, limit: 20 * MB });
    if (!/^data_/m.test(String(text).slice(0, 200))) throw new OnlineError('FORMAT');
    return {
      source: 'alphafold',
      id: String(m.entryId || 'AF-' + id),
      accession: id,
      title: String(m.uniprotDescription || ''),
      organism: String(m.organismScientificName || ''),
      sequence: String(m.uniprotSequence || ''),
      version: Number(m.latestVersion) || undefined,
      created: String(m.modelCreatedDate || '').slice(0, 10),
      text,
      url: `https://alphafold.ebi.ac.uk/entry/${id}`,
      license: 'CC BY 4.0 (AlphaFold DB, Google DeepMind und EMBL-EBI)',
    };
  }

  async enaEntry(id) {
    if (!PATTERNS.ena.test(id)) throw new OnlineError('BAD_ID');
    const fasta = String(
      await this.request(`https://www.ebi.ac.uk/ena/browser/api/fasta/${encodeURIComponent(id)}`, {
        json: false,
        limit: 12 * MB,
      }),
    ).replace(/\r/g, '');
    const m = /^>(.*)\n([\s\S]*)$/.exec(fasta);
    const sequence = m ? m[2].replace(/\s/g, '').toUpperCase() : '';
    if (!sequence || !/^[ACGTUNRYSWKMBDHV]+$/.test(sequence)) throw new OnlineError('FORMAT');
    return {
      source: 'ena',
      id,
      title: m[1].replace(/^\S+\s*/, ''),
      sequence,
      url: `https://www.ebi.ac.uk/ena/browser/view/${id}`,
      license: 'INSDC (frei nutzbar, Quelle angeben)',
    };
  }

  async rnacentralEntry(id) {
    if (!PATTERNS.rnacentral.test(id)) throw new OnlineError('BAD_ID');
    const r = await this.request(
      `https://rnacentral.org/api/v1/rna/${encodeURIComponent(id.replace(/_\d+$/, ''))}/?format=json`,
    );
    const sequence = String(r?.sequence || '').toUpperCase();
    if (!/^[ACGTUNRYSWKMBDHV]+$/.test(sequence)) throw new OnlineError('FORMAT');
    return {
      source: 'rnacentral',
      id,
      title: String(r.description || ''),
      sequence,
      rnaType: String(r.rna_type || ''),
      url: `https://rnacentral.org/rna/${id}`,
      license: 'CC0 (RNAcentral)',
    };
  }

  // ——— A structure for a sequence ———
  /** Measured PDB entries and AlphaFold DB models whose sequence matches (identity at least 50 %), each with its
   * identity and how much of the query it covers; measured ones first. */
  async sequenceSearch(sequence) {
    const seq = String(sequence || '').toUpperCase();
    if (!/^[A-Z]+$/.test(seq)) throw new OnlineError('BAD_SEQUENCE');
    if (seq.length < 20) throw new OnlineError('SHORT_SEQUENCE');
    if (seq.length > 5000) throw new OnlineError('LONG_SEQUENCE');
    const query = (content, rows) =>
      JSON.stringify({
        query: {
          type: 'terminal',
          service: 'sequence',
          parameters: { evalue_cutoff: 0.1, identity_cutoff: 0.5, sequence_type: 'protein', value: seq },
        },
        request_options: {
          results_content_type: [content],
          paginate: { start: 0, rows },
          scoring_strategy: 'sequence',
          results_verbosity: 'verbose',
        },
        return_type: 'polymer_entity',
      });
    const ask = async (content, rows) => {
      const r = await this.request('https://search.rcsb.org/rcsbsearch/v2/query', {
        method: 'POST',
        body: query(content, rows),
        timeout: 40000,
      }).catch(e => {
        // No hit at all comes back as an empty answer (HTTP 204), which reads as a format problem.
        if (e.code === 'FORMAT') return { result_set: [] };
        throw e;
      });
      return (Array.isArray(r?.result_set) ? r.result_set : []).map(x => {
        const m = x?.services?.[0]?.nodes?.[0]?.match_context?.[0] || {};
        return {
          identifier: String(x.identifier || ''),
          identity: Number(m.sequence_identity) || 0,
          coverage: m.query_length ? (Number(m.query_end) - Number(m.query_beg) + 1) / Number(m.query_length) : 0,
        };
      });
    };
    const [measured, predicted] = await Promise.allSettled([ask('experimental', 12), ask('computational', 3)]);
    if (measured.status === 'rejected' && predicted.status === 'rejected') throw measured.reason;
    const seen = new Set(),
      pdbRows = [];
    for (const hit of measured.status === 'fulfilled' ? measured.value : []) {
      const [id, entity] = hit.identifier.split('_');
      if (!PATTERNS.pdb.test(id) || !/^\d+$/.test(entity || '') || seen.has(id)) continue;
      seen.add(id);
      pdbRows.push({ id, entity, identity: hit.identity, coverage: hit.coverage });
    }
    const first = pdbRows.slice(0, 12);
    const entries = await Promise.allSettled(first.map(r => this.pdbEntry(r.id)));
    const rows = first.flatMap((r, i) =>
      entries[i].status === 'fulfilled' ? [{ ...entries[i].value, ...r, measured: true }] : [],
    );
    // The best measured structure first: identity, then coverage, then resolution.
    rows.sort(
      (a, b) => b.identity - a.identity || b.coverage - a.coverage || (a.resolution || 99) - (b.resolution || 99),
    );
    for (const hit of predicted.status === 'fulfilled' ? predicted.value : []) {
      const m = /^AF_AF([A-Z0-9]{6,10})F\d+_\d+$/.exec(hit.identifier);
      if (!m || !PATTERNS.uniprot.test(m[1])) continue;
      const about = await this.uniprotSummary(m[1]).catch(() => ({ title: '', organism: '' }));
      rows.push({
        source: 'alphafold',
        id: m[1],
        title: about.title,
        organism: about.organism,
        identity: hit.identity,
        coverage: hit.coverage,
        measured: false,
        kind: 'structure',
      });
    }
    return rows;
  }

  /** A PDB entry's coordinates and the chains of one of its entities (the molecule the sequence search found). */
  async pdbEntity(id, entity) {
    if (!PATTERNS.pdb.test(id) || !/^\d{1,4}$/.test(String(entity))) throw new OnlineError('BAD_ID');
    const e = await this.request(
      `https://data.rcsb.org/rest/v1/core/polymer_entity/${encodeURIComponent(id)}/${encodeURIComponent(entity)}`,
    );
    const ids = e?.rcsb_polymer_entity_container_identifiers;
    const chains = (Array.isArray(ids?.auth_asym_ids) ? ids.auth_asym_ids : []).map(String).slice(0, 64);
    return { ...(await this.pdbStructure(id)), chains };
  }

  /** ESMFold at the ESM Atlas: a predicted structure (PDB text, pLDDT 0–1 in the B-factor column). */
  /** Structures of the same shape (RCSB structure search, TM-score): by a PDB entry's chain, or – for a file or a
   * prediction – by uploading that one chain as PDB text to RCSB's upload service first (the editor says so). */
  async structureSearch({ entry, chain, pdb }) {
    let value;
    if (entry && PATTERNS.pdb.test(entry) && /^[A-Za-z0-9]{1,4}$/.test(chain || ''))
      value = { entry_id: entry.toUpperCase(), asym_id: chain };
    else {
      const text = String(pdb || '');
      if (!/^(ATOM|HETATM) /m.test(text) || text.length > 8 * MB) throw new OnlineError('BAD_STRUCTURE');
      const form = new FormData();
      form.append('file', new Blob([text], { type: 'chemical/x-pdb' }), 'chain.pdb');
      form.append('format', 'pdb');
      const up = await this.upload('https://user-upload.rcsb.org/v1/putMultipart', form);
      if (!up?.key || !/^[\w-]+\/[\w.-]+$/.test(up.key)) throw new OnlineError('FORMAT');
      value = { url: 'https://user-upload.rcsb.org/v1/download/' + up.key, format: up.format || 'bcif' };
    }
    const body = JSON.stringify({
      query: { type: 'terminal', service: 'structure', parameters: { value, operator: 'strict_shape_match' } },
      return_type: 'polymer_instance',
      request_options: { paginate: { start: 0, rows: 16 }, results_verbosity: 'verbose' },
    });
    const r = await this.request('https://search.rcsb.org/rcsbsearch/v2/query', {
      method: 'POST',
      body,
      timeout: 90000,
    }).catch(e => {
      if (e.code === 'FORMAT') return { result_set: [] };
      throw e;
    });
    const hits = [];
    for (const x of Array.isArray(r?.result_set) ? r.result_set : []) {
      const [id, ch] = String(x.identifier || '').split('.');
      const tm = Number(x?.services?.[0]?.nodes?.[0]?.match_context?.[0]?.tmscore);
      if (!PATTERNS.pdb.test(id) || !ch || hits.some(h => h.id === id)) continue;
      hits.push({ id, chain: ch, tm: Number.isFinite(tm) ? tm : undefined });
    }
    // The searched entry itself is the first hit (an exact match, TM-score 1), marked as such: RCSB lists it anyway,
    // and it is the way to the other models of an NMR entry.
    if (value.entry_id) {
      const i = hits.findIndex(h => h.id === value.entry_id);
      const self = i >= 0 ? hits.splice(i, 1)[0] : { id: value.entry_id, chain: value.asym_id, tm: 1 };
      hits.unshift({ ...self, chain: value.asym_id, self: true });
    }
    const first = hits.slice(0, 10);
    const entries = await Promise.allSettled(first.map(h => this.pdbEntry(h.id)));
    return first.flatMap((h, i) => (entries[i].status === 'fulfilled' ? [{ ...entries[i].value, ...h }] : []));
  }

  /** A form upload (the structure search's upload service): JSON answer, size-limited, fixed host. */
  async upload(url, form) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !HOSTS.has(u.hostname)) throw new OnlineError('HOST', u.hostname);
    let response;
    try {
      response = await this.fetch(url, {
        method: 'POST',
        body: form,
        headers: { Accept: 'application/json', 'User-Agent': 'MoleculeStudio/' + this.version },
        signal: AbortSignal.timeout(60000),
      });
    } catch (e) {
      throw new OnlineError(e?.name === 'TimeoutError' ? 'TIMEOUT' : 'OFFLINE', u.hostname);
    }
    const final = new URL(response.url || url);
    if (final.protocol !== 'https:' || !HOSTS.has(final.hostname)) throw new OnlineError('REDIRECT', final.hostname);
    if (!response.ok) throw new OnlineError(response.status === 429 ? 'BUSY' : 'HTTP', String(response.status));
    const text = Buffer.from(await response.arrayBuffer()).toString('utf8');
    if (text.length > MB) throw new OnlineError('TOO_BIG');
    try {
      return JSON.parse(text);
    } catch {
      throw new OnlineError('FORMAT');
    }
  }

  /** A PDB entry's coordinates for one of its chains (a hit of the structure search). */
  async pdbChain(id, chain) {
    if (!PATTERNS.pdb.test(id) || !/^[A-Za-z0-9]{1,4}$/.test(String(chain))) throw new OnlineError('BAD_ID');
    return { ...(await this.pdbStructure(id)), chains: [String(chain)] };
  }

  async esmfold(sequence) {
    const seq = String(sequence || '').toUpperCase();
    if (!/^[ACDEFGHIKLMNPQRSTVWY]+$/.test(seq)) throw new OnlineError('BAD_SEQUENCE');
    if (seq.length > 400) throw new OnlineError('LONG_FOR_ESM');
    const text = String(
      await this.request('https://api.esmatlas.com/foldSequence/v1/pdb/', {
        method: 'POST',
        body: seq,
        sendType: 'text/plain',
        json: false,
        limit: 8 * MB,
        timeout: 120000,
      }),
    );
    if (!/^ATOM {2}/m.test(text)) throw new OnlineError('FORMAT');
    return {
      source: 'esmfold',
      text,
      url: 'https://esmatlas.com/about',
      license: 'ESMFold (Meta, MIT-Lizenz); Vorhersage über die ESM-Atlas-API',
    };
  }

  /** The one entry point from the window: action and its arguments, checked. */
  async run(action, args = {}) {
    if (action === 'search') return this.search(args.text);
    if (action === 'sequenceSearch') return this.sequenceSearch(args.sequence);
    if (action === 'esmfold') return this.esmfold(args.sequence);
    if (action === 'structureSearch') return this.structureSearch(args);
    if (action === 'pdbChain') return this.pdbChain(String(args.id || '').toUpperCase(), String(args.chain || ''));
    if (action === 'pdbEntity') return this.pdbEntity(String(args.id || '').toUpperCase(), String(args.entity || ''));
    const id = String(args.id || '')
      .trim()
      .toUpperCase();
    if (action === 'uniprot') return this.uniprotEntry(id);
    if (action === 'pdb') return this.pdbStructure(id);
    if (action === 'alphafold') return this.alphafoldModel(id);
    if (action === 'ena') return this.enaEntry(id);
    if (action === 'rnacentral') return this.rnacentralEntry(id);
    throw new OnlineError('NO_SUCH_ACTION');
  }
}

module.exports = { OnlineData, OnlineError, classify, HOSTS };
