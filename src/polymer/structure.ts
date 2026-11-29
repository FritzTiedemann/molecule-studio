// The secondary structure of an RNA (or a single DNA strand) in dot-bracket notation: “(” and “)” pair two bases,
// “.” is unpaired; “[ ]” and “{ }” mark a second and third layer, so a pseudoknot can be written. The structure is
// entered or imported – the program does not predict a fold – and is checked against the sequence: brackets must
// close, and a pair other than A–U, G–C or the G–U wobble is named.
import { label } from '../app-language';
import type { Strand } from './model';

const OPEN = '([{',
  CLOSE = ')]}';
export type PairTable = number[];

/** The partner of each position (−1: unpaired), or the first problem with its position (1-based). */
export function pairTable(db: string): { pairs: PairTable } | { problem: string; position: number } {
  const pairs: PairTable = Array(db.length).fill(-1),
    stacks: number[][] = [[], [], []];
  for (let i = 0; i < db.length; i++) {
    const c = db[i];
    if (c === '.') continue;
    const o = OPEN.indexOf(c),
      x = CLOSE.indexOf(c);
    if (o >= 0) stacks[o].push(i);
    else if (x >= 0) {
      const j = stacks[x].pop();
      if (j === undefined)
        return {
          problem: label(`„${c}“ an Position ${i + 1} schließt nichts.`, `“${c}” at position ${i + 1} closes nothing.`),
          position: i + 1,
        };
      pairs[i] = j;
      pairs[j] = i;
    } else
      return {
        problem: label(
          `„${c}“ an Position ${i + 1} ist kein Punkt-Klammer-Zeichen.`,
          `“${c}” at position ${i + 1} is not a dot-bracket character.`,
        ),
        position: i + 1,
      };
  }
  for (const s of stacks)
    if (s.length)
      return {
        problem: label(
          `Die Klammer an Position ${s[0] + 1} wird nicht geschlossen.`,
          `The bracket at position ${s[0] + 1} is never closed.`,
        ),
        position: s[0] + 1,
      };
  return { pairs };
}

const WATSON_CRICK = new Set(['AU', 'UA', 'GC', 'CG', 'AT', 'TA']),
  WOBBLE = new Set(['GU', 'UG', 'GT', 'TG']);
/** “6 Basenpaare · 1 Stamm · 1 Haarnadelschleife” – the summary as words, singular and plural as they should be. */
export function summaryText(sum: { pairs: number; stems: number; hairpins: number; wobble: number }): string {
  const w = (n: number, de1: string, deN: string, en1: string, enN: string) =>
    n + ' ' + label(n === 1 ? de1 : deN, n === 1 ? en1 : enN);
  return [
    w(sum.pairs, 'Basenpaar', 'Basenpaare', 'base pair', 'base pairs'),
    w(sum.stems, 'Stamm', 'Stämme', 'stem', 'stems'),
    w(sum.hairpins, 'Haarnadelschleife', 'Haarnadelschleifen', 'hairpin loop', 'hairpin loops'),
    ...(sum.wobble ? [sum.wobble + ' G–U'] : []),
  ].join(' · ');
}
export type StructureSummary = { pairs: number; stems: number; hairpins: number; wobble: number; odd: number[] };

/** Base pairs, stems (runs of stacked pairs), hairpin loops, G–U pairs and positions of non-canonical pairs. */
export function summarize(s: Strand, pairs: PairTable): StructureSummary {
  let count = 0,
    stems = 0,
    hairpins = 0,
    wobble = 0;
  const odd: number[] = [];
  for (let i = 0; i < pairs.length; i++) {
    const j = pairs[i];
    if (j <= i) continue;
    count++;
    const pair = s.codes[i] + s.codes[j];
    if (WOBBLE.has(pair)) wobble++;
    else if (!WATSON_CRICK.has(pair)) odd.push(i);
    // A stem starts where the pair outside this one is not (i−1, j+1).
    if (!(i > 0 && pairs[i - 1] === j + 1)) stems++;
    // A hairpin: nothing paired between i and j.
    if (pairs.slice(i + 1, j).every(p => p < 0)) hairpins++;
  }
  return { pairs: count, stems, hairpins, wobble, odd };
}

