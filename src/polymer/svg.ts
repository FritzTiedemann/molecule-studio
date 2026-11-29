// The polymer editor's pictures as SVG, the same on screen and in an export (so an exported figure is what the view
// shows): the sequence in blocks of ten, a topology picture (repeat units in brackets, or a chain of beads with its
// bridges), and DNA as an antiparallel ladder. Residues carry data-strand and data-index, so the editor finds what was
// clicked. Plain colours and system fonts: the file opens alike in Word, Inkscape or a browser.
import { complementCodes } from './chemistry';
import { formulaText, parseFormula } from './formula';
import { endById, indexOf, residueName, unitById, type Polymer, type Strand } from './model';
import { label } from '../app-language';
import { layoutStructure, summarize, summaryText } from './structure';

export type Selection = { strand: string; from: number; to: number } | null;
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const MONO = "Consolas, 'Courier New', monospace",
  SANS = "'Segoe UI', Arial, sans-serif";
const INK = '#1f2933',
  MUTED = '#66788a',
  LINE = '#9aa8b5',
  MARK = '#cfe3ff',
  BRIDGE = '#c2410c',
  FEATURE = '#2f855a';
const LETTER_INK: Record<string, string> = { A: '#2b8a3e', T: '#c92a2a', U: '#c92a2a', G: '#b35c00', C: '#1864ab' };
const inSel = (sel: Selection, strand: string, i: number) =>
  !!sel && sel.strand === strand && i >= Math.min(sel.from, sel.to) && i <= Math.max(sel.from, sel.to);
