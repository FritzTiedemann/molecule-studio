/*! Octet Draw © 2026 Sam Ellis, Apache-2.0. Pinned source and modifications: licenses/octet/NOTICE.txt. Bundled drawing geometry, selected exports. */
'use strict';
var StudioOctetGeometry = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all) __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if ((from && typeof from === 'object') || typeof from === 'function') {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, {
            get: () => from[key],
            enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable,
          });
    }
    return to;
  };
  var __toCommonJS = mod => __copyProps(__defProp({}, '__esModule', { value: true }), mod);

  // octet-host/geometry-entry.ts
  var geometry_entry_exports = {};
  __export(geometry_entry_exports, {
    arrowPath: () => arrowPath,
    arrowShapes: () => arrowShapes,
    curvePath: () => curvePath,
    ellipsePoints: () => ellipsePoints,
    orbitalPaths: () => orbitalPaths,
    ringCircleRadius: () => ringCircleRadius,
    shapePaths: () => shapePaths,
    tlcLayout: () => tlcLayout,
  });

  // octet/src/labels.ts
  var SYMBOLS =
    'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og D T'.split(
      ' ',
    );
  var ELEMENTS = new Set(SYMBOLS);
  var GROUPS = {
    Me: 'C',
    Et: 'CC',
    Pr: 'CCC',
    iPr: 'C(C)C',
    nPr: 'CCC',
    Bu: 'CCCC',
    nBu: 'CCCC',
    iBu: 'CC(C)C',
    sBu: 'C(C)CC',
    tBu: 'C(C)(C)C',
    Ph: 'c1ccccc1',
    Bn: 'Cc1ccccc1',
    Ar: 'c1ccccc1',
    Ac: 'C(C)=O',
    Bz: 'C(=O)c1ccccc1',
    Piv: 'C(=O)C(C)(C)C',
    Boc: 'C(=O)OC(C)(C)C',
    Cbz: 'C(=O)OCc1ccccc1',
    Fmoc: 'C(=O)OCC1c2ccccc2-c2ccccc21',
    Alloc: 'C(=O)OCC=C',
    Troc: 'C(=O)OCC(Cl)(Cl)Cl',
    Ts: 'S(=O)(=O)c1ccc(C)cc1',
    Ms: 'S(C)(=O)=O',
    Tf: 'S(=O)(=O)C(F)(F)F',
    Ns: 'S(=O)(=O)c1ccc([N+](=O)[O-])cc1',
    TMS: '[Si](C)(C)C',
    TES: '[Si](CC)(CC)CC',
    TBS: '[Si](C)(C)C(C)(C)C',
    TBDMS: '[Si](C)(C)C(C)(C)C',
    TIPS: '[Si](C(C)C)(C(C)C)C(C)C',
    TBDPS: '[Si](c1ccccc1)(c1ccccc1)C(C)(C)C',
    PMB: 'Cc1ccc(OC)cc1',
    PMP: 'c1ccc(OC)cc1',
    MOM: 'COC',
    THP: 'C1CCCCO1',
    Tr: 'C(c1ccccc1)(c1ccccc1)c1ccccc1',
    Cp: 'C1C=CC=C1',
    Cy: 'C1CCCCC1',
    Mes: 'c1c(C)cc(C)cc1C',
    Tol: 'c1ccc(C)cc1',
  };
  var GROUP_NAMES = Object.keys(GROUPS).sort((a, b) => b.length - a.length);
  var GENERICS = [
    ['A', 'Any atom but H'],
    ['M', 'Metal'],
    ['Q', 'Any atom but C or H'],
    ['X', 'Halogen'],
    ['R', 'Any group'],
    ['AH', 'Any atom or H'],
    ['MH', 'Metal or H'],
    ['QH', 'Any atom but C, or H'],
    ['XH', 'Halogen or H'],
    ['G', 'Any group'],
    ['GH', 'Any group or H'],
    ['G*', 'Any group, closes rings'],
    ['GH*', 'Any group or H, closes rings'],
    ['ACY', 'Acyclic'],
    ['ACH', 'Acyclic or H'],
    ['ABC', 'Carbacyclic'],
    ['ABH', 'Carbacyclic or H'],
    ['AYL', 'Alkynyl'],
    ['AYH', 'Alkynyl or H'],
    ['ALK', 'Alkyl'],
    ['ALH', 'Alkyl or H'],
    ['AEL', 'Alkenyl'],
    ['AEH', 'Alkenyl or H'],
    ['AHC', 'Hetero acyclic'],
    ['AHH', 'Hetero acyclic or H'],
    ['AOX', 'Alkoxy'],
    ['AOH', 'Alkoxy or H'],
    ['CYC', 'Cyclic'],
    ['CYH', 'Cyclic or H'],
    ['CBC', 'Carbocyclic'],
    ['CBH', 'Carbocyclic or H'],
    ['ARY', 'Aryl'],
    ['ARH', 'Aryl or H'],
    ['CAL', 'Cycloalkyl'],
    ['CAH', 'Cycloalkyl or H'],
    ['CEL', 'Cycloalkenyl'],
    ['CEH', 'Cycloalkenyl or H'],
    ['CHC', 'Heterocyclic'],
    ['CHH', 'Heterocyclic or H'],
    ['HAR', 'Heteroaryl'],
    ['HAH', 'Heteroaryl or H'],
    ['CXX', 'No carbon'],
    ['CXH', 'No carbon or H'],
  ];
  var GENERIC_NAMES = /* @__PURE__ */ new Set([...GENERICS.map(([g]) => g), 'Y']);
  var COUNTED = /* @__PURE__ */ new Set([...SYMBOLS, ...Object.keys(GROUPS), 'pin', 'dba', 'cod', 'acac', 'd']);

  // octet/src/query.ts
  var USAGES = {
    sru: { name: 'SRU (n)', cdxml: 'SRU', mdl: 'SRU', label: 'n' },
    param: { name: 'Parameterizable (#/#-#/MW)', cdxml: 'MultipleGroup', mdl: 'SRU', label: 'n' },
    mult: { name: 'Multiple group (#)', cdxml: 'MultipleGroup', mdl: 'MUL', label: '2' },
    mon: { name: 'Monomer (mon)', cdxml: 'Monomer', mdl: 'MON', label: 'mon' },
    mer: { name: 'Mer (mer)', cdxml: 'Mer', mdl: 'MER', label: 'mer' },
    co: { name: 'Copolymer (co)', cdxml: 'Copolymer', mdl: 'COP', label: 'co' },
    alt: { name: 'Copolymer, alternating (alt)', cdxml: 'CopolymerAlternating', mdl: 'COP', sub: 'ALT', label: 'alt' },
    ran: { name: 'Copolymer, random (ran)', cdxml: 'CopolymerRandom', mdl: 'COP', sub: 'RAN', label: 'ran' },
    blk: { name: 'Copolymer, block (blk)', cdxml: 'CopolymerBlock', mdl: 'COP', sub: 'BLO', label: 'blk' },
    xl: { name: 'Crosslink (xl)', cdxml: 'Crosslink', mdl: 'CRO', label: 'xl' },
    grf: { name: 'Graft (grf)', cdxml: 'Graft', mdl: 'GRA', label: 'grf' },
    mod: { name: 'Modification (mod)', cdxml: 'Modification', mdl: 'MOD', label: 'mod' },
    c: { name: 'Component (c)', cdxml: 'Component', mdl: 'COM', label: 'c' },
    mix: { name: 'Mixture, unordered (mix)', cdxml: 'MixtureUnordered', mdl: 'MIX', label: 'mix' },
    f: { name: 'Mixture, ordered (f)', cdxml: 'MixtureOrdered', mdl: 'FOR', label: 'f' },
    anyp: { name: 'Anypolymer (anyp)', cdxml: 'Anypolymer', mdl: 'ANY', label: 'anyp' },
    gen: { name: 'Generic', cdxml: 'Generic', mdl: 'GEN', label: '' },
  };
  var USAGE_KINDS = Object.keys(USAGES);

  // octet/src/render.ts
  var ARROW_SIZES = { large: 22.5, medium: 15, small: 10 };
  var BLOCK_SIZES = { large: 12, medium: 6, small: 6 };
  var ARC_HEAD = 8;
  var headOfLength = (length, flat = false) => ({ length, centre: flat ? length : length * 0.875, width: length / 4 });
  var headSize = a => a.headSize ?? sizedHead(a, a.kind === 'block' ? 'large' : 'small');
  var sizedHead = (a, size) =>
    headOfLength(
      (a.kind === 'block' ? BLOCK_SIZES[size] : size === 'small' && curved(a) ? ARC_HEAD : ARROW_SIZES[size]) *
        (a.style === 'bold' ? 2 : 1),
      a.kind === 'block',
    );
  var curved = a => a.kind === 'curved' || a.kind === 'fishhook' || a.kind === 'double' || a.kind === 'arc';
  var takesHeads = a => !['equilibrium', 'retro', 'block', 'orbital', 'cut'].includes(a.kind);
  function headsOf(a) {
    const own = {
      reaction: ['none', 'full'],
      curved: ['none', 'full'],
      double: ['full', 'full'],
      resonance: ['full', 'full'],
      nogo: ['none', 'full'],
      hash: ['none', 'full'],
      dipole: ['none', 'full'],
      block: ['none', 'full'],
      fishhook: ['none', (a.bend ?? 0) >= 0 ? 'left' : 'right'],
      // the barb on the outside of the curve
    };
    const [start, end] = own[a.kind] ?? ['none', 'none'];
    return { start: a.start ?? start, end: a.end ?? end };
  }
  var turns = sh => sh.kind !== 'tlc' && sh.kind !== 'table' && sh.kind !== 'picture';
  var middleOf = sh => [(sh.from[0] + sh.to[0]) / 2, (sh.from[1] + sh.to[1]) / 2];
  var scaleOf = x => x.scale ?? 1;
  var sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  var add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  var mul = (a, k) => [a[0] * k, a[1] * k];
  var len = a => Math.hypot(a[0], a[1]);
  var unit = a => mul(a, 1 / len(a));
  var perp = a => [-a[1], a[0]];
  function ringCircleRadius(n, L, spacing) {
    const k = n === 4 ? 1.6 : n === 5 ? 1.5 : n >= 7 ? 1.2 : 4 / 3;
    return L * (1 / (2 * Math.tan(Math.PI / n)) - spacing * k);
  }
  function bendPoint(a) {
    const len2 = Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]),
      b = a.bend ?? 0;
    const n = [-(a.to[1] - a.from[1]) / (len2 || 1), (a.to[0] - a.from[0]) / (len2 || 1)];
    return [(a.from[0] + a.to[0]) / 2 + n[0] * b * len2, (a.from[1] + a.to[1]) / 2 + n[1] * b * len2];
  }
  function arrowPath(a, k) {
    if ((a.kind === 'curve' || a.kind === 'cut') && a.curve) return curvePath(a.curve, k);
    const S = [a.from[0] * k, -a.from[1] * k],
      T = [a.to[0] * k, -a.to[1] * k];
    if (!a.bend || (!curved(a) && !a.point)) return [S, T];
    const m = bendPoint(a),
      M = [m[0] * k, -m[1] * k];
    const d = 2 * (S[0] * (M[1] - T[1]) + M[0] * (T[1] - S[1]) + T[0] * (S[1] - M[1]));
    if (Math.abs(d) < 1e-9) return [S, T];
    const sq = q => q[0] * q[0] + q[1] * q[1];
    const O = [
      (sq(S) * (M[1] - T[1]) + sq(M) * (T[1] - S[1]) + sq(T) * (S[1] - M[1])) / d,
      (sq(S) * (T[0] - M[0]) + sq(M) * (S[0] - T[0]) + sq(T) * (M[0] - S[0])) / d,
    ];
    const r = Math.hypot(S[0] - O[0], S[1] - O[1]),
      angle = q => Math.atan2(q[1] - O[1], q[0] - O[0]);
    const turn = x => ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const a0 = angle(S);
    let sweep = turn(angle(T) - a0);
    if (turn(angle(M) - a0) > sweep) sweep -= 2 * Math.PI;
    const n = Math.max(8, Math.ceil(Math.abs(sweep) / (Math.PI / 48)));
    return Array.from({ length: n + 1 }, (_, i) =>
      i === 0
        ? S
        : i === n
          ? T
          : [O[0] + r * Math.cos(a0 + (sweep * i) / n), O[1] + r * Math.sin(a0 + (sweep * i) / n)],
    );
  }
  var headFit = (a, s, k) =>
    a.bend || a.kind === 'curve'
      ? 1
      : Math.min(
          1,
          (2 * Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]) * k) / 3 / (headSize(a).length * s.line || 1),
        );
  function arrowShapes(a, s, k) {
    const f = scaleOf(a);
    if (f !== 1) s = { ...s, line: s.line * f, bold: s.bold * f, bond: s.bond * f };
    const size = headSize(a),
      fit = headFit(a, s, k);
    const hw = s.line / 2,
      H = size.length * s.line * fit,
      C = size.centre * s.line * fit,
      W = size.width * s.line * fit;
    const out = [];
    const bar = (p, q, w = hw) => {
      const u2 = unit(sub(q, p)),
        n2 = perp(u2);
      out.push([add(p, mul(n2, w)), add(q, mul(n2, w)), add(q, mul(n2, -w)), add(p, mul(n2, -w))]);
    };
    const cut = (pts, trim) => {
      const path2 = [...pts];
      for (let left = trim; left > 0 && path2.length > 1;) {
        const [p, q] = [path2[path2.length - 2], path2[path2.length - 1]],
          d = len(sub(q, p));
        if (d > left) {
          path2[path2.length - 1] = add(q, mul(unit(sub(p, q)), left));
          break;
        }
        left -= d;
        path2.pop();
      }
      return path2;
    };
    const line = (pts, trim) => {
      const path2 = cut(pts, trim);
      if (a.style === 'doubled') {
        const g = 0.05 * s.bond;
        for (const side of [-1, 1]) {
          const o = offsetPath(path2, side * g);
          for (let i = 0; i + 1 < o.length; i++) if (len(sub(o[i + 1], o[i])) > 1e-9) bar(o[i], o[i + 1]);
        }
        return;
      }
      if (a.style === 'dashed' || a.kind === 'cut')
        return dashes(path2, 0.15 * s.bond, 0.1 * s.bond).forEach(([p, q]) => bar(p, q));
      if (a.style === 'wavy') {
        const wave = waveAlong(path2, 0.06 * s.bond, 0.2 * s.bond);
        for (let i = 0; i + 1 < wave.length; i++) bar(wave[i], wave[i + 1]);
        return;
      }
      for (let i = 0; i + 1 < path2.length; i++)
        if (len(sub(path2[i + 1], path2[i])) > 1e-9) bar(path2[i], path2[i + 1], a.style === 'bold' ? s.bold / 2 : hw);
    };
    const shape = a.head ?? 'solid';
    const head = (pts, half) => {
      const T2 = pts[pts.length - 1],
        back = cut(pts, H).pop(),
        u2 = unit(sub(T2, back)),
        n2 = perp(u2);
      const base = add(T2, mul(u2, -H)),
        notch = add(T2, mul(u2, -C));
      const barbs = half ? [half === 'left' ? -1 : 1] : [1, -1];
      if (shape === 'angled') {
        for (const side of barbs) bar(T2, add(base, mul(n2, side * W)));
        return;
      }
      if (shape === 'hollow') {
        for (const side of barbs) {
          bar(T2, add(base, mul(n2, side * W)));
          bar(add(base, mul(n2, side * W)), half ? base : base);
        }
        if (!half) bar(add(base, mul(n2, W)), add(base, mul(n2, -W)));
        return;
      }
      if (!half) out.push([T2, add(base, mul(n2, -W)), notch, add(base, mul(n2, W))]);
      else if (half === 'left') out.push([T2, add(base, mul(n2, -W)), add(notch, mul(n2, -hw))]);
      else out.push([T2, add(notch, mul(n2, hw)), add(base, mul(n2, W))]);
    };
    const takes = h => (h === 'none' ? 0 : shape === 'angled' ? hw : shape === 'hollow' ? H : h === 'full' ? C : 0);
    const path = arrowPath(a, k),
      [S, T] = [path[0], path[path.length - 1]];
    const u = len(sub(T, S)) > 1e-9 ? unit(sub(T, S)) : [1, 0],
      n = perp(u);
    if (takesHeads(a)) {
      const { start, end } = headsOf(a),
        reversed = [...path].reverse();
      line(cut(cut(path, takes(end)).reverse(), takes(start)).reverse(), 0);
      if (end !== 'none') head(path, end === 'full' ? void 0 : end);
      if (start !== 'none') head(reversed, start === 'full' ? void 0 : start);
      const m = a.bend ? path[Math.floor(path.length / 2)] : mul(add(S, T), 0.5),
        d = 2 * W,
        at = (p, x, y) => add(add(p, mul(u, x * d)), mul(n, y * d));
      if (a.kind === 'nogo') {
        bar(at(m, 1, 1), at(m, -1, -1));
        bar(at(m, -1, 1), at(m, 1, -1));
      }
      if (a.kind === 'hash') {
        bar(at(m, 1, -1), at(m, 0, 1));
        bar(at(m, 0, -1), at(m, -1, 1));
      }
      if (a.kind === 'dipole') {
        const b = add(S, mul(u, C));
        bar(add(b, mul(n, -W)), add(b, mul(n, W)));
      }
      return out;
    }
    switch (a.kind) {
      case 'cut':
        line(path, 0);
        break;
      case 'equilibrium': {
        const g = 0.11 * s.bond,
          along = q => q.slice(1).reduce((sum, p, i) => sum + len(sub(p, q[i])), 0),
          whole = along(path),
          r = a.ratio ?? 1;
        const ahead = r < 1 ? whole * r : whole,
          back = r > 1 ? (a.bend ? whole / r : C + (whole - C) / r) : whole;
        const middle = (q, f2) => {
          const t = ((1 - f2) / 2) * along(q);
          return cut(cut(q, t).reverse(), t).reverse();
        };
        const top = middle(offsetPath(path, -g), ahead / (whole || 1)),
          bottom = middle(offsetPath(path, g), back / (whole || 1)).reverse();
        line(top, 0);
        head(top, 'left');
        line(bottom, 0);
        head(bottom, 'left');
        break;
      }
      case 'block': {
        const o = blockOutline({ ...a, scale: void 0 }, s, k);
        o.forEach((p, i) => {
          const q = o[(i + 1) % o.length],
            e = unit(sub(q, p));
          bar(add(p, mul(e, -hw)), add(q, mul(e, hw)));
        });
        break;
      }
      case 'retro': {
        const g = 0.09 * s.bond,
          tip = add(T, mul(u, -2 * g)),
          back = add(T, mul(u, -(H + 2 * g)));
        for (const side of [-1, 1]) {
          bar(add(S, mul(n, side * g)), add(tip, mul(n, side * g)));
          bar(T, add(back, mul(n, side * (W + 2 * g))));
        }
        break;
      }
    }
    return out;
  }
  function blockOutline(a, s, k) {
    if (scaleOf(a) !== 1) s = { ...s, line: s.line * scaleOf(a) };
    const S = [a.from[0] * k, -a.from[1] * k],
      T = [a.to[0] * k, -a.to[1] * k];
    if (len(sub(T, S)) < 1e-9) return [];
    const u = unit(sub(T, S)),
      n = perp(u),
      size = headSize(a),
      fit = headFit(a, s, k);
    const H = size.length * s.line * fit,
      C = size.centre * s.line * fit,
      o = ((a.shaft ?? size.length) * s.line) / 2;
    const t = C > 0 ? Math.min(1, Math.max(0, 1 - o / C)) : 1,
      back = H - t * (H - C);
    const at = (along, across) => add(add(T, mul(u, -along)), mul(n, across));
    return [add(S, mul(n, o)), at(back, o), at(H, C), T, at(H, -C), at(back, -o), add(S, mul(n, -o))];
  }
  function offsetPath(path, d) {
    return path.map((p, i) => {
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(path.length - 1, i + 1)],
        t = sub(b, a);
      return len(t) < 1e-9 ? p : add(p, mul(perp(unit(t)), d));
    });
  }
  function shapePaths(sh, k, bond = k) {
    const upright = uprightPaths(sh, k, bond * scaleOf(sh));
    if (!sh.angle || !turns(sh)) return upright;
    const r = (sh.angle * Math.PI) / 180,
      cs = Math.cos(r),
      sn = Math.sin(r),
      c = middleOf(sh),
      cx = c[0] * k,
      cy = -c[1] * k;
    return upright.map(path =>
      path.map(([x, y]) => [cx + (x - cx) * cs + (y - cy) * sn, cy - (x - cx) * sn + (y - cy) * cs]),
    );
  }
  function uprightPaths(sh, k, bond) {
    const x0 = Math.min(sh.from[0], sh.to[0]) * k,
      x1 = Math.max(sh.from[0], sh.to[0]) * k;
    const y0 = -Math.max(sh.from[1], sh.to[1]) * k,
      y1 = -Math.min(sh.from[1], sh.to[1]) * k;
    const w = x1 - x0,
      h = y1 - y0,
      arc = (c, r, a0, a1, n = 12) =>
        Array.from({ length: n + 1 }, (_, i) => [
          c[0] + r[0] * Math.cos(a0 + ((a1 - a0) * i) / n),
          c[1] + r[1] * Math.sin(a0 + ((a1 - a0) * i) / n),
        ]);
    switch (sh.kind) {
      case 'oval':
        return [arc([(x0 + x1) / 2, (y0 + y1) / 2], [w / 2, h / 2], 0, 2 * Math.PI, 72)];
      case 'rounded': {
        const r = Math.min((sh.radius ?? 0.3) * bond, w / 2, h / 2);
        return [
          [
            ...arc([x1 - r, y0 + r], [r, r], -Math.PI / 2, 0),
            ...arc([x1 - r, y1 - r], [r, r], 0, Math.PI / 2),
            ...arc([x0 + r, y1 - r], [r, r], Math.PI / 2, Math.PI),
            ...arc([x0 + r, y0 + r], [r, r], Math.PI, 1.5 * Math.PI),
            [x1 - r, y0],
          ],
        ];
      }
      case 'brackets': {
        const t = Math.min(0.25 * bond, w / 3);
        return sides(
          sh,
          [
            [x0 + t, y0],
            [x0, y0],
            [x0, y1],
            [x0 + t, y1],
          ],
          [
            [x1 - t, y0],
            [x1, y0],
            [x1, y1],
            [x1 - t, y1],
          ],
        );
      }
      case 'parens': {
        const t = Math.min(0.25 * bond, w / 3),
          R = (t * t + (h / 2) ** 2) / (2 * t),
          half = Math.asin(Math.min(1, h / 2 / R));
        return sides(
          sh,
          arc([x0 + R, (y0 + y1) / 2], [R, R], Math.PI - half, Math.PI + half, 32),
          arc([x1 - R, (y0 + y1) / 2], [R, R], half, -half, 32),
        );
      }
      case 'braces': {
        const t = Math.min(0.25 * bond, w / 3),
          c = Math.min(t / 2, h / 4),
          m = (y0 + y1) / 2;
        const q = (a, ctl, b) =>
          Array.from({ length: 9 }, (_, i) => {
            const u = i / 8,
              v = 1 - u;
            return [v * v * a[0] + 2 * v * u * ctl[0] + u * u * b[0], v * v * a[1] + 2 * v * u * ctl[1] + u * u * b[1]];
          });
        const brace = (x, s) => [
          ...q([x + s * t, y0], [x + (s * t) / 2, y0], [x + (s * t) / 2, y0 + c]),
          ...q([x + (s * t) / 2, m - c], [x + (s * t) / 2, m], [x, m]),
          ...q([x, m], [x + (s * t) / 2, m], [x + (s * t) / 2, m + c]),
          ...q([x + (s * t) / 2, y1 - c], [x + (s * t) / 2, y1], [x + s * t, y1]),
        ];
        return sides(sh, brace(x0, 1), brace(x1, -1));
      }
      default:
        return [
          [
            [x0, y0],
            [x1, y0],
            [x1, y1],
            [x0, y1],
            [x0, y0],
          ],
        ];
    }
  }
  var sides = (sh, left, right) => (sh.side === 'left' ? [left] : sh.side === 'right' ? [right] : [left, right]);
  function dashes(path, on, off) {
    const out = [];
    let drawing = true,
      left = on,
      start = path[0];
    for (let i = 0; i + 1 < path.length; i++) {
      let p = path[i];
      const q = path[i + 1];
      while (len(sub(q, p)) > 1e-9) {
        const step = Math.min(left, len(sub(q, p))),
          r = add(p, mul(unit(sub(q, p)), step));
        p = r;
        left -= step;
        if (left <= 1e-9) {
          if (drawing && start) out.push([start, r]);
          drawing = !drawing;
          left = drawing ? on : off;
          start = drawing ? r : void 0;
        }
      }
    }
    if (drawing && start && len(sub(path[path.length - 1], start)) > 1e-9) out.push([start, path[path.length - 1]]);
    return out;
  }
  function waveAlong(path, amplitude, wavelength) {
    const out = [];
    let travelled = 0;
    for (let i = 0; i + 1 < path.length; i++) {
      const p = path[i],
        q = path[i + 1],
        d = len(sub(q, p));
      if (d < 1e-9) continue;
      const u = unit(sub(q, p)),
        n = perp(u),
        steps = Math.max(1, Math.ceil(d / (wavelength / 12)));
      for (let j = 0; j <= steps; j++) {
        const t = (d * j) / steps,
          along = travelled + t;
        out.push(add(add(p, mul(u, t)), mul(n, amplitude * Math.sin((2 * Math.PI * along) / wavelength))));
      }
      travelled += d;
    }
    return out;
  }
  function orbitalPaths(a, k) {
    const C = [a.from[0] * k, -a.from[1] * k],
      T = [a.to[0] * k, -a.to[1] * k],
      L = len(sub(T, C));
    if (L < 1e-6 || !a.orbital) return [];
    const u = unit(sub(T, C)),
      n = perp(u),
      axis = Math.atan2(u[1], u[0]);
    const at = (t, r) => add(C, [r * Math.cos(t), r * Math.sin(t)]);
    const lobe = (dir, length, narrow = 1) =>
      Array.from({ length: 49 }, (_, i) => {
        const f = -Math.PI / 2 / narrow + (Math.PI / narrow) * (i / 48);
        return at(dir + f, length * Math.cos(f * narrow) ** 2);
      });
    const ellipse = (a1, b1) =>
      Array.from({ length: 64 }, (_, i) => {
        const t = (2 * Math.PI * i) / 64;
        return add(add(C, mul(u, a1 * Math.cos(t))), mul(n, b1 * Math.sin(t)));
      });
    switch (a.orbital.shape) {
      case 's':
        return [{ path: ellipse(L, L), second: false }];
      case 'oval':
        return [{ path: ellipse(L, 0.42 * L), second: false }];
      case 'lobe':
        return [{ path: lobe(axis, L), second: false }];
      case 'hybrid':
        return [
          { path: lobe(axis, L), second: false },
          { path: lobe(axis + Math.PI, 0.38 * L), second: true },
        ];
      case 'p':
        return [
          { path: lobe(axis, L), second: false },
          { path: lobe(axis + Math.PI, L), second: true },
        ];
      case 'd':
        return [0, 1, 2, 3].map(q => ({
          path: lobe(axis + Math.PI / 4 + (q * Math.PI) / 2, L, 2),
          second: q % 2 === 1,
        }));
      case 'dz2': {
        const ring = ellipse(0.24 * L, 0.62 * L),
          hole = ellipse(0.1 * L, 0.32 * L).reverse();
        return [
          { path: [...ring, ring[0], ...hole, hole[0]], second: true },
          { path: lobe(axis, L), second: false },
          { path: lobe(axis + Math.PI, L), second: false },
        ];
      }
    }
  }
  var TLC_ORIGIN = 0.12;
  var TLC_FRONT = 0.1;
  function tlcLayout(sh) {
    const x0 = Math.min(sh.from[0], sh.to[0]),
      x1 = Math.max(sh.from[0], sh.to[0]),
      y0 = Math.min(sh.from[1], sh.to[1]),
      y1 = Math.max(sh.from[1], sh.to[1]);
    const lanes = Math.max(1, sh.tlc?.lanes ?? 1),
      origin = y0 + (y1 - y0) * (sh.tlc?.origin ?? TLC_ORIGIN),
      front = y1 - (y1 - y0) * (sh.tlc?.front ?? TLC_FRONT);
    const lane = k => x0 + ((x1 - x0) * (k + 0.5)) / lanes;
    const width = (x1 - x0) / lanes;
    const f = scaleOf(sh),
      size = x => ({ rx: (x.w ?? Math.min((0.3 * width) / f, 0.34)) * f, ry: (x.h ?? 0.15) * f });
    return { x0, x1, y0, y1, origin, front, lanes, width, lane, size, f, at: rf => origin + (front - origin) * rf };
  }
  function curvePath(c, k) {
    const pts = c.points,
      out = [],
      px = q => [q[0] * k, -q[1] * k];
    if (!pts.length) return out;
    out.push(px(pts[0].at));
    const segments = c.closed && pts.length > 2 ? pts.length : pts.length - 1;
    for (let i = 0; i < segments; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length],
        p0 = px(a.at),
        p1 = px(a.c2 ?? a.at),
        p2 = px(b.c1 ?? b.at),
        p3 = px(b.at);
      if (!a.c2 && !b.c1) {
        out.push(p3);
        continue;
      }
      for (let j = 1; j <= 24; j++) {
        const t = j / 24,
          u = 1 - t;
        out.push([
          u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
        ]);
      }
    }
    return out;
  }
  function ellipsePoints(c, a, b, t0, t1) {
    const n = Math.max(1, Math.ceil(Math.abs(t1 - t0) / (Math.PI / 2) - 1e-9)),
      dt = (t1 - t0) / n,
      k = (4 / 3) * Math.tan(dt / 4);
    const at = t => [c[0] + Math.cos(t) * a[0] + Math.sin(t) * b[0], c[1] + Math.cos(t) * a[1] + Math.sin(t) * b[1]];
    const along = t => [-Math.sin(t) * a[0] + Math.cos(t) * b[0], -Math.sin(t) * a[1] + Math.cos(t) * b[1]];
    return Array.from({ length: n + 1 }, (_, i) => {
      const t = t0 + i * dt,
        p = at(t),
        d = along(t);
      return {
        at: p,
        ...(i > 0 ? { c1: [p[0] - k * d[0], p[1] - k * d[1]] } : {}),
        ...(i < n ? { c2: [p[0] + k * d[0], p[1] + k * d[1]] } : {}),
      };
    });
  }
  return __toCommonJS(geometry_entry_exports);
})();
globalThis.StudioOctetGeometry = StudioOctetGeometry;
if (typeof module !== 'undefined') module.exports = StudioOctetGeometry;