/** The structure after inserting `n` bases at index `at`: new bases are unpaired. */
export const structureInsert = (db: string, at: number, n: number) => db.slice(0, at) + '.'.repeat(n) + db.slice(at);

/** The structure after removing indexes `from`…`to`: a base whose partner goes becomes unpaired. */
export function structureRemove(db: string, from: number, to: number): string {
  const t = pairTable(db);
  const chars = [...db];
  if ('pairs' in t) for (let i = from; i <= to; i++) if (t.pairs[i] >= 0) chars[t.pairs[i]] = '.';
  chars.splice(from, to - from + 1);
  return chars.join('');
}

// ——— Layout ———
// A planar drawing as textbooks show RNA: unpaired bases of the outer loop on a line, each stem standing up from it
// as a ladder, each loop closed by a pair as a regular polygon whose sides are one base step; stems leaving a loop
// point away from its centre. Only the first layer (round brackets) shapes the drawing; pairs of other layers
// (pseudoknots) are drawn as extra lines.
type P = [number, number];
const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k];
const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const unit = (v: P): P => {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
};

export function layoutStructure(db: string): { points: P[]; pairs: PairTable; extra: [number, number][] } | undefined {
  const main = pairTable(db.replace(/[[\]{}]/g, '.')),
    all = pairTable(db);
  if (!('pairs' in main) || !('pairs' in all)) return undefined;
  const pairs = main.pairs,
    n = db.length,
    points: P[] = Array(n);
  const helix = (i: number, j: number, pi: P, pj: P, dir: P) => {
    points[i] = pi;
    points[j] = pj;
    while (i + 1 < j - 1 && pairs[i + 1] === j - 1) {
      i++;
      j--;
      pi = add(pi, dir);
      pj = add(pj, dir);
      points[i] = pi;
      points[j] = pj;
    }
    loop(i, j, pi, pj, dir);
  };
  const loop = (i: number, j: number, pi: P, pj: P, dir: P) => {
    // The spots around the loop from i to j: unpaired bases, and both ends of each stem leaving it.
    const spots: { k: number; partner?: number }[] = [{ k: i }];
    for (let k = i + 1; k < j; k++) {
      if (pairs[k] > k) {
        spots.push({ k, partner: pairs[k] }, { k: pairs[k] });
        k = pairs[k];
      } else spots.push({ k });
    }
    spots.push({ k: j });
    const m = spots.length,
      R = 1 / (2 * Math.sin(Math.PI / m)),
      c = add(mid(pi, pj), dir, R * Math.cos(Math.PI / m)),
      a0 = Math.atan2(pi[1] - c[1], pi[0] - c[0]),
      step = (2 * Math.PI) / m;
    // Turn the way that puts the last spot on j.
    const at = (t: number, sign: number): P => [
      c[0] + R * Math.cos(a0 + sign * step * t),
      c[1] + R * Math.sin(a0 + sign * step * t),
    ];
    const sign =
      Math.hypot(at(m - 1, 1)[0] - pj[0], at(m - 1, 1)[1] - pj[1]) <
      Math.hypot(at(m - 1, -1)[0] - pj[0], at(m - 1, -1)[1] - pj[1])
        ? 1
        : -1;
    for (let t = 1; t < m - 1; t++) {
      const s = spots[t];
      points[s.k] = at(t, sign);
      if (s.partner !== undefined) {
        const pk = at(t, sign),
          pl = at(t + 1, sign);
        helix(s.k, s.partner, pk, pl, unit([mid(pk, pl)[0] - c[0], mid(pk, pl)[1] - c[1]]));
        t++;
      }
    }
  };
  let x = 0;
  for (let i = 0; i < n; i++) {
    if (pairs[i] > i) {
      helix(i, pairs[i], [x, 0], [x + 1, 0], [0, -1]);
      x += 2;
      i = pairs[i];
    } else if (pairs[i] < 0) points[i] = [x++, 0];
  }
  const extra: [number, number][] = [];
  for (let i = 0; i < n; i++) if (all.pairs[i] > i && pairs[i] !== all.pairs[i]) extra.push([i, all.pairs[i]]);
  return { points, pairs, extra };
}