const svg = (w: number, h: number, body: string) => {
  const W = Math.ceil(w),
    H = Math.ceil(h);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>${body}</svg>`;
};

/** Ends as text: H- / Ac- … -OH / -NH2; 5′- / 5′-p … -3′ / p-3′. */
export function endTexts(s: Strand): [string, string] {
  if (s.circular) return ['cyclo-', ''];
  if (s.kind === 'peptide') return [s.start ? 'Ac–' : 'H–', s.end ? '–NH₂' : '–OH'];
  return [s.start ? '5′-p' : '5′-', s.end ? 'p-3′' : '-3′'];
}

// ——— Sequence ———
const PER_ROW = 50,
  CHAR = 9.6,
  ROW_H = 24;
export function sequenceSvg(p: Polymer, sel: Selection = null, maxResidues = 20000): string {
  let y = 28,
    body = '';
  const left = 64,
    width = left + PER_ROW * CHAR + Math.floor(PER_ROW / 10) * 8 + 70;
  body += `<text x="16" y="18" font-family="${SANS}" font-size="13" font-weight="600" fill="${INK}">${esc(p.name)}</text>`;
  for (const s of p.strands) {
    const [a, b] = endTexts(s);
    y += 10;
    body += `<text x="16" y="${y + 4}" font-family="${SANS}" font-size="12" fill="${MUTED}">${esc(s.name)} · ${s.codes.length} ${
      s.kind === 'peptide' ? label('Aminosäuren', 'amino acids') : label('Basen', 'bases')
    } · ${esc(a)}…${esc(b)}</text>`;
    y += 18;
    const n = Math.min(s.codes.length, maxResidues);
    for (let row = 0; row * PER_ROW < n; row++) {
      body += `<text x="${left - 10}" y="${y + 14}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${MUTED}">${row * PER_ROW + 1}</text>`;
      for (let k = 0; k < PER_ROW && row * PER_ROW + k < n; k++) {
        const i = row * PER_ROW + k,
          x = left + k * CHAR + Math.floor(k / 10) * 8;
        if (inSel(sel, s.id, i))
          body += `<rect x="${x - 0.5}" y="${y}" width="${CHAR + 1}" height="19" fill="${MARK}"/>`;
        body += `<text data-strand="${s.id}" data-index="${i}" x="${x + CHAR / 2}" y="${y + 14}" text-anchor="middle" font-family="${MONO}" font-size="15" fill="${INK}">${s.codes[i]}</text>`;
      }
      for (const f of p.features.filter(f => f.strand === s.id)) {
        const i0 = s.ids.indexOf(f.from),
          i1 = s.ids.indexOf(f.to),
          r0 = row * PER_ROW,
          r1 = r0 + PER_ROW - 1;
        if (i1 < r0 || i0 > r1) continue;
        const k0 = Math.max(i0, r0) - r0,
          k1 = Math.min(i1, r1) - r0;
        const x0 = left + k0 * CHAR + Math.floor(k0 / 10) * 8,
          x1 = left + (k1 + 1) * CHAR + Math.floor(k1 / 10) * 8;
        body += `<line x1="${x0}" x2="${x1}" y1="${y + 21}" y2="${y + 21}" stroke="${FEATURE}" stroke-width="2.5"/>`;
        if (i0 >= r0)
          body += `<text x="${x0}" y="${y + 31}" font-family="${SANS}" font-size="9.5" fill="${FEATURE}">${esc(f.name)}</text>`;
      }
      y += ROW_H + (p.features.some(f => f.strand === s.id) ? 10 : 0);
    }
    if (n < s.codes.length)
      body += `<text x="${left}" y="${y + 12}" font-family="${SANS}" font-size="11" fill="${MUTED}">${label(
        `… weitere ${s.codes.length - n} Bausteine (in der Abbildung gekürzt)`,
        `… ${s.codes.length - n} more residues (shortened in the figure)`,
      )}</text>`;
    y += 6;
  }
  const links = p.links.filter(l => l.type === 'disulfide');
  if (links.length) {
    y += 8;
    const pos = (r: { strand: string; residue: number }) => {
      const s = p.strands.find(x => x.id === r.strand)!;
      return (p.strands.length > 1 ? s.name + ':' : '') + 'C' + (indexOf(p, r) + 1);
    };
    body += `<text x="16" y="${y + 10}" font-family="${SANS}" font-size="12" fill="${BRIDGE}">${label('Disulfidbrücken', 'Disulfide bridges')}: ${esc(
      links.map(l => pos(l.a) + '–' + pos(l.b)).join(', '),
    )}</text>`;
    y += 20;
  }
  return svg(width, y + 12, body);
}

// ——— Topology: synthetic polymers ———
function bracketUnit(x: number, y: number, title: string, formula: string, n: string): { body: string; w: number } {
  const w = Math.max(92, Math.max(title.length * 9, formula.length * 8) + 30),
    h = 56;
  let b = `<line x1="${x - 16}" y1="${y}" x2="${x + w + 16}" y2="${y}" stroke="${INK}" stroke-width="2"/>`;
  b += `<rect x="${x}" y="${y - h / 2}" width="${w}" height="${h}" rx="8" fill="#f2f6fa" stroke="${LINE}"/>`;
  b += `<text x="${x + w / 2}" y="${y - 4}" text-anchor="middle" font-family="${SANS}" font-size="15" font-weight="600" fill="${INK}">${esc(title)}</text>`;
  b += `<text x="${x + w / 2}" y="${y + 16}" text-anchor="middle" font-family="${SANS}" font-size="12" fill="${MUTED}">${esc(formula)}</text>`;
  // Brackets with the repeat count at the lower right, as IUPAC draws a structure-based repeat unit.
  const bx0 = x - 8,
    bx1 = x + w + 8,
    top = y - h / 2 - 8,
    bot = y + h / 2 + 8;
  b += `<path d="M${bx0 + 6} ${top} H${bx0} V${bot} H${bx0 + 6} M${bx1 - 6} ${top} H${bx1} V${bot} H${bx1 - 6}" fill="none" stroke="${INK}" stroke-width="1.6"/>`;
  b += `<text x="${bx1 + 4}" y="${bot + 4}" font-family="${SANS}" font-size="14" font-style="italic" fill="${INK}">${esc(n)}</text>`;
  return { body: b, w: w + 16 + 24 };
}
export function topologySvg(p: Polymer): string {
  if (p.type !== 'synthetic') return beadSvg(p);
  const sy = p.synthetic!;
  let x = 24,
    body = '';
  const y = 92;
  body += `<text x="16" y="22" font-family="${SANS}" font-size="13" font-weight="600" fill="${INK}">${esc(p.name)}</text>`;
  const endText = (id: string) => (id === 'unknown' ? '?' : endById(id)!.label);
  const start = endText(sy.start);
  body += `<text x="${x}" y="${y + 5}" font-family="${SANS}" font-size="15" fill="${INK}">${esc(start)}</text>`;
  x += start.length * 9 + 22;
  const nText = (i: number, count?: number | null) =>
    sy.arrangement === 'block' ? String(count ?? ['m', 'n', 'o', 'p'][i] ?? 'x') : sy.n ? String(sy.n) : 'n';
  if (sy.arrangement === 'homo' || sy.arrangement === 'block') {
    sy.units.forEach((u, i) => {
      const unit = unitById(u.unit)!;
      const r = bracketUnit(x, y, unit.abbr, formulaText(parseFormula(unit.formula)), nText(i, u.count));
      body += r.body;
      x += r.w;
    });
  } else {
    const units = sy.units.map(u => unitById(u.unit)!);
    const title = units.map(u => u.abbr).join(sy.arrangement === 'alternating' ? '–alt–' : '–stat–');
    const formula = units.map(u => formulaText(parseFormula(u.formula))).join(' + ');
    const r = bracketUnit(x, y, title, formula, sy.n ? String(sy.n) : 'n');
    body += r.body;
    x += r.w;
  }
  body += `<text x="${x}" y="${y + 5}" font-family="${SANS}" font-size="15" fill="${INK}">${esc(endText(sy.end))}</text>`;
  x += endText(sy.end).length * 9 + 24;
  const tact: Record<string, string> = {
    unknown: label('Taktizität nicht angegeben', 'tacticity not given'),
    atactic: label('ataktisch', 'atactic'),
    isotactic: label('isotaktisch', 'isotactic'),
    syndiotactic: label('syndiotaktisch', 'syndiotactic'),
  };
  const arr: Record<string, string> = {
    homo: label('Homopolymer', 'Homopolymer'),
    alternating: label('alternierendes Copolymer', 'alternating copolymer'),
    block: label('Blockcopolymer', 'block copolymer'),
    statistical: label('statistisches Copolymer', 'statistical copolymer'),
  };
  body += `<text x="16" y="${y + 70}" font-family="${SANS}" font-size="12" fill="${MUTED}">${esc(arr[sy.arrangement])} · ${esc(
    sy.units.some(u => unitById(u.unit)?.stereo) ? tact[sy.tacticity] : label('ohne Stereozentrum', 'no stereocentre'),
  )}</text>`;
  return svg(Math.max(x, 360), y + 86, body);
}

// ——— Topology: a chain of beads with its bridges ———
const BEAD = 26;
/** fit: the width the picture may take (px at 100 %); rows break there. */
export function beadSvg(p: Polymer, sel: Selection = null, max = 2000, fit = 640): string {
  const BEADS_ROW = Math.max(8, Math.floor((fit - 96) / (BEAD + 8)));
  let body = '',
    y = 34;
  body += `<text x="16" y="20" font-family="${SANS}" font-size="13" font-weight="600" fill="${INK}">${esc(p.name)}</text>`;
  const centre = new Map<string, [number, number]>();
  for (const s of p.strands) {
    const [a, b] = endTexts(s);
    body += `<text x="16" y="${y + 6}" font-family="${SANS}" font-size="12" fill="${MUTED}">${esc(s.name)}</text>`;
    y += 22;
    const n = Math.min(s.codes.length, max);
    const at = (i: number): [number, number] => {
      const row = Math.floor(i / BEADS_ROW),
        k = i % BEADS_ROW,
        col = row % 2 ? BEADS_ROW - 1 - k : k;
      return [48 + col * (BEAD + 8) + BEAD / 2, y + row * (BEAD + 20) + BEAD / 2];
    };
    for (let i = 0; i < n; i++) {
      const [cx, cy] = at(i);
      centre.set(s.id + '/' + s.ids[i], [cx, cy]);
      if (i < n - 1) {
        const [nx, ny] = at(i + 1);
        body += `<line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="${LINE}" stroke-width="2"/>`;
      }
    }
    if (s.circular && n > 2) {
      const [x0, y0] = at(0),
        [x1, y1] = at(n - 1);
      body += `<path d="M${x0} ${y0} C${x0 - 40} ${y0} ${x1 - 40} ${y1} ${x1} ${y1}" fill="none" stroke="${LINE}" stroke-width="2" stroke-dasharray="4 3"/>`;
    }
    for (let i = 0; i < n; i++) {
      const [cx, cy] = at(i),
        selected = inSel(sel, s.id, i);
      const fill = s.kind === 'peptide' ? beadColour(s.codes[i]) : (BASE_FILL[s.codes[i]] ?? '#eeeeee');
      // The bead and its letter in one group whose title names the residue in full (the tooltip).
      body += `<g><title>${esc(residueName(s.kind, s.codes[i]))} · ${i + 1}</title>`;
      body += `<circle data-strand="${s.id}" data-index="${i}" cx="${cx}" cy="${cy}" r="${BEAD / 2}" fill="${fill}" stroke="${selected ? '#1d4ed8' : LINE}" stroke-width="${selected ? 3 : 1}"/>`;
      body += `<text data-strand="${s.id}" data-index="${i}" x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="${MONO}" font-size="13" font-weight="600" fill="${INK}">${s.codes[i]}</text>`;
      body += '</g>';
      if ((i + 1) % 10 === 0 || i === 0)
        body += `<text x="${cx}" y="${cy + BEAD / 2 + 11}" text-anchor="middle" font-family="${SANS}" font-size="9" fill="${MUTED}">${i + 1}</text>`;
    }
    if (n && !s.circular) {
      const [x0, y0] = at(0),
        [x1, y1] = at(n - 1);
      body += `<text x="${x0 - BEAD / 2 - 3}" y="${y0 + 4}" text-anchor="end" font-family="${SANS}" font-size="11" fill="${MUTED}">${esc(a.replace(/[–-]$/, ''))}</text>`;
      const right = Math.floor((n - 1) / BEADS_ROW) % 2 === 0;
      const endX = right ? x1 + BEAD / 2 + 3 : x1 - BEAD / 2 - 3;
      body +=
        `<text x="${endX}" y="${y1 + 4}" text-anchor="${right ? 'start' : 'end'}" font-family="${SANS}" ` +
        `font-size="11" fill="${MUTED}">${esc(b.replace(/^[–-]/, ''))}</text>`;
    }
    const rows = Math.max(1, Math.ceil(n / BEADS_ROW));
    y += rows * (BEAD + 20) + 8;
    if (n < s.codes.length)
      body += `<text x="48" y="${y}" font-family="${SANS}" font-size="11" fill="${MUTED}">${label(
        `… weitere ${s.codes.length - n} Bausteine – für lange Ketten die Sequenzansicht nutzen`,
        `… ${s.codes.length - n} more residues – use the sequence view for long chains`,
      )}</text>`;
    y += n < s.codes.length ? 16 : 0;
  }
  for (const l of p.links) {
    const a = centre.get(l.a.strand + '/' + l.a.residue),
      b = centre.get(l.b.strand + '/' + l.b.residue);
    if (!a || !b) continue;
    const mx = (a[0] + b[0]) / 2,
      my = Math.min(a[1], b[1]) - 26 - Math.abs(a[0] - b[0]) / 8;
    body += `<path d="M${a[0]} ${a[1] - BEAD / 2} Q${mx} ${my} ${b[0]} ${b[1] - BEAD / 2}" fill="none" stroke="${BRIDGE}" stroke-width="2"/>`;
    body += `<text x="${mx}" y="${(a[1] + b[1]) / 2 - 22 - Math.abs(a[0] - b[0]) / 16}" text-anchor="middle" font-family="${SANS}" font-size="10" fill="${BRIDGE}">S–S</text>`;
  }
  return svg(48 + BEADS_ROW * (BEAD + 8) + 40, y + 8, body);
}
// Side chains by kind, the colours of many biochemistry textbooks: acidic red, basic blue, polar green, aromatic violet.
function beadColour(c: string): string {
  if ('DE'.includes(c)) return '#fde2e1';
  if ('KRH'.includes(c)) return '#dbe7ff';
  if ('STNQ'.includes(c)) return '#ddf5e3';
  if ('FWY'.includes(c)) return '#ece3fb';
  if (c === 'C') return '#fff3c4';
  if ('GP'.includes(c)) return '#eeeeee';
  return '#f6f1e7';
}

// ——— DNA as a ladder ———
const STEP = 17;
export function ladderSvg(p: Polymer, sel: Selection = null, max = 6000, fit = 640): string {
  const PAIRS_ROW = Math.max(10, Math.floor((fit - 110) / STEP / 10) * 10);
  let body = '',
    y = 30;
  body += `<text x="16" y="18" font-family="${SANS}" font-size="13" font-weight="600" fill="${INK}">${esc(p.name)}</text>`;
  for (const s of p.strands.filter(x => x.kind !== 'peptide')) {
    const partner = complementCodes(s);
    const n = Math.min(s.codes.length, max);
    body += `<text x="16" y="${y + 8}" font-family="${SANS}" font-size="12" fill="${MUTED}">${esc(s.name)} · ${label(
      'oben 5′→3′, unten der Gegenstrang 3′→5′ (berechnet)',
      'top 5′→3′, below the complementary strand 3′→5′ (computed)',
    )}</text>`;
    y += 22;
    for (let row = 0; row * PAIRS_ROW < n; row++) {
      const top = y + 12,
        bottom = y + 44;
      const first = row * PAIRS_ROW === 0,
        last = (row + 1) * PAIRS_ROW >= n;
      body += `<text x="40" y="${top + 4}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${MUTED}">${first ? '5′' : row * PAIRS_ROW + 1}</text>`;
      body += `<text x="40" y="${bottom + 4}" text-anchor="end" font-family="${MONO}" font-size="11" fill="${MUTED}">${first ? '3′' : ''}</text>`;
      let k = 0;
      for (; k < PAIRS_ROW && row * PAIRS_ROW + k < n; k++) {
        const i = row * PAIRS_ROW + k,
          x = 52 + k * STEP;
        if (inSel(sel, s.id, i))
          body += `<rect x="${x - 7}" y="${top - 11}" width="16" height="${bottom - top + 18}" fill="${MARK}"/>`;
        body += `<line x1="${x}" y1="${top + 6}" x2="${x}" y2="${bottom - 12}" stroke="${LINE}" stroke-width="1.4"/>`;
        body +=
          `<text data-strand="${s.id}" data-index="${i}" x="${x}" y="${top + 4}" text-anchor="middle" font-family="${MONO}" ` +
          `font-size="14" font-weight="700" fill="${LETTER_INK[s.codes[i]] ?? INK}">${s.codes[i]}</text>`;
        body +=
          `<text data-strand="${s.id}" data-index="${i}" x="${x}" y="${bottom + 4}" text-anchor="middle" font-family="${MONO}" ` +
          `font-size="14" font-weight="600" fill="${LETTER_INK[partner[i]] ?? MUTED}" opacity="0.8">${partner[i]}</text>`;
      }
      const endX = 52 + k * STEP - 6;
      body += `<line x1="46" y1="${top - 9}" x2="${endX}" y2="${top - 9}" stroke="${INK}" stroke-width="1"/>`;
      body += `<line x1="46" y1="${bottom + 9}" x2="${endX}" y2="${bottom + 9}" stroke="${MUTED}" stroke-width="1"/>`;
      if (last) {
        body += `<text x="${endX + 6}" y="${top + 4}" font-family="${MONO}" font-size="11" fill="${MUTED}">3′</text>`;
        body += `<text x="${endX + 6}" y="${bottom + 4}" font-family="${MONO}" font-size="11" fill="${MUTED}">5′</text>`;
      }
      y += 70;
    }
    if (n < s.codes.length)
      body += `<text x="52" y="${y}" font-family="${SANS}" font-size="11" fill="${MUTED}">${label(
        `… weitere ${s.codes.length - n} Basenpaare (in der Abbildung gekürzt)`,
        `… ${s.codes.length - n} more base pairs (shortened in the figure)`,
      )}</text>`;
    y += 10;
  }
  return svg(52 + PAIRS_ROW * STEP + 50, y + 10, body);
}

// ——— RNA secondary structure ———
const STEP_PX = 26,
  BASE_R = 10.5;
// Base colours as many RNA figures use them: A green, U/T red, G orange, C blue (light fills, dark letters).
const BASE_FILL: Record<string, string> = { A: '#dff3e4', U: '#fde2e1', T: '#fde2e1', G: '#fff1d6', C: '#dbe7ff' };
export function structureSvg(p: Polymer, sel: Selection = null, max = 3000): string {
  let body = '',
    y = 30,
    width = 360;
  body += `<text x="16" y="18" font-family="${SANS}" font-size="13" font-weight="600" fill="${INK}">${esc(p.name)}</text>`;
  for (const s of p.strands.filter(x => x.kind !== 'peptide')) {
    const layout = s.structure && s.codes.length <= max ? layoutStructure(s.structure) : undefined;
    if (!layout) {
      body += `<text x="16" y="${y + 16}" font-family="${SANS}" font-size="12" fill="${MUTED}">${esc(s.name)}: ${label(
        'keine Sekundärstruktur eingetragen (rechts unter „Sekundärstruktur“ in Punkt-Klammer-Schreibweise)',
        'no secondary structure entered (on the right under “Secondary structure”, in dot-bracket notation)',
      )}</text>`;
      y += 34;
      continue;
    }
    const xs = layout.points.map(q => q[0]),
      ys = layout.points.map(q => q[1]);
    const minX = Math.min(...xs),
      minY = Math.min(...ys),
      maxX = Math.max(...xs),
      maxY = Math.max(...ys);
    const ox = 40 - minX * STEP_PX,
      oy = y + 40 - minY * STEP_PX;
    const at = (i: number) => [ox + layout.points[i][0] * STEP_PX, oy + layout.points[i][1] * STEP_PX];
    const sum = summarize(s, layout.pairs);
    const heading = `${s.name} · ${summaryText(sum)} · ${label('eingetragen, nicht vorhergesagt', 'entered, not predicted')}`;
    body += `<text x="16" y="${y + 8}" font-family="${SANS}" font-size="12" fill="${MUTED}">${esc(heading)}</text>`;
    let path = '';
    s.codes.forEach((_, i) => {
      const [x, yy] = at(i);
      path += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + yy.toFixed(1);
    });
    body += `<path d="${path}" fill="none" stroke="${LINE}" stroke-width="1.6"/>`;
    layout.pairs.forEach((j, i) => {
      if (j <= i) return;
      const [x1, y1] = at(i),
        [x2, y2] = at(j);
      const odd = sum.odd.includes(i);
      body += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${odd ? BRIDGE : INK}" stroke-width="${odd ? 2 : 1.4}"${odd ? ' stroke-dasharray="3 2"' : ''}/>`;
    });
    for (const [i, j] of layout.extra) {
      const [x1, y1] = at(i),
        [x2, y2] = at(j);
      body += `<path d="M${x1} ${y1} Q${(x1 + x2) / 2} ${Math.min(y1, y2) - 60} ${x2} ${y2}" fill="none" stroke="${BRIDGE}" stroke-width="1.4" stroke-dasharray="5 3"/>`;
    }
    s.codes.forEach((c, i) => {
      const [x, yy] = at(i),
        selected = inSel(sel, s.id, i);
      body +=
        `<circle data-strand="${s.id}" data-index="${i}" cx="${x}" cy="${yy}" r="${BASE_R}" ` +
        `fill="${BASE_FILL[c] || '#eeeeee'}" stroke="${selected ? '#1d4ed8' : LINE}" stroke-width="${selected ? 2.6 : 1}"/>`;
      body += `<text data-strand="${s.id}" data-index="${i}" x="${x}" y="${yy + 4.5}" text-anchor="middle" font-family="${MONO}" font-size="13" font-weight="600" fill="${INK}">${c}</text>`;
      if (i === 0 || (i + 1) % 10 === 0)
        body += `<text x="${x + 13}" y="${yy - 11}" font-family="${SANS}" font-size="10" fill="${MUTED}">${i === 0 ? '5′' : i + 1}</text>`;
    });
    const last = at(s.codes.length - 1);
    body += `<text x="${last[0] + 14}" y="${last[1] + 4}" font-family="${SANS}" font-size="10" fill="${MUTED}">3′</text>`;
    // Wide enough for the drawing and for its heading line (about 6.5 px a character at 12 px).
    width = Math.max(width, 80 + (maxX - minX) * STEP_PX, 32 + heading.length * 6.3);
    y = oy + maxY * STEP_PX + 40;
  }
  return svg(width, y + 6, body);
}

