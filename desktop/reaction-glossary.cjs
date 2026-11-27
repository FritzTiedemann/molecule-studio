'use strict';
const { tr } = require('./language.cjs');
const crypto = require('node:crypto');
const url = 'https://raw.githubusercontent.com/rsc-ontology/rxno/78ce7b8bc20bbe6adadf3e008836d856b447d190/rxno.obo',
  bytes = 613947;
const normal = s =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
function parse(data) {
  if (
    data.length !== bytes ||
    crypto.createHash('sha256').update(data).digest('hex') !==
      '5cfe1d499f87b2c9f5c8805f965e22b3e5783cdfeb9c23af70a7cafe5bc45e69'
  )
    throw Error(tr('Die Prüfsumme des RXNO-Pakets stimmt nicht.', 'The checksum of the RXNO package does not match.'));
  const rows = [];
  for (const block of data.toString('utf8').split(/\r?\n\[Term\]\r?\n/)) {
    const id = block.match(/^id: (RXNO:\d+)/m)?.[1],
      name = block.match(/^name: (.+)/m)?.[1],
      def = block.match(/^def: "([^"\r\n]+)"/m)?.[1];
    if (!id || !name || !def || /^is_obsolete: true/m.test(block)) continue;
    const aliases = [name, ...Array.from(block.matchAll(/^synonym: "([^"]+)" EXACT/gm), m => m[1])]
      .map(normal)
      .map(s =>
        s
          .replace(
            /\b(reaction|rearrangement|cyclization|synthesis|coupling|cycloaddition|oxidation|reduction)\b/g,
            ' ',
          )
          .trim(),
      )
      .filter(s => s.length >= 4);
    rows.push({ id, name, def, aliases });
  }
  return rows;
}
function match(rows, text) {
  const q = ' ' + normal(text) + ' ';
  return rows
    .map(r => ({ r, n: Math.max(0, ...r.aliases.filter(a => q.includes(' ' + a + ' ')).map(a => a.length)) }))
    .filter(x => x.n)
    .sort((a, b) => b.n - a.n)
    .slice(0, 3)
    .map(({ r }) => ({ id: r.id, name: r.name, definition: r.def.slice(0, 650) }));
}
async function download(fetcher) {
  const response = await fetcher(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(45000) });
  if (!response.ok)
    throw Error(
      tr('RXNO konnte nicht geladen werden (HTTP ', 'RXNO could not be loaded (HTTP ') + response.status + ').',
    );
  const chunks = [];
  let n = 0;
  for await (const chunk of response.body) {
    n += chunk.length;
    if (n > bytes) throw Error(tr('Unerwartete Paketgröße.', 'Unexpected package size.'));
    chunks.push(Buffer.from(chunk));
  }
  const data = Buffer.concat(chunks);
  return { data, rows: parse(data) };
}
module.exports = { parse, match, download, url };