// ——— Bases as symbols: a ladder of interlocking pieces ———
// As school books draw DNA: two backbones, and each base pair as two pieces that fit into each other – the purines
// (A, G) jut out, the pyrimidines (T, U, C) have the matching notch: A and T (U) with a point, G and C round. Each base
// its own colour. The second strand is the complement (computed, antiparallel); RNA shows its single strand, the pieces
// open towards where a partner would pair.
export const SYMBOL_FILL: Record<string, string> = {
  A: '#ec6a3c',
  T: '#f7c843',
  U: '#b89cf5',
  G: '#5cab52',
  C: '#5fc2d6',
};
const BACKBONE = '#44b3c2',
  OUTLINE = '#1d2b3a';
function piece(base: string, outer: number, xm: number, y: number, h: number, dir: 1 | -1): string {
  const top = y - h / 2,
    bottom = y + h / 2,
    d = h * 0.34;
  const purine = base === 'A' || base === 'G',
    pyrimidine = 'TUC'.includes(base);
  // Which way the edge between the two pieces bulges: purines into the partner, pyrimidines into themselves.
  const bulge = purine ? dir : pyrimidine ? -dir : 0;
  let edge: string;
  if (!bulge) edge = `L${xm} ${top} L${xm} ${bottom}`;
  else if (base === 'A' || base === 'T' || base === 'U')
    edge = `L${xm - bulge * d} ${top} L${xm + bulge * d} ${y} L${xm - bulge * d} ${bottom}`;
  else edge = `L${xm - bulge * d} ${top} A${2 * d} ${h / 2} 0 0 ${bulge > 0 ? 1 : 0} ${xm - bulge * d} ${bottom}`;
  return `M${outer} ${top} ${edge} L${outer} ${bottom} Z`;
}
/** perColumn: base pairs in each section before the ladder breaks (chosen in the toolbar). */
export function symbolsSvg(p: Polymer, sel: Selection = null, max = 2000, fit = 640, perColumn = 10): string {
  const PER_COLUMN = Math.max(2, Math.min(60, Math.round(perColumn)));
  let body = '',
    y = 30,
    width = 300;
  body += `<text x="16" y="18" font-family="${SANS}" font-size="13" font-weight="600" fill="${INK}">${esc(p.name)}</text>`;
  for (const s of p.strands.filter(x => x.kind !== 'peptide')) {
    const paired = s.kind === 'dna';
    const partner = paired ? complementCodes(s) : [];
    const n = Math.min(s.codes.length, max);
    const H = 24,
      STEP_Y = 32,
      BB = 14,
      RUNG = paired ? 150 : 84,
      colW = 44 + BB + RUNG + (paired ? BB : 0) + 40;
    const perLine = Math.max(1, Math.floor((fit - 16) / colW));
    const columns = Math.max(1, Math.ceil(n / PER_COLUMN));
    body += `<text x="16" y="${y + 6}" font-family="${SANS}" font-size="12" fill="${MUTED}">${esc(s.name)} · ${
      paired
        ? label(
            'links der Strang 5′→3′ (von oben nach unten), rechts der Gegenstrang 3′→5′ (berechnet)',
            'left the strand 5′→3′ (top to bottom), right the complementary strand 3′→5′ (computed)',
          )
        : label('Einzelstrang 5′→3′ (von oben nach unten)', 'single strand 5′→3′ (top to bottom)')
    }</text>`;
    y += 26;
    let lx = 16;
    for (const c of paired ? ['A', 'T', 'G', 'C'] : ['A', 'U', 'G', 'C']) {
      body += `<rect x="${lx}" y="${y - 9}" width="14" height="12" rx="2" fill="${SYMBOL_FILL[c]}" stroke="${OUTLINE}" stroke-width="1"/>`;
      body += `<text x="${lx + 18}" y="${y + 1}" font-family="${SANS}" font-size="11.5" fill="${INK}">${c}</text>`;
      lx += c === 'T' || c === 'U' ? 48 : 34;
    }
    body += `<text x="${lx + 6}" y="${y + 1}" font-family="${SANS}" font-size="11.5" fill="${MUTED}">${label(
      'A–' + (paired ? 'T' : 'U') + ' mit Spitze (2 H-Brücken), G–C rund (3 H-Brücken)',
      'A–' + (paired ? 'T' : 'U') + ' pointed (2 H-bonds), G–C round (3 H-bonds)',
    )}</text>`;
    y += 22;
    const lines = Math.ceil(columns / perLine);
    for (let line = 0; line < lines; line++) {
      const top = y + 22;
      for (let col = 0; col < perLine; col++) {
        const c0 = (line * perLine + col) * PER_COLUMN;
        if (c0 >= n) break;
        const c1 = Math.min(n, c0 + PER_COLUMN);
        const x0 = 16 + col * colW + 44,
          xa = x0 + BB,
          xb = xa + RUNG,
          xm = paired ? xa + RUNG / 2 : xb;
        const h = (c1 - c0) * STEP_Y;
        // Selected pairs behind everything.
        for (let i = c0; i < c1; i++)
          if (inSel(sel, s.id, i))
            body += `<rect x="${x0 - 6}" y="${top + (i - c0) * STEP_Y - 2}" width="${(paired ? xb + BB : xb) - x0 + 12}" height="${STEP_Y}" rx="5" fill="${MARK}"/>`;
        for (let i = c0; i < c1; i++) {
          const yc = top + (i - c0) * STEP_Y + STEP_Y / 2 - 2,
            a = s.codes[i];
          body +=
            `<path data-strand="${s.id}" data-index="${i}" d="${piece(a, xa - 2, paired ? xm - 1.5 : xm, yc, H, 1)}" ` +
            `fill="${SYMBOL_FILL[a] ?? '#d9dee3'}" stroke="${OUTLINE}" stroke-width="2" stroke-linejoin="round"/>`;
          body +=
            `<text data-strand="${s.id}" data-index="${i}" x="${(xa + xm) / 2 - 4}" y="${yc + 5}" text-anchor="middle" ` +
            `font-family="${SANS}" font-size="15" font-weight="700" fill="${OUTLINE}">${a}</text>`;
          if (paired) {
            const b = partner[i];
            body +=
              `<path data-strand="${s.id}" data-index="${i}" d="${piece(b, xb + 2, xm + 1.5, yc, H, -1)}" ` +
              `fill="${SYMBOL_FILL[b] ?? '#d9dee3'}" stroke="${OUTLINE}" stroke-width="2" stroke-linejoin="round"/>`;
            body +=
              `<text data-strand="${s.id}" data-index="${i}" x="${(xm + xb) / 2 + 4}" y="${yc + 5}" text-anchor="middle" ` +
              `font-family="${SANS}" font-size="15" font-weight="700" fill="${OUTLINE}">${b}</text>`;
          }
          if (i === 0 || (i + 1) % 5 === 0 || i === c0)
            body += `<text x="${x0 - 8}" y="${yc + 4}" text-anchor="end" font-family="${SANS}" font-size="11" fill="${MUTED}">${i + 1}</text>`;
        }
        // The backbones over the ends of the pieces.
        body += `<rect x="${x0}" y="${top - 6}" width="${BB}" height="${h + 8}" rx="3" fill="${BACKBONE}" stroke="${OUTLINE}" stroke-width="2"/>`;
        if (paired)
          body += `<rect x="${xb}" y="${top - 6}" width="${BB}" height="${h + 8}" rx="3" fill="${BACKBONE}" stroke="${OUTLINE}" stroke-width="2"/>`;
        const end = c1 === n;
        const mark = (x: number, yy: number, text: string) =>
          `<text x="${x}" y="${yy}" text-anchor="middle" font-family="${SANS}" font-size="11" fill="${MUTED}">${text}</text>`;
        body += mark(x0 + BB / 2, top - 10, c0 === 0 ? '5′' : '⋮');
        body += mark(x0 + BB / 2, top + h + 16, end ? '3′' : '⋮');
        if (paired) {
          body += mark(xb + BB / 2, top - 10, c0 === 0 ? '3′' : '⋮');
          body += mark(xb + BB / 2, top + h + 16, end ? '5′' : '⋮');
        }
        width = Math.max(width, x0 + colW - 44);
      }
      y = top + PER_COLUMN * STEP_Y + 30;
    }
    if (n < s.codes.length)
      body += `<text x="16" y="${y}" font-family="${SANS}" font-size="11" fill="${MUTED}">${label(
        `… weitere ${s.codes.length - n} Basen (in der Abbildung gekürzt)`,
        `… ${s.codes.length - n} more bases (shortened in the figure)`,
      )}</text>`;
    y += 16;
  }
  return svg(Math.max(width, 420), y + 6, body);
}

/** Makes a picture as large as the zoom says (the SVG keeps its own coordinates). */
export function zoomed(picture: string, zoom: number): string {
  return picture.replace(
    /^<svg([^>]*?) width="(\d+)" height="(\d+)"/,
    (_, rest, w, h) => `<svg${rest} width="${Math.round(Number(w) * zoom)}" height="${Math.round(Number(h) * zoom)}"`,
  );
}

/** The picture of a view; fit: the width it may take at 100 % (rows break there). */
export function viewSvg(p: Polymer, view: string, sel: Selection = null, fit?: number, perColumn?: number): string {
  if (view === 'structure') return structureSvg(p, sel);
  if (view === 'topology') return p.type === 'synthetic' ? topologySvg(p) : beadSvg(p, sel, undefined, fit);
  if (view === 'ladder') return ladderSvg(p, sel, undefined, fit);
  if (view === 'symbols') return symbolsSvg(p, sel, undefined, fit, perColumn);
  return sequenceSvg(p, sel);
}
