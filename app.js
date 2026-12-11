'use strict';

/* ---------- complex helpers ---------- */
const c = {
  add: (a, b) => ({ re: a.re + b.re, im: a.im + b.im }),
  sub: (a, b) => ({ re: a.re - b.re, im: a.im - b.im }),
  mul: (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }),
  div: (a, b) => {
    const d = b.re * b.re + b.im * b.im;
    if (d < 1e-300) return { re: 1e300, im: 0 };
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  },
  inv: (a) => c.div({ re: 1, im: 0 }, a),
  scale: (a, k) => ({ re: a.re * k, im: a.im * k }),
  abs: (a) => Math.hypot(a.re, a.im),
  arg: (a) => Math.atan2(a.im, a.re),
  sqrt: (a) => {
    const r = Math.sqrt(Math.hypot(a.re, a.im));
    const t = Math.atan2(a.im, a.re) / 2;
    return { re: r * Math.cos(t), im: r * Math.sin(t) };
  },
  tanh: (a) => {
    const d = Math.cosh(2 * a.re) + Math.cos(2 * a.im);
    if (!isFinite(d) || Math.abs(d) < 1e-12) return { re: a.re >= 0 ? 1 : -1, im: 0 };
    return { re: Math.sinh(2 * a.re) / d, im: Math.sin(2 * a.im) / d };
  },
};

const CZ = { re: 0, im: 0 };
const C1 = { re: 1, im: 0 };

/* ---------- number parsing / formatting ---------- */
function parseNum(raw) {
  if (typeof raw === 'number') return raw;
  let s = String(raw).trim().replace(/[,]/g, '').replace(/[Ω]/g, '').replace(/[µμ]/g, 'u');
  const m = s.match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([pnuµmkKMGT]?)$/);
  if (!m) return NaN;
  const table = { p: 1e-12, n: 1e-9, u: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12, '': 1 };
  const mult = table[m[2]];
  if (mult === undefined) return NaN;
  return parseFloat(m[1]) * mult;
}

const PREFIXES = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];

function fmtNum(v) {
  const a = Math.abs(v);
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  return v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function fmtSI(v, unit = '') {
  if (!isFinite(v)) return '∞';
  if (v === 0) return `0 ${unit}`.trim();
  const a = Math.abs(v);
  let pick = PREFIXES[PREFIXES.length - 1];
  for (const p of PREFIXES) {
    if (a >= p[0]) { pick = p; break; }
  }
  return `${fmtNum(v / pick[0])} ${pick[1]}${unit}`.trim();
}

function fmtFreq(f) {
  return fmtSI(f, 'Hz');
}

function fmtFreqInput(f) {
  if (!(f > 0)) return '';
  const units = [[1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm']];
  for (const [m, u] of units) {
    if (f >= m * 0.999) {
      const v = f / m;
      let s = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
      if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
      return s + u;
    }
  }
  let s = (f / 1e-3).toFixed(2);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s + 'm';
}

function syncFreqInput() {
  const el = document.getElementById('freq-input');
  if (el && el.readOnly) el.value = fmtFreqInput(Math.pow(10, state.fLog));
}

function fmtCompactSI(v, unit = '') {
  if (!isFinite(v)) return '∞';
  if (v === 0) return `0 ${unit}`.trim();
  const a = Math.abs(v);
  let pick = PREFIXES[PREFIXES.length - 1];
  for (const p of PREFIXES) {
    if (a >= p[0]) { pick = p; break; }
  }
  const scaled = v / pick[0];
  const r = Math.abs(scaled);
  const d = r >= 10 ? 0 : r >= 1 ? 1 : 2;
  let num = scaled.toFixed(d);
  if (num.includes('.')) num = num.replace(/0+$/, '').replace(/\.$/, '');
  return `${num} ${pick[1]}${unit}`.trim();
}

/* ---------- element impedance ---------- */
function elementZ(type, p, w) {
  switch (type) {
    case 'R': {
      const r = parseNum(p.R);
      return { re: isFinite(r) ? r : 0, im: 0 };
    }
    case 'C': {
      const cap = parseNum(p.C);
      if (!(cap > 0) || !isFinite(cap)) return { re: 1e300, im: 0 };
      return { re: 0, im: -1 / (w * cap) };
    }
    case 'L': {
      const l = parseNum(p.L);
      return { re: 0, im: w * (isFinite(l) ? Math.max(0, l) : 0) };
    }
    case 'CPE': {
      const q = parseNum(p.Q);
      const nRaw = parseNum(p.n);
      const n = isFinite(nRaw) ? Math.min(1, Math.max(0.05, nRaw)) : 0.85;
      if (!(q > 0) || !isFinite(q)) return { re: 1e300, im: 0 };
      const mag = Math.pow(w, -n) / q;
      const th = (-n * Math.PI) / 2;
      return { re: mag * Math.cos(th), im: mag * Math.sin(th) };
    }
    case 'W': {
      const sig = Math.max(0, parseNum(p.W) || 0);
      if (!sig) return { re: 0, im: 0 };
      const k = sig / Math.sqrt(w);
      return { re: k, im: -k };
    }
    case 'Ws': {
      const rd = Math.max(0, parseNum(p.R) || 0);
      const tau = Math.max(1e-9, parseNum(p.tau) || 1);
      const s = c.sqrt({ re: 0, im: w * tau });
      if (!rd) return { re: 0, im: 0 };
      return c.scale(c.div(c.tanh(s), s), rd);
    }
    default:
      return { re: 1e-9, im: 0 };
  }
}

/* ---------- complex linear solver (Gaussian elimination + partial pivot + equilibration) ---------- */
function solveComplex(A, b) {
  const n = A.length;
  const M = A.map((row, i) => row.concat([b[i]]));

  // Row/column equilibration: without it the wire admittance buries the
  // small reactive admittances and partial pivoting hits a zero pivot.
  const rs = new Array(n).fill(1);
  const cs = new Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = 0; j < n; j++) m = Math.max(m, c.abs(M[i][j]));
    rs[i] = m > 0 ? 1 / m : 1;
  }
  for (let j = 0; j < n; j++) {
    let m = 0;
    for (let i = 0; i < n; i++) m = Math.max(m, c.abs(M[i][j]) * rs[i]);
    cs[j] = m > 0 ? 1 / m : 1;
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) M[i][j] = c.scale(M[i][j], rs[i] * cs[j]);
    M[i][n] = c.scale(M[i][n], rs[i]);
  }

  for (let col = 0; col < n; col++) {
    let maxRow = col;
    let maxVal = c.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = c.abs(M[row][col]);
      if (val > maxVal) { maxVal = val; maxRow = row; }
    }
    if (maxRow !== col) { const tmp = M[col]; M[col] = M[maxRow]; M[maxRow] = tmp; }
    const pivot = M[col][col];
    if (c.abs(pivot) < 1e-14) return null;
    for (let row = col + 1; row < n; row++) {
      const factor = c.div(M[row][col], pivot);
      for (let j = col; j <= n; j++) {
        M[row][j] = c.sub(M[row][j], c.mul(factor, M[col][j]));
      }
    }
  }
  const y = new Array(n);
  for (let row = n - 1; row >= 0; row--) {
    let sum = M[row][n];
    for (let col = row + 1; col < n; col++) {
      sum = c.sub(sum, c.mul(M[row][col], y[col]));
    }
    const d = M[row][row];
    y[row] = c.abs(d) < 1e-14 ? { re: 0, im: 0 } : c.div(sum, d);
  }
  return y.map((v, j) => c.scale(v, cs[j]));
}

/* ---------- cell data model ---------- */
const COLS = 15;
const ROWS = 8;
const WIRE_Y = { re: 1e7, im: 0 };
const ALL_SIDES = ['W', 'E', 'N', 'S'];
const OPP = { W: 'E', E: 'W', N: 'S', S: 'N' };
const SIDE_OFF = { W: [-1, 0], E: [1, 0], N: [0, -1], S: [0, 1] };
const SIDE_SET = { W: true, E: true, N: true, S: true };
const NOTE_COLORS = ['gray', 'orange', 'green', 'blue', 'purple', 'yellow'];
function isNoteColor(v) { return NOTE_COLORS.includes(v); }
function normNoteColor(v) { return isNoteColor(v) ? v : 'yellow'; }

function cellKey(x, y) { return `${x},${y}`; }
function isCellKey(key) { return typeof key === 'string' && /^\d+,\d+$/.test(key); }
function parseCellKey(key) {
  if (!isCellKey(key)) return null;
  const p = key.split(',');
  return { x: +p[0], y: +p[1] };
}
function portNode(x, y, side) { return `cell:${x},${y}:${side}`; }
function centerNode(x, y) { return `cell:${x},${y}:C`; }

let nextId = 1;
let nextRegionId = 1;
function mkComp(type, params, orientation = 'h') {
  return { kind: 'comp', type, name: '', params: { ...params }, orientation: orientation === 'v' ? 'v' : 'h', id: nextId++ };
}
function mkWire() {
  return { kind: 'wire', name: '', id: nextId++ };
}
function mkTerminal(side, label) {
  return { kind: 'terminal', side: SIDE_SET[side] ? side : 'E', label: label || '', id: nextId++ };
}

const COMP_TYPES = {
  R:   { label: 'R',   color: 'orange', params: [['R', 'R']],    defaults: { R: '100' } },
  C:   { label: 'C',   color: 'green',  params: [['C', 'C']],    defaults: { C: '10u' } },
  L:   { label: 'L',   color: 'yellow', params: [['L', 'L']],    defaults: { L: '1m' } },
  CPE: { label: 'CPE', color: 'lime',   params: [['Q', 'Q'], ['n', 'n']], defaults: { Q: '1m', n: '0.85' } },
  W:   { label: 'W',   color: 'purple', params: [['W', 'σ']],    defaults: { W: '40' } },
  Ws:  { label: 'Ws',  color: 'purple', params: [['R', 'Rd'], ['tau', 'τ']], defaults: { R: '200', tau: '1' } },
};

function compSides(block) {
  return block && block.orientation === 'v' ? ['N', 'S'] : ['W', 'E'];
}

function exposedSides(block) {
  if (!block) return [];
  if (block.kind === 'wire') return ALL_SIDES;
  if (block.kind === 'comp') return compSides(block);
  if (block.kind === 'terminal') return [block.side];
  return [];
}

function neighborOf(x, y, side) {
  const off = SIDE_OFF[side];
  return { x: x + off[0], y: y + off[1] };
}

function neighborExposes(x, y, side, cells) {
  const n = neighborOf(x, y, side);
  const block = cells.get(cellKey(n.x, n.y));
  if (!block) return null;
  return exposedSides(block).includes(OPP[side]) ? { x: n.x, y: n.y, block } : null;
}

/* ---------- state ---------- */
function makeSource(ax, ay, aSide, bx, by, bSide) {
  return {
    a: { cell: cellKey(ax, ay), side: aSide, label: '溶液' },
    b: { cell: cellKey(bx, by), side: bSide, label: '電極' },
  };
}

function sourceNode(s) {
  const p = s && parseCellKey(s.cell);
  if (!p || !SIDE_SET[s.side]) return null;
  return portNode(p.x, p.y, s.side);
}

const state = {
  cells: new Map(),
  regions: [],
  selectedRegion: null,
  regionPreview: null,
  noteColor: 'yellow',
  source: makeSource(0, 3, 'E', 10, 3, 'W'),
  preset: 'randles',
  tool: 'select',
  compTool: null,
  selected: null,
  hoverCell: null,
  amp: '10m',
  fLog: 0,
  speedLog: -0.4,
  playing: true,
  sweep: false,
  editingCell: null,
  editingNote: false,
  editingName: false,
  editingRegion: null,
  view: { scale: 1, tx: 0, ty: 0 },
};

let curves = { freqs: [], mags: [], phases: [], nyq: [], refI: 1, refF: 1, globalMaxI: 0 };
let lastSolution = null;

/* ---------- presets (cell layouts) ---------- */
function buildPreset(name) {
  const cells = new Map();
  const put = (x, y, block) => cells.set(cellKey(x, y), block);
  const wire = (x, y) => put(x, y, mkWire());
  const comp = (x, y, type, params, orientation = 'h') => put(x, y, mkComp(type, params, orientation));
  const term = (x, y, side, label) => put(x, y, mkTerminal(side, label));

  switch (name) {
    case 'randles': {
      term(0, 3, 'E', '溶液');
      comp(1, 3, 'R', { R: '100' }, 'h');
      wire(2, 3);
      wire(2, 2);
      comp(3, 2, 'R', { R: '200' }, 'h');
      wire(4, 2);
      wire(5, 2);
      wire(5, 3);
      wire(2, 4);
      comp(3, 4, 'C', { C: '10u' }, 'h');
      wire(4, 4);
      wire(5, 4);
      wire(6, 3); wire(7, 3); wire(8, 3); wire(9, 3);
      term(10, 3, 'W', '電極');
      return { cells, source: makeSource(0, 3, 'E', 10, 3, 'W') };
    }

    case 'randles-w': {
      term(0, 3, 'E', '溶液');
      comp(1, 3, 'R', { R: '100' }, 'h');
      wire(2, 3);
      wire(2, 2);
      comp(3, 2, 'R', { R: '10' }, 'h');
      comp(4, 2, 'W', { W: '40' }, 'h');
      wire(5, 2);
      wire(5, 3);
      wire(2, 4);
      comp(3, 4, 'C', { C: '10u' }, 'h');
      wire(4, 4);
      wire(5, 4);
      wire(6, 3); wire(7, 3); wire(8, 3); wire(9, 3);
      term(10, 3, 'W', '電極');
      return { cells, source: makeSource(0, 3, 'E', 10, 3, 'W') };
    }

    case 'porous': {
      term(0, 3, 'E', '溶液');
      comp(1, 3, 'R', { R: '100' }, 'h');
      wire(2, 3);
      wire(2, 2);
      comp(3, 2, 'R', { R: '10' }, 'h');
      wire(4, 2);
      wire(5, 2);
      wire(5, 3);
      wire(2, 4);
      comp(3, 4, 'CPE', { Q: '1m', n: '0.85' }, 'h');
      wire(4, 4);
      wire(5, 4);
      wire(6, 3); wire(7, 3); wire(8, 3); wire(9, 3);
      term(10, 3, 'W', '電極');
      return { cells, source: makeSource(0, 3, 'E', 10, 3, 'W') };
    }

    case 'ws': {
      term(0, 3, 'E', '溶液');
      comp(1, 3, 'R', { R: '100' }, 'h');
      wire(2, 3);
      wire(2, 2);
      comp(3, 2, 'R', { R: '10' }, 'h');
      comp(4, 2, 'Ws', { R: '200', tau: '1' }, 'h');
      wire(5, 2);
      wire(5, 3);
      wire(2, 4);
      comp(3, 4, 'C', { C: '10u' }, 'h');
      wire(4, 4);
      wire(5, 4);
      wire(6, 3); wire(7, 3); wire(8, 3); wire(9, 3);
      term(10, 3, 'W', '電極');
      return { cells, source: makeSource(0, 3, 'E', 10, 3, 'W') };
    }

    case 'two-tau': {
      term(0, 3, 'E', '溶液');
      comp(1, 3, 'R', { R: '100' }, 'h');
      wire(2, 3);
      wire(2, 2);
      comp(3, 2, 'R', { R: '10' }, 'h');
      wire(4, 2);
      wire(5, 2);
      wire(5, 3);
      wire(2, 4);
      comp(3, 4, 'C', { C: '10u' }, 'h');
      wire(4, 4);
      wire(5, 4);
      wire(6, 3);
      wire(7, 3);
      wire(7, 2);
      comp(8, 2, 'R', { R: '100' }, 'h');
      wire(9, 2);
      wire(10, 2);
      wire(10, 3);
      wire(7, 4);
      comp(8, 4, 'C', { C: '1m' }, 'h');
      wire(9, 4);
      wire(10, 4);
      wire(11, 3); wire(12, 3); wire(13, 3);
      term(14, 3, 'W', '電極');
      return { cells, source: makeSource(0, 3, 'E', 14, 3, 'W') };
    }

    case 'coil': {
      term(0, 3, 'E', '溶液');
      comp(1, 3, 'R', { R: '100' }, 'h');
      wire(2, 3);
      comp(3, 3, 'L', { L: '2m' }, 'h');
      wire(4, 3);
      wire(5, 3);
      wire(5, 2);
      comp(6, 2, 'R', { R: '10' }, 'h');
      wire(7, 2);
      wire(8, 2);
      wire(8, 3);
      wire(5, 4);
      comp(6, 4, 'C', { C: '10u' }, 'h');
      wire(7, 4);
      wire(8, 4);
      wire(9, 3);
      term(10, 3, 'W', '電極');
      return { cells, source: makeSource(0, 3, 'E', 10, 3, 'W') };
    }

    case 'resistor': {
      term(0, 3, 'E', '溶液');
      comp(1, 3, 'R', { R: '100' }, 'h');
      wire(2, 3);
      wire(3, 3);
      term(4, 3, 'W', '電極');
      return { cells, source: makeSource(0, 3, 'E', 4, 3, 'W') };
    }

    default:
      return buildPreset('randles');
  }
}

/* ---------- topology ---------- */
function buildTopology(cells = state.cells) {
  const nodes = new Set();
  const edges = [];

  for (const [key, block] of cells) {
    const p = parseCellKey(key);
    if (!p) continue;
    for (const side of exposedSides(block)) nodes.add(portNode(p.x, p.y, side));
  }

  for (const [key, block] of cells) {
    const p = parseCellKey(key);
    if (!p) continue;
    if (block.kind === 'comp') {
      const sides = compSides(block);
      const n1 = portNode(p.x, p.y, sides[0]);
      const n2 = portNode(p.x, p.y, sides[1]);
      nodes.add(n1); nodes.add(n2);
      edges.push({ key: `comp:${block.id}`, kind: 'comp', block, n1, n2 });
    } else if (block.kind === 'wire') {
      const center = centerNode(p.x, p.y);
      nodes.add(center);
      for (const side of ALL_SIDES) {
        if (!neighborExposes(p.x, p.y, side, cells)) continue;
        const port = portNode(p.x, p.y, side);
        nodes.add(port);
        edges.push({ key: `spoke:${block.id}:${side}`, kind: 'wire', block, n1: port, n2: center, side });
      }
    }
  }

  for (const [key, block] of cells) {
    const p = parseCellKey(key);
    if (!p) continue;
    const sides = exposedSides(block);
    for (const dir of ['E', 'S']) {
      if (!sides.includes(dir)) continue;
      if (!neighborExposes(p.x, p.y, dir, cells)) continue;
      const n = neighborOf(p.x, p.y, dir);
      const n1 = portNode(p.x, p.y, dir);
      const n2 = portNode(n.x, n.y, OPP[dir]);
      nodes.add(n1); nodes.add(n2);
      edges.push({ key: `link:${key}:${dir}`, kind: 'wire', block: null, n1, n2 });
    }
  }

  return { nodes, edges };
}

/* ---------- MNA solver ---------- */
function solveAt(w) {
  const src = state.source;
  if (!src || !src.a || !src.b) return null;
  const E = parseNum(state.amp);
  if (!isFinite(E) || E === 0) return null;

  const gk = sourceNode(src.b);
  const plusNode = sourceNode(src.a);
  if (!gk || !plusNode) return null;

  const topo = buildTopology();
  const adj = new Map();
  for (const e of topo.edges) {
    if (!adj.has(e.n1)) adj.set(e.n1, []);
    if (!adj.has(e.n2)) adj.set(e.n2, []);
    adj.get(e.n1).push(e.n2);
    adj.get(e.n2).push(e.n1);
  }

  const connected = new Set([gk]);
  const queue = [gk];
  let qi = 0;
  while (qi < queue.length) {
    const cur = queue[qi++];
    const nbrs = adj.get(cur);
    if (!nbrs) continue;
    for (const nb of nbrs) {
      if (!connected.has(nb)) {
        connected.add(nb);
        queue.push(nb);
      }
    }
  }

  const edgeCurrents = new Map();
  if (!connected.has(plusNode)) {
    for (const e of topo.edges) edgeCurrents.set(e.key, CZ);
    return {
      Z: { re: 1e12, im: 0 },
      edgeCurrents,
      nodeVoltages: new Map([[gk, CZ]]),
      is: CZ,
      sourceCurrent: CZ,
      maxI: 0,
    };
  }

  const nodeIndex = new Map();
  let idx = 0;
  for (const k of connected) {
    if (k !== gk) nodeIndex.set(k, idx++);
  }
  const N = idx;
  const size = N + 1;

  const A = new Array(size);
  for (let i = 0; i < size; i++) A[i] = new Array(size).fill(null).map(() => ({ re: 0, im: 0 }));
  const rhs = new Array(size).fill(null).map(() => ({ re: 0, im: 0 }));

  function nIdx(node) {
    if (node === gk) return -1;
    const i = nodeIndex.get(node);
    return i === undefined ? -2 : i;
  }

  function addAdmittance(n1, n2, Y) {
    const i1 = nIdx(n1);
    const i2 = nIdx(n2);
    if (i1 >= 0) {
      const o = A[i1][i1];
      A[i1][i1] = { re: o.re + Y.re, im: o.im + Y.im };
      if (i2 >= 0) {
        const o2 = A[i1][i2];
        A[i1][i2] = { re: o2.re - Y.re, im: o2.im - Y.im };
      }
    }
    if (i2 >= 0) {
      const o = A[i2][i2];
      A[i2][i2] = { re: o.re + Y.re, im: o.im + Y.im };
      if (i1 >= 0) {
        const o2 = A[i2][i1];
        A[i2][i1] = { re: o2.re - Y.re, im: o2.im - Y.im };
      }
    }
  }

  const connectedEdges = new Set();
  const edgeY = new Map();
  for (const e of topo.edges) {
    if (!connected.has(e.n1) || !connected.has(e.n2)) continue;
    connectedEdges.add(e.key);
    let Y = WIRE_Y;
    if (e.kind === 'comp') Y = c.inv(elementZ(e.block.type, e.block.params, w));
    edgeY.set(e.key, Y);
    addAdmittance(e.n1, e.n2, Y);
  }

  const aIdx = nIdx(plusNode);
  const bIdx = nIdx(gk);
  if (aIdx >= 0) { const o = A[aIdx][N]; A[aIdx][N] = { re: o.re + 1, im: o.im }; }
  if (bIdx >= 0) { const o = A[bIdx][N]; A[bIdx][N] = { re: o.re - 1, im: o.im }; }
  if (aIdx >= 0) { const o = A[N][aIdx]; A[N][aIdx] = { re: o.re + 1, im: o.im }; }
  if (bIdx >= 0) { const o = A[N][bIdx]; A[N][bIdx] = { re: o.re - 1, im: o.im }; }
  rhs[N] = { re: E, im: 0 };

  const sol = solveComplex(A, rhs);
  if (!sol) return null;

  const nv = new Map();
  nv.set(gk, CZ);
  for (const [k, i] of nodeIndex) nv.set(k, sol[i]);
  const is = sol[N];

  let maxI = 0;
  for (const e of topo.edges) {
    if (!connectedEdges.has(e.key)) {
      edgeCurrents.set(e.key, CZ);
      continue;
    }
    const V1 = nv.get(e.n1) || CZ;
    const V2 = nv.get(e.n2) || CZ;
    const Y = edgeY.get(e.key) || WIRE_Y;
    const I = c.mul(c.sub(V1, V2), Y);
    const ai = c.abs(I);
    if (ai > maxI) maxI = ai;
    edgeCurrents.set(e.key, I);
  }

  const sourceCurrent = c.scale(is, -1);
  const Iac = c.abs(is);
  const Z = Iac > 1e-18 ? c.div({ re: E, im: 0 }, sourceCurrent) : { re: 1e12, im: 0 };
  if (!isFinite(Z.re) || !isFinite(Z.im)) { Z.re = 1e12; Z.im = 0; }

  return { Z, edgeCurrents, nodeVoltages: nv, is, sourceCurrent, maxI };
}

function computeCurves() {
  curves = { freqs: [], mags: [], phases: [], nyq: [], refI: 0, refF: 0, globalMaxI: 0 };
  const n = 100;
  let globalMaxI = 0;
  for (let i = 0; i < n; i++) {
    const f = Math.pow(10, -3 + (9 * i) / (n - 1));
    const w = 2 * Math.PI * f;
    const sol = solveAt(w);
    if (!sol) {
      curves.freqs.push(f);
      curves.mags.push(Math.log10(1e12));
      curves.phases.push(0);
      curves.nyq.push({ re: 1e12, im: 0 });
      continue;
    }
    curves.freqs.push(f);
    curves.mags.push(Math.log10(Math.max(c.abs(sol.Z), 1e-12)));
    curves.phases.push((c.arg(sol.Z) * 180) / Math.PI);
    curves.nyq.push({ re: sol.Z.re, im: -sol.Z.im });
    if (sol.maxI > globalMaxI) globalMaxI = sol.maxI;
    const mag = c.abs(sol.Z);
    if (mag > 1e-12 && 1 / mag > curves.refI) {
      curves.refI = 1 / mag;
      curves.refF = f;
    }
  }
  if (!(curves.refI > 0)) curves.refI = 1;
  curves.globalMaxI = globalMaxI > 0 ? globalMaxI : 1;
}

/* ---------- canvas colours ---------- */
let colors = {};
function readColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, f) => cs.getPropertyValue(n).trim() || f;
  colors = {
    surface: v('--color-neutral-white', '#fff'),
    plate: v('--color-neutral-solid-gray-100', '#e8e8e8'),
    ink: v('--color-neutral-solid-gray-900', '#1a1a1a'),
    dim: v('--color-neutral-solid-gray-700', '#4d4d4d'),
    faint: v('--color-neutral-solid-gray-400', '#999'),
    line: v('--color-neutral-solid-gray-200', '#ccc'),
    lineStrong: v('--color-neutral-solid-gray-420', '#949494'),
    gray300: v('--color-neutral-solid-gray-300', '#b3b3b3'),
    gray400: v('--color-neutral-solid-gray-400', '#999'),
    gray500: v('--color-neutral-solid-gray-500', '#7a7a7a'),
    gray600: v('--color-neutral-solid-gray-600', '#767676'),
    blue: v('--color-primitive-blue-700', '#264af4'),
    blueSoft: v('--color-primitive-blue-50', '#e8f1fe'),
    cyan: v('--color-primitive-cyan-600', '#00a3bf'),
    cyanSoft: v('--color-primitive-cyan-50', '#e9f7f9'),
    orange: v('--color-primitive-orange-700', '#e25100'),
    orangeSoft: v('--color-primitive-orange-50', '#ffeee2'),
    yellow: v('--color-primitive-yellow-700', '#876100'),
    yellowSoft: v('--color-primitive-yellow-50', '#fff7d6'),
    lime: v('--color-primitive-lime-700', '#3e7f00'),
    limeSoft: v('--color-primitive-lime-50', '#f0fbe0'),
    purple: v('--color-primitive-purple-700', '#7c3aed'),
    purpleSoft: v('--color-primitive-purple-50', '#f1eafa'),
    green: v('--color-primitive-green-700', '#1d8b56'),
    graySoft: v('--color-neutral-solid-gray-200', '#cccccc'),
    grayBorder: v('--color-neutral-solid-gray-600', '#767676'),
    orange100: v('--color-primitive-orange-100', '#ffdfca'),
    orangeBorder: v('--color-primitive-orange-700', '#e25100'),
    green100: v('--color-primitive-green-100', '#c2e5d1'),
    greenBorder: v('--color-primitive-green-700', '#1d8b56'),
    blue100: v('--color-primitive-blue-100', '#d9e6ff'),
    purple100: v('--color-primitive-purple-100', '#ecddff'),
    purpleBorder: v('--color-primitive-purple-700', '#6f23d0'),
    yellow100: v('--color-primitive-yellow-100', '#fff0b3'),
    yellowBorder: v('--color-primitive-yellow-700', '#b78f00'),
    greenSoft: v('--color-primitive-green-50', '#e6f5ec'),
    red: v('--color-primitive-red-600', '#fe3939'),
    amber: v('--color-primitive-orange-500', '#ff7628'),
    amberSoft: v('--color-primitive-orange-50', '#ffeee2'),
    ring: v('--color-primitive-yellow-300', '#ffd43d'),
  };
}

function typeColor(type) {
  const t = COMP_TYPES[type];
  return (t && colors[t.color]) || colors.dim;
}

function notePalette(color) {
  switch (normNoteColor(color)) {
    case 'orange': return { fill: colors.orangeSoft, border: colors.orangeBorder };
    case 'green': return { fill: colors.green100, border: colors.greenBorder };
    case 'blue': return { fill: colors.blue100, border: colors.blue };
    case 'purple': return { fill: colors.purple100, border: colors.purpleBorder };
    case 'yellow': return { fill: colors.yellow100, border: colors.yellowBorder };
    default: return { fill: colors.graySoft, border: colors.grayBorder };
  }
}

function typeSoft(type) {
  switch (type) {
    case 'R': return colors.orangeSoft;
    case 'C': return colors.greenSoft;
    case 'L': return colors.yellowSoft;
    case 'CPE': return colors.limeSoft;
    case 'W':
    case 'Ws': return colors.purpleSoft;
    default: return colors.plate;
  }
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function linePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
}

/* ---------- current -> width ---------- */
const W_MIN = 1.4;
const W_MAX = 6.0;
const W_DECADES = 2.0;

function absT(amp, refI) {
  if (!(amp > 0) || !(refI > 0)) return 0;
  const t = (Math.log10(amp / refI) + W_DECADES) / W_DECADES;
  return Math.max(0, Math.min(1, t));
}

function flowWidth(amp, refI) {
  return W_MIN + (W_MAX - W_MIN) * absT(amp, refI);
}

function flowLine(ctx, pts, phasor, dctx, opts = {}) {
  if (pts.length < 2) return;
  const amp = c.abs(phasor);
  const t = absT(amp, dctx.refI);
  const width = W_MIN + (W_MAX - W_MIN) * t;
  const period = dctx.period;
  const overlayAlpha = opts.overlayAlpha ?? 1;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  ctx.strokeStyle = colors.dim;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 1.5;
  linePath(ctx, pts);
  ctx.globalAlpha = 1;

  if (t <= 0.02) return;

  if (width > 1.9) {
    ctx.globalAlpha = overlayAlpha * 0.35;
    ctx.strokeStyle = colors.blueSoft;
    ctx.lineWidth = width + 1.5;
    linePath(ctx, pts);

    ctx.globalAlpha = (0.4 + 0.45 * t) * overlayAlpha;
    ctx.strokeStyle = colors.blue;
    ctx.lineWidth = width;
    linePath(ctx, pts);
    ctx.globalAlpha = 1;
  }

  if (width < 2.4) return;

  const amp2 = period * 0.55 * Math.pow(t, 0.85);
  const base = -amp2 * Math.sin(dctx.theta + c.arg(phasor));
  const dash = period * 0.16;
  ctx.strokeStyle = colors.surface;
  ctx.globalAlpha = 0.85 * overlayAlpha;
  ctx.lineWidth = Math.max(0.6, width * 0.18);
  ctx.setLineDash([dash, period - dash]);
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.lineDashOffset = base - acc;
    ctx.stroke();
    acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/* ---------- grid layout ---------- */
const LEGEND_W = 168;

let gridLayout = { ox: 0, oy: 0, S: 30, minX: 0, maxX: 10, minY: 2, maxY: 4 };

function computeGridLayout(W, H) {
  const narrow = W < 620;
  const padX = narrow ? 14 : 24;
  const padY = 24;
  const availW = narrow ? W - padX * 2 : W - padX * 2 - LEGEND_W - 8;
  const availH = H - padY * 2;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let has = false;
  for (const key of state.cells.keys()) {
    const p = parseCellKey(key);
    if (!p) continue;
    if (!has) { minX = maxX = p.x; minY = maxY = p.y; has = true; continue; }
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  if (!has) { minX = 0; maxX = 10; minY = 2; maxY = 4; }

  const bw = (maxX - minX + 1) + 2;
  const bh = (maxY - minY + 1) + 2;
  const S = Math.max(20, Math.min(78, Math.min(availW / bw, availH / bh)));
  const ox = padX + (availW - bw * S) / 2 - (minX - 1) * S;
  const oy = padY + (availH - bh * S) / 2 - (minY - 1) * S;
  gridLayout = { ox, oy, S, minX, maxX, minY, maxY };
  return gridLayout;
}

function cellCenter(x, y) {
  const S = gridLayout.S;
  return { px: gridLayout.ox + (x + 0.5) * S, py: gridLayout.oy + (y + 0.5) * S };
}

function cellRect(x, y) {
  const S = gridLayout.S;
  return { x: gridLayout.ox + x * S, y: gridLayout.oy + y * S, w: S, h: S };
}

function blockRect(x, y) {
  const S = gridLayout.S;
  const size = Math.max(24, S - 8);
  const ct = cellCenter(x, y);
  return { x: ct.px - size / 2, y: ct.py - size / 2, w: size, h: size };
}

function portPoint(x, y, side) {
  const S = gridLayout.S;
  const cx = gridLayout.ox + (x + 0.5) * S;
  const cy = gridLayout.oy + (y + 0.5) * S;
  switch (side) {
    case 'W': return { px: gridLayout.ox + x * S, py: cy };
    case 'E': return { px: gridLayout.ox + (x + 1) * S, py: cy };
    case 'N': return { px: cx, py: gridLayout.oy + y * S };
    case 'S': return { px: cx, py: gridLayout.oy + (y + 1) * S };
    default: return { px: cx, py: cy };
  }
}

function worldHitCell(wx, wy) {
  const S = gridLayout.S;
  const x = Math.floor((wx - gridLayout.ox) / S);
  const y = Math.floor((wy - gridLayout.oy) / S);
  if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return null;
  return cellKey(x, y);
}

function hitTestCell(mx, my) {
  const v = state.view;
  return worldHitCell((mx - v.tx) / v.scale, (my - v.ty) / v.scale);
}

function screenToCell(mx, my) {
  return hitTestCell(mx, my);
}

/* ---------- view transform (zoom / pan) ---------- */
const MIN_SCALE = 0.5;
const MAX_SCALE = 4.0;

function clampScale(s) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

function canvasSize() {
  const cv = canvas.circuit;
  return {
    w: cv && cv.clientWidth ? cv.clientWidth : 1,
    h: cv && cv.clientHeight ? cv.clientHeight : 1,
  };
}

function applyView(scale, tx, ty) {
  state.view.scale = clampScale(scale);
  state.view.tx = tx;
  state.view.ty = ty;
  updateCellEditorPosition();
}

function getView() {
  return { scale: state.view.scale, tx: state.view.tx, ty: state.view.ty };
}

function fitView() {
  applyView(1, 0, 0);
  return getView();
}

function panBy(dx, dy) {
  applyView(state.view.scale, state.view.tx + dx, state.view.ty + dy);
  return getView();
}

function zoomAt(factor, ax, ay) {
  const v = state.view;
  const next = clampScale(v.scale * factor);
  const k = next / v.scale;
  const nx = ax - (ax - v.tx) * k;
  const ny = ay - (ay - v.ty) * k;
  applyView(next, nx, ny);
  return getView();
}

function setZoom(scale, ax, ay) {
  const size = canvasSize();
  const anchorX = isFinite(ax) ? ax : size.w / 2;
  const anchorY = isFinite(ay) ? ay : size.h / 2;
  const target = clampScale(scale);
  return zoomAt(target / state.view.scale, anchorX, anchorY);
}

/* ---------- component drawing ---------- */
function drawGlyph(ctx, type, cx, cy, col) {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  switch (type) {
    case 'R': {
      const half = 17;
      const step = (half * 2) / 6;
      ctx.moveTo(cx - half, cy);
      for (let i = 0; i < 6; i++) {
        ctx.lineTo(cx - half + step * (i + 0.5), cy + (i % 2 === 0 ? -7 : 7));
      }
      ctx.lineTo(cx + half, cy);
      break;
    }
    case 'C': {
      ctx.moveTo(cx - 18, cy);
      ctx.lineTo(cx - 4, cy);
      ctx.moveTo(cx - 4, cy - 11);
      ctx.lineTo(cx - 4, cy + 11);
      ctx.moveTo(cx + 4, cy - 11);
      ctx.lineTo(cx + 4, cy + 11);
      ctx.moveTo(cx + 4, cy);
      ctx.lineTo(cx + 18, cy);
      break;
    }
    case 'L': {
      const r = 4.6;
      const start = cx - 3 * r;
      ctx.moveTo(cx - 18, cy);
      ctx.lineTo(start, cy);
      for (let i = 0; i < 3; i++) {
        ctx.arc(start + r + i * 2 * r, cy, r, Math.PI, 0, false);
      }
      ctx.lineTo(cx + 18, cy);
      break;
    }
    case 'CPE': {
      ctx.moveTo(cx - 18, cy);
      ctx.lineTo(cx - 5, cy);
      ctx.moveTo(cx - 5, cy - 11);
      ctx.lineTo(cx - 5, cy + 11);
      ctx.moveTo(cx + 5, cy - 11);
      ctx.lineTo(cx + 5, cy + 11);
      ctx.moveTo(cx + 5, cy);
      ctx.lineTo(cx + 18, cy);
      break;
    }
    case 'W': {
      ctx.moveTo(cx - 17, cy + 9);
      ctx.lineTo(cx + 17, cy - 9);
      break;
    }
    case 'Ws': {
      ctx.moveTo(cx - 19, cy + 9);
      ctx.lineTo(cx + 11, cy - 9);
      ctx.moveTo(cx + 15, cy - 11);
      ctx.lineTo(cx + 15, cy + 11);
      break;
    }
    default: break;
  }
  ctx.stroke();
  ctx.restore();
}

function drawElemBody(ctx, x, y, w, h, block, selected, hideValue) {
  const type = block.type;
  const col = typeColor(type);
  const soft = typeSoft(type);
  const radius = 8;

  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.fillStyle = soft;
  ctx.fill();
  ctx.restore();

  roundRect(ctx, x, y, w, h, radius);
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (selected) {
    roundRect(ctx, x - 4, y - 4, w + 8, h + 8, 12);
    ctx.strokeStyle = colors.ring;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const t = COMP_TYPES[type];
  const fs = Math.max(9, Math.min(12, w * 0.22));
  const labelText = (typeof block.name === 'string' && block.name.trim()) ? block.name.trim() : t.label;

  ctx.save();
  roundRect(ctx, x, y, w, h, radius);
  ctx.clip();

  const vertical = block.orientation === 'v';
  const twoParam = t.params.length > 1;

  // Unified layout for both orientations: name top-left, value bottom-centre, glyph centred.
  if (!hideValue) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = colors.ink;
    ctx.font = `700 ${twoParam ? Math.max(7, Math.min(8.5, w * 0.16)) : Math.max(8, Math.min(9.5, w * 0.16))}px ui-monospace, monospace`;
    ctx.fillText(compactParamText(block), x + w / 2, y + h - 4, w - 10);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = col;
  ctx.font = `800 ${Math.max(7.5, Math.min(9.5, w * 0.19))}px ui-monospace, monospace`;
  ctx.fillText(labelText, x + 6, y + 10, w - 12);
  ctx.restore();

  const cx = x + w / 2;
  const cy = y + h * (vertical ? 0.5 : (twoParam ? 0.54 : 0.56));
  let gs = Math.max(0.55, Math.min(1.15, w / 74));
  if (vertical) gs *= 0.65;
  ctx.save();
  ctx.translate(cx, cy);
  if (vertical) ctx.rotate(Math.PI / 2);
  ctx.scale(gs, gs);
  drawGlyph(ctx, type, 0, 0, col);
  ctx.restore();
}

function paramText(block, k) {
  const raw = block.params[k];
  const num = parseNum(raw);
  if (!isFinite(num)) return raw;
  if (k === 'n') return `n${raw}`;
  if (k === 'tau') return `${raw}s`;
  if (k === 'E') return fmtSI(num, 'V');
  const unit = k === 'R' ? 'Ω' : k === 'C' ? 'F' : k === 'L' ? 'H' : '';
  return fmtSI(num, unit);
}

function compactParamText(block) {
  const t = COMP_TYPES[block.type];
  if (block.type === 'CPE') {
    const q = parseNum(block.params.Q);
    const n = block.params.n;
    const qs = isFinite(q) ? fmtCompactSI(q, '') : block.params.Q;
    return `${qs} n${n}`;
  }
  const k = t.params[0][0];
  const raw = block.params[k];
  const num = parseNum(raw);
  if (!isFinite(num)) return raw;
  const unit = k === 'R' ? 'Ω' : k === 'C' ? 'F' : k === 'L' ? 'H' : k === 'E' ? 'V' : '';
  return fmtCompactSI(num, unit);
}

function regionBounds(r) {
  const a = cellRect(r.x, r.y);
  const b = cellRect(r.x + Math.max(1, r.w) - 1, r.y + Math.max(1, r.h) - 1);
  return { x: a.x, y: a.y, w: b.x + b.w - a.x, h: b.y + b.h - a.y };
}

function cellInRegion(r, key) {
  const p = parseCellKey(key);
  return !!p && p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
}

function regionAtKey(key) {
  for (let i = state.regions.length - 1; i >= 0; i--) {
    if (cellInRegion(state.regions[i], key)) return state.regions[i];
  }
  return null;
}

function regionAt(x, y) {
  for (let i = state.regions.length - 1; i >= 0; i--) {
    const r = state.regions[i];
    if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return r;
  }
  return null;
}

function drawOneRegion(ctx, r, selected, preview) {
  const b = regionBounds(r);
  const pal = notePalette(r.color);
  if (b.w <= 0 || b.h <= 0) return;
  ctx.save();
  ctx.globalAlpha = preview ? 0.24 : 0.42;
  ctx.fillStyle = pal.fill;
  ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.globalAlpha = 1;
  if (preview || selected) {
    ctx.strokeStyle = selected ? colors.ring : pal.border;
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
    ctx.setLineDash([]);
  }
  const text = typeof r.text === 'string' ? r.text : '';
  if (text) {
    const size = Math.max(9, Math.min(22, Math.min(b.w, b.h) * 0.3));
    ctx.font = `700 ${size}px system-ui, sans-serif`;
    ctx.fillStyle = colors.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(text, b.x + b.w / 2, b.y + 5, Math.max(0, b.w - 10));
  }
  ctx.restore();
}

function drawRegions(ctx) {
  for (const r of state.regions) drawOneRegion(ctx, r, state.selectedRegion === r.id, false);
  if (state.regionPreview) drawOneRegion(ctx, state.regionPreview, false, true);
}

function drawCompCell(ctx, x, y, block, I, selected, dctx) {
  const sides = compSides(block);
  const p1 = portPoint(x, y, sides[0]);
  const p2 = portPoint(x, y, sides[1]);
  flowLine(ctx, [[p1.px, p1.py], [p2.px, p2.py]], I, dctx);

  const r = blockRect(x, y);
  drawElemBody(ctx, r.x, r.y, r.w, r.h, block, selected, state.editingCell === cellKey(x, y));

  ctx.fillStyle = colors.ink;
  for (const p of [p1, p2]) {
    ctx.beginPath();
    ctx.arc(p.px, p.py, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  return r;
}

function drawWireCell(ctx, x, y, block, edgeCurrents, selected, dctx) {
  const r = blockRect(x, y);
  roundRect(ctx, r.x, r.y, r.w, r.h, 6);
  ctx.fillStyle = colors.plate;
  ctx.fill();
  ctx.strokeStyle = colors.dim;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (selected) {
    roundRect(ctx, r.x - 4, r.y - 4, r.w + 8, r.h + 8, 10);
    ctx.strokeStyle = colors.ring;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const ct = cellCenter(x, y);
  let active = 0;
  for (const side of ALL_SIDES) {
    if (!neighborExposes(x, y, side, state.cells)) continue;
    active++;
    const p = portPoint(x, y, side);
    const I = (edgeCurrents && edgeCurrents.get(`spoke:${block.id}:${side}`)) || CZ;
    flowLine(ctx, [[p.px, p.py], [ct.px, ct.py]], I, dctx, { overlayAlpha: 0.55 });
  }

  if (active >= 3) {
    ctx.fillStyle = colors.ink;
    ctx.beginPath();
    ctx.arc(ct.px, ct.py, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  const name = (typeof block.name === 'string' ? block.name.trim() : '');
  if (name) {
    ctx.save();
    ctx.font = `700 ${Math.max(9, Math.min(12, r.w * 0.2))}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = Math.min(r.w - 8, ctx.measureText(name).width + 8);
    roundRect(ctx, r.x + r.w / 2 - tw / 2, r.y - 7, tw, 14, 4);
    ctx.fillStyle = colors.surface;
    ctx.fill();
    ctx.fillStyle = colors.dim;
    ctx.fillText(name, r.x + r.w / 2, r.y, r.w - 10);
    ctx.restore();
  }
  return r;
}

function drawTerminalCell(ctx, x, y, block) {
  const r = blockRect(x, y);
  roundRect(ctx, r.x, r.y, r.w, r.h, 7);
  ctx.fillStyle = colors.surface;
  ctx.fill();
  ctx.strokeStyle = colors.gray600;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (state.selected === block.id) {
    roundRect(ctx, r.x - 4, r.y - 4, r.w + 8, r.h + 8, 10);
    ctx.strokeStyle = colors.ring;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const ct = cellCenter(x, y);
  const p = portPoint(x, y, block.side);
  let edge;
  switch (block.side) {
    case 'W': edge = { px: r.x, py: ct.py }; break;
    case 'E': edge = { px: r.x + r.w, py: ct.py }; break;
    case 'N': edge = { px: ct.px, py: r.y }; break;
    default: edge = { px: ct.px, py: r.y + r.h }; break;
  }
  ctx.strokeStyle = colors.ink;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(edge.px, edge.py);
  ctx.lineTo(p.px, p.py);
  ctx.stroke();

  const fs = Math.max(10, Math.min(14, r.w * 0.28));
  ctx.fillStyle = colors.ink;
  ctx.font = `700 ${fs}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(block.label || '', ct.px, ct.py, r.w - 8);

  ctx.fillStyle = colors.ink;
  ctx.beginPath();
  ctx.arc(p.px, p.py, 3.2, 0, Math.PI * 2);
  ctx.fill();
  return r;
}

/* ---------- main circuit drawing ---------- */
function drawCircuit(ctx, W, H, view, clock, fDisp, ampV) {
  ctx.clearRect(0, 0, W, H);
  const gl = computeGridLayout(W, H);
  const v = state.view;

  ctx.save();
  ctx.fillStyle = colors.plate;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  ctx.save();
  ctx.translate(v.tx, v.ty);
  ctx.scale(v.scale, v.scale);
  drawBoard(ctx, gl);
  drawRegions(ctx);

  const sol = view;
  const refI = curves.globalMaxI > 0 ? curves.globalMaxI : 1;
  const period = 22;
  const dctx = { refI, period, theta: clock * fDisp * Math.PI * 2, ampV };
  const edgeCurrents = sol ? sol.edgeCurrents : null;

  const hitRects = [];

  for (const [key, block] of state.cells) {
    const p = parseCellKey(key);
    if (!p || block.kind !== 'wire') continue;
    drawWireCell(ctx, p.x, p.y, block, edgeCurrents, state.selected === block.id, dctx);
  }

  for (const [key, block] of state.cells) {
    const p = parseCellKey(key);
    if (!p || block.kind !== 'comp') continue;
    const I = (edgeCurrents && edgeCurrents.get(`comp:${block.id}`)) || CZ;
    const r = drawCompCell(ctx, p.x, p.y, block, I, state.selected === block.id, dctx);
    hitRects.push({ key, x: r.x, y: r.y, w: r.w, h: r.h });
  }

  for (const [key, block] of state.cells) {
    const p = parseCellKey(key);
    if (!p || block.kind !== 'terminal') continue;
    drawTerminalCell(ctx, p.x, p.y, block);
  }

  drawHover(ctx);

  ctx.restore();
  updateCellEditorPosition();

  if (sol && sol.Z) {
    ctx.fillStyle = colors.ink;
    ctx.font = '700 12px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`Z = ${fmtSI(c.abs(sol.Z), 'Ω')} ∠${((c.arg(sol.Z) * 180) / Math.PI).toFixed(1)}°`, 14, 20);
    ctx.fillStyle = colors.dim;
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.fillText(`|I| = ${fmtSI(ampV / Math.max(1e-12, c.abs(sol.Z)), 'A')}  @ ${fmtFreq(Math.pow(10, state.fLog))}`, 14, 37);
  }

  drawScale(ctx, W, H, ampV);
  window._cellHitRects = hitRects;
}

function drawHover(ctx) {
  const key = state.hoverCell;
  if (!key) return;
  const p = parseCellKey(key);
  if (!p) return;
  const cr = cellRect(p.x, p.y);
  const existing = state.cells.get(key);
  const S = gridLayout.S;

  ctx.save();
  if (state.compTool) {
    if (!existing || existing.kind === 'wire') {
      const br = blockRect(p.x, p.y);
      ctx.globalAlpha = 0.32;
      roundRect(ctx, br.x, br.y, br.w, br.h, 10);
      ctx.fillStyle = typeSoft(state.compTool);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = typeColor(state.compTool);
      ctx.lineWidth = 2;
      ctx.stroke();
      // orientation hint (auto from surroundings)
      const orient = autoOrientation(p.x, p.y);
      const sides = orient === 'v' ? ['N', 'S'] : ['W', 'E'];
      const pp1 = portPoint(p.x, p.y, sides[0]);
      const pp2 = portPoint(p.x, p.y, sides[1]);
      ctx.strokeStyle = typeColor(state.compTool);
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(pp1.px, pp1.py);
      ctx.lineTo(pp2.px, pp2.py);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (state.tool === 'wire') {
    if (!existing && !(state.cells.get(key) && state.cells.get(key).kind === 'terminal')) {
      const br = blockRect(p.x, p.y);
      ctx.globalAlpha = 0.4;
      roundRect(ctx, br.x, br.y, br.w, br.h, 6);
      ctx.fillStyle = colors.gray300;
      ctx.fill();
      ctx.strokeStyle = colors.gray500;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  } else if (state.tool === 'note') {
    if (!existing) {
      ctx.globalAlpha = 0.6;
      roundRect(ctx, cr.x + 2, cr.y + 2, cr.w - 4, cr.h - 4, 6);
      ctx.strokeStyle = notePalette(state.noteColor).border;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  } else if (state.tool === 'erase') {
    if ((existing && existing.kind !== 'terminal') || regionAtKey(key)) {
      ctx.globalAlpha = 0.75;
      roundRect(ctx, cr.x + 2, cr.y + 2, cr.w - 4, cr.h - 4, 6);
      ctx.strokeStyle = colors.red;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else if (state.tool === 'select') {
    if (existing && existing.kind !== 'terminal') {
      ctx.globalAlpha = 0.8;
      roundRect(ctx, cr.x + 2, cr.y + 2, cr.w - 4, cr.h - 4, 6);
      ctx.strokeStyle = colors.blue;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.globalAlpha = 0.85;
  roundRect(ctx, cr.x + 1, cr.y + 1, cr.w - 2, cr.h - 2, 4);
  ctx.strokeStyle = colors.ring;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawBoard(ctx, gl) {
  ctx.save();
  const S = gl ? gl.S : 30;
  const ox = gl ? gl.ox : 0;
  const oy = gl ? gl.oy : 0;
  const x0 = gl ? gl.minX - 1 : 0;
  const x1 = gl ? gl.maxX + 2 : COLS;
  const y0 = gl ? gl.minY - 1 : 0;
  const y1 = gl ? gl.maxY + 2 : ROWS;

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox + x0 * S, oy + y0 * S, (x1 - x0) * S, (y1 - y0) * S);
  ctx.clip();
  ctx.lineWidth = 1;
  for (let x = x0; x <= x1; x++) {
    const major = x % 5 === 0;
    ctx.strokeStyle = major ? colors.gray500 : colors.gray400;
    ctx.globalAlpha = major ? 0.24 : 0.14;
    const px = Math.round(ox + x * S) + 0.5;
    ctx.beginPath();
    ctx.moveTo(px, oy + y0 * S);
    ctx.lineTo(px, oy + y1 * S);
    ctx.stroke();
  }
  for (let y = y0; y <= y1; y++) {
    const major = y % 5 === 0;
    ctx.strokeStyle = major ? colors.gray500 : colors.gray400;
    ctx.globalAlpha = major ? 0.24 : 0.14;
    const py = Math.round(oy + y * S) + 0.5;
    ctx.beginPath();
    ctx.moveTo(ox + x0 * S, py);
    ctx.lineTo(ox + x1 * S, py);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.restore();
}

function drawScale(ctx, W, H, ampV) {
  const refA = curves.refI * ampV;
  const levels = [1, 0.1, 0.01, 0.001];
  const narrow = W < 620;
  const legendW = narrow ? 120 : LEGEND_W;
  const lineLen = narrow ? 56 : 88;
  const labelSize = narrow ? 9 : 9.5;
  const x = narrow ? W - legendW : W - 18 - LEGEND_W + 6;
  const y0 = H - 24 - levels.length * 14;
  ctx.save();
  roundRect(ctx, x - 8, y0 - 22, legendW - 4, levels.length * 14 + 30, 8);
  ctx.fillStyle = colors.surface;
  ctx.globalAlpha = 0.86;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = colors.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.lineCap = 'round';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${labelSize}px ui-monospace, monospace`;
  levels.forEach((lv, i) => {
    const t = absT(refA * lv, refA);
    const w = flowWidth(refA * lv, refA);
    const y = y0 + i * 14;
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = colors.dim;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lineLen, y);
    ctx.stroke();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = colors.blueSoft;
    ctx.lineWidth = w + 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lineLen, y);
    ctx.stroke();
    ctx.strokeStyle = colors.blue;
    ctx.globalAlpha = 0.4 + 0.45 * t;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + lineLen, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = colors.dim;
    ctx.textAlign = 'left';
    ctx.fillText(fmtSI(refA * lv, 'A'), x + lineLen + 8, y);
  });
  ctx.fillStyle = colors.faint;
  ctx.textAlign = 'left';
  ctx.fillText('電流スケール', x, y0 - 12);
  ctx.restore();
}

/* ---------- plots ---------- */
function niceTicks(min, max, count) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(v);
  return out;
}

function compactTick(v) {
  return Math.abs(v) >= 10 ? String(Math.round(v)) : v.toFixed(1);
}

function bodeDecadeLabel(d) {
  const labels = ['1m', '10m', '100m', '1', '10', '100', '1k', '10k', '100k', '1M'];
  return labels[d + 3] || fmtFreq(Math.pow(10, d));
}

function drawNyquist(ctx, W, H) {
  const pad = { l: 40, r: 10, t: 10, b: 24 };
  const pts = curves.nyq;
  if (!pts.length) return;
  let minX = Math.min(...pts.map((p) => p.re));
  let maxX = Math.max(...pts.map((p) => p.re));
  let minY = Math.min(...pts.map((p) => p.im));
  let maxY = Math.max(...pts.map((p) => p.im));
  if (maxX - minX < 1e-12) {
    const midX = (minX + maxX) / 2;
    minX = midX - 0.5; maxX = midX + 0.5;
  }
  if (maxY - minY < 1e-12) {
    const midY = (minY + maxY) / 2;
    minY = midY - 0.5; maxY = midY + 0.5;
  }
  const padX = (maxX - minX) * 0.07;
  const padY = (maxY - minY) * 0.09;
  minX -= padX; maxX += padX; minY -= padY; maxY += padY;

  const availW = W - pad.l - pad.r;
  const availH = H - pad.t - pad.b;
  const unit = Math.min(availW / (maxX - minX), availH / (maxY - minY));
  const ox = pad.l + (availW - unit * (maxX - minX)) / 2;
  const oy = pad.t + (availH - unit * (maxY - minY)) / 2;
  const sx = (v) => ox + (v - minX) * unit;
  const sy = (v) => H - pad.b - (availH - unit * (maxY - minY)) / 2 - (v - minY) * unit;

  ctx.strokeStyle = colors.line;
  ctx.fillStyle = colors.faint;
  ctx.lineWidth = 1;
  ctx.font = '9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const t of niceTicks(minX, maxX, 3)) {
    ctx.beginPath();
    ctx.moveTo(sx(t), pad.t);
    ctx.lineTo(sx(t), H - pad.b);
    ctx.stroke();
    ctx.fillText(compactTick(t), sx(t), H - pad.b + 3);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const t of niceTicks(minY, maxY, 3)) {
    ctx.beginPath();
    ctx.moveTo(pad.l, sy(t));
    ctx.lineTo(W - pad.r, sy(t));
    ctx.stroke();
    ctx.fillText(compactTick(t), pad.l - 4, sy(t));
  }
  ctx.fillStyle = colors.dim;
  ctx.font = '700 9px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Z′ (Ω)', pad.l + 2, pad.t + 1);
  ctx.save();
  ctx.translate(10, (pad.t + H - pad.b) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('−Z″ (Ω)', 0, 0);
  ctx.restore();

  ctx.beginPath();
  pts.forEach((p, i) => {
    if (i === 0) ctx.moveTo(sx(p.re), sy(p.im));
    else ctx.lineTo(sx(p.re), sy(p.im));
  });
  ctx.strokeStyle = colors.blue;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = colors.blue;
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(sx(p.re), sy(p.im), 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const f = Math.pow(10, state.fLog);
  const sol = solveAt(2 * Math.PI * f);
  if (sol) {
    const z = sol.Z;
    const mx = sx(z.re);
    const my = sy(-z.im);
    ctx.beginPath();
    ctx.arc(mx, my, 7, 0, Math.PI * 2);
    ctx.fillStyle = colors.surface;
    ctx.fill();
    ctx.strokeStyle = colors.orange;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my, 2.6, 0, Math.PI * 2);
    ctx.fillStyle = colors.orange;
    ctx.fill();
  }
}

function drawBode(ctx, W, H, which) {
  const pad = { l: 40, r: 8, t: 8, b: 20 };
  const isMag = which === 'mag';
  const vals = isMag ? curves.mags : curves.phases;
  if (!vals.length) return;
  const fMin = Math.log10(curves.freqs[0]);
  const fMax = Math.log10(curves.freqs[curves.freqs.length - 1]);
  let vMin, vMax;
  if (isMag) {
    vMin = Math.min(...vals);
    vMax = Math.max(...vals);
    const padv = (vMax - vMin) * 0.12 || 1;
    vMin -= padv;
    vMax += padv;
  } else {
    const pMin = Math.min(...vals);
    const pMax = Math.max(...vals);
    if (pMax - pMin < 20) {
      const mid = (pMin + pMax) / 2;
      vMin = Math.max(-95, mid - 10);
      vMax = Math.min(95, mid + 10);
    } else {
      const padv = (pMax - pMin) * 0.12;
      vMin = Math.max(-95, pMin - padv);
      vMax = Math.min(95, pMax + padv);
    }
  }
  const availW = W - pad.l - pad.r;
  const availH = H - pad.t - pad.b;
  const sx = (lf) => pad.l + ((lf - fMin) / (fMax - fMin)) * availW;
  const sy = (v) => pad.t + (1 - (v - vMin) / (vMax - vMin)) * availH;

  ctx.strokeStyle = colors.line;
  ctx.fillStyle = colors.faint;
  ctx.lineWidth = 1;
  ctx.font = '8.5px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const xStep = W < 260 ? 2 : 1;
  for (let d = Math.ceil(fMin); d <= Math.floor(fMax); d++) {
    ctx.beginPath();
    ctx.moveTo(sx(d), pad.t);
    ctx.lineTo(sx(d), pad.t + availH);
    ctx.stroke();
    if (d % xStep === 0) ctx.fillText(bodeDecadeLabel(d), sx(d), pad.t + availH + 4);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  if (isMag) {
    for (const t of niceTicks(vMin, vMax, 3)) {
      ctx.beginPath();
      ctx.moveTo(pad.l, sy(t));
      ctx.lineTo(pad.l + availW, sy(t));
      ctx.stroke();
      ctx.fillText(fmtSI(Math.pow(10, t)), pad.l - 4, sy(t));
    }

  } else {
    for (const t of niceTicks(vMin, vMax, 3)) {
      ctx.beginPath();
      ctx.moveTo(pad.l, sy(t));
      ctx.lineTo(pad.l + availW, sy(t));
      ctx.stroke();
      ctx.fillText(`${Math.abs(t) >= 10 ? Math.round(t) : t.toFixed(1)}°`, pad.l - 4, sy(t));
    }
  }

  ctx.beginPath();
  vals.forEach((v, i) => {
    const x = sx(Math.log10(curves.freqs[i]));
    const y = sy(v);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = isMag ? colors.blue : colors.green;
  ctx.lineWidth = 2;
  ctx.stroke();

  const x = sx(Math.min(fMax, Math.max(fMin, state.fLog)));
  ctx.strokeStyle = colors.orange;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(x, pad.t);
  ctx.lineTo(x, pad.t + availH);
  ctx.stroke();
  ctx.setLineDash([]);
}

/* ---------- waveform helpers ---------- */
function componentTitle(block) {
  const t = COMP_TYPES[block.type];
  if (!t) return '';
  const label = (typeof block.name === 'string' && block.name.trim()) ? block.name.trim() : t.label;
  const k = t.params[0][0];
  const raw = block.params[k];
  const num = parseNum(raw);
  if (!isFinite(num)) return `${label} ${raw}`;
  const unit = k === 'R' ? 'Ω' : k === 'C' ? 'F' : k === 'L' ? 'H' : '';
  return `${label} ${fmtCompactSI(num, unit)}`;
}

function waveInfo(view) {
  if (state.selected) {
    const found = getBlockById(state.selected);
    if (found && found.block.kind === 'comp') {
      const { key, block } = found;
      const p = parseCellKey(key);
      const sides = compSides(block);
      let V = CZ;
      let I = CZ;
      if (view && p) {
        const a = view.nodeVoltages.get(portNode(p.x, p.y, sides[0])) || CZ;
        const b = view.nodeVoltages.get(portNode(p.x, p.y, sides[1])) || CZ;
        V = c.sub(a, b);
        I = (view.edgeCurrents && view.edgeCurrents.get(`comp:${block.id}`)) || CZ;
      }
      return { V, I, isComp: true, title: componentTitle(block) };
    }
  }
  const E = parseNum(state.amp);
  return {
    V: { re: isFinite(E) ? E : 0, im: 0 },
    I: view && view.sourceCurrent ? view.sourceCurrent : CZ,
    isComp: false,
    title: '電源',
  };
}

function orientationAt(x, y, current) {
  const occ = (side) => {
    const n = neighborOf(x, y, side);
    return state.cells.has(cellKey(n.x, n.y)) ? 1 : 0;
  };
  const n = occ('N');
  const s = occ('S');
  const e = occ('E');
  const w = occ('W');
  if (n && s) return 'v';
  if (e && w) return 'h';
  if (n + s > e + w) return 'v';
  if (e + w > n + s) return 'h';
  if (n + s > 0) return 'v';
  return current === 'v' ? 'v' : 'h';
}

function autoOrientation(x, y) {
  return orientationAt(x, y, 'h');
}

function recomputeOrientations() {
  let changed = false;
  for (const [key, block] of state.cells) {
    if (block.kind !== 'comp') continue;
    const p = parseCellKey(key);
    if (!p) continue;
    const next = orientationAt(p.x, p.y, block.orientation);
    if (next !== block.orientation) {
      block.orientation = next;
      changed = true;
    }
  }
  return changed;
}

function drawWaveLissa(ctx, W, H, view, V, I, isComp) {
  const narrow = W < 180;
  const pad = narrow ? { l: 6, r: 6, t: 26, b: 12 } : { l: 12, r: 12, t: 34, b: 18 };
  const plotW = Math.max(1, W - pad.l - pad.r);
  const plotH = Math.max(1, H - pad.t - pad.b);
  const orange = '#ff7628';
  const green = '#1d8b56';
  const white = '#ffffff';
  const axis = '#8a8a8a';
  const grid = '#666666';

  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 4; i++) {
    const gx = pad.l + (i / 4) * plotW;
    ctx.moveTo(gx, pad.t);
    ctx.lineTo(gx, pad.t + plotH);
    const gy = pad.t + (i / 4) * plotH;
    ctx.moveTo(pad.l, gy);
    ctx.lineTo(pad.l + plotW, gy);
  }
  ctx.stroke();

  const cx = pad.l + plotW / 2;
  const cy = pad.t + plotH / 2;
  const inset = narrow ? 12 : 24;
  const availX = Math.max(1, plotW - inset);
  const availY = Math.max(1, plotH - inset);
  const ampV = c.abs(V);
  const ampI = c.abs(I);
  const phV = c.arg(V);
  const phI = c.arg(I);
  const n = 360;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const th = (2 * Math.PI * i) / n;
    const xv = Math.cos(th + phV);
    const yv = Math.cos(th + phI);
    pts.push([xv, yv]);
  }
  let scale = 1;
  if (ampV > 0 && ampI > 0) {
    let mx = 0;
    let my = 0;
    for (const [xv, yv] of pts) {
      const ax = Math.abs(xv);
      const ay = Math.abs(yv);
      if (ax > mx) mx = ax;
      if (ay > my) my = ay;
    }
    const rx = mx > 0 ? availX / (2 * mx) : availX / 2;
    const ry = my > 0 ? availY / (2 * my) : availY / 2;
    scale = Math.min(rx, ry);
  } else if (ampV > 0 || ampI > 0) {
    scale = Math.min(availX / 2, availY / 2);
  }

  ctx.strokeStyle = axis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.l, cy);
  ctx.lineTo(pad.l + plotW, cy);
  ctx.moveTo(cx, pad.t);
  ctx.lineTo(cx, pad.t + plotH);
  ctx.stroke();

  ctx.strokeStyle = '#9a9a9a';
  ctx.fillStyle = '#9a9a9a';
  ctx.beginPath();
  ctx.moveTo(pad.l + plotW - 1, cy);
  ctx.lineTo(pad.l + plotW - 7, cy - 3);
  ctx.lineTo(pad.l + plotW - 7, cy + 3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx, pad.t + 1);
  ctx.lineTo(cx - 3, pad.t + 7);
  ctx.lineTo(cx + 3, pad.t + 7);
  ctx.closePath();
  ctx.fill();

  ctx.font = narrow ? '700 8.5px ui-monospace, monospace' : '700 9.5px ui-monospace, monospace';
  ctx.fillStyle = axis;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('V', pad.l + plotW - 6, cy - 8);
  ctx.textAlign = 'left';
  ctx.fillText('I', cx + 6, pad.t + 8);

  if (ampV > 0 && ampI > 0) {
    ctx.beginPath();
    pts.forEach(([xv, yv], idx) => {
      const px = cx + xv * scale;
      const py = cy - yv * scale;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = orange;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    const x0 = pts[0][0] * scale + cx;
    const y0 = cy - pts[0][1] * scale;
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.arc(x0, y0, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (ampV > 0 || ampI > 0) {
    ctx.beginPath();
    const ext = Math.min(availX, availY) / 2;
    if (ampV > 0) {
      ctx.moveTo(cx - ext, cy);
      ctx.lineTo(cx + ext, cy);
    } else {
      ctx.moveTo(cx, cy - ext);
      ctx.lineTo(cx, cy + ext);
    }
    ctx.strokeStyle = orange;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fillStyle = orange;
    ctx.fill();
  }

  const ampVreal = c.abs(V);
  const ampIreal = c.abs(I);
  let dPhi = (c.arg(V) - c.arg(I)) * 180 / Math.PI;
  while (dPhi > 180) dPhi -= 360;
  while (dPhi <= -180) dPhi += 360;

  const legendSquare = (color, y) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.rect(pad.l + 2, y, narrow ? 7 : 8, narrow ? 7 : 8);
    ctx.fill();
  };
  ctx.font = narrow ? '700 8.5px ui-monospace, monospace' : '700 9.5px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  legendSquare(orange, 2);
  ctx.fillStyle = orange;
  ctx.fillText(`${isComp ? 'V' : 'Vsrc'} ${fmtSI(ampVreal, 'V')}`, pad.l + (narrow ? 11 : 14), 3);
  legendSquare(green, narrow ? 13 : 14);
  ctx.fillStyle = green;
  ctx.fillText(`${isComp ? 'I' : 'Isrc'} ${fmtSI(ampIreal, 'A')}`, pad.l + (narrow ? 11 : 14), narrow ? 14 : 15);
  ctx.textAlign = 'right';
  ctx.fillStyle = white;
  ctx.fillText(`∠Δ ${dPhi.toFixed(1)}°`, W - pad.r, 3);
}

function drawWave(ctx, W, H, view, clock, fDisp, ampV, info) {
  const pad = { l: 12, r: 12, t: 34, b: 18 };
  const availW = W - pad.l - pad.r;
  const availH = H - pad.t - pad.b;
  const mid = pad.t + availH / 2;
  const orange = '#ff7628';
  const green = '#1d8b56';
  const white = '#ffffff';
  const axis = '#8a8a8a';
  const grid = '#666666';

  const { V, I, isComp } = info || waveInfo(view);

  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 3; i++) {
    const x = pad.l + (i / 3) * availW;
    ctx.moveTo(x, pad.t);
    ctx.lineTo(x, pad.t + availH);
  }
  ctx.stroke();

  ctx.strokeStyle = axis;
  ctx.beginPath();
  ctx.moveTo(pad.l, mid);
  ctx.lineTo(W - pad.r, mid);
  ctx.stroke();

  const periods = 3;
  const anim = clock * fDisp * Math.PI * 2;
  const curve = (phasor, color, scale) => {
    const ph = c.arg(phasor) + anim;
    ctx.beginPath();
    const n = 300;
    for (let i = 0; i <= n; i++) {
      const frac = i / n;
      const v = Math.cos(2 * Math.PI * periods * frac + ph);
      const x = pad.l + frac * availW;
      const y = mid - v * (availH / 2) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  };

  curve(V, orange, 0.72);
  curve(I, green, 0.48);

  ctx.fillStyle = '#c9c9c9';
  ctx.font = '9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i <= periods; i++) {
    const x = pad.l + (i / periods) * availW;
    ctx.fillText(i === 0 ? '0' : `${i}T`, x, pad.t + availH + 3);
  }

  const ampVreal = c.abs(V);
  const ampIreal = c.abs(I);
  let dPhi = (c.arg(V) - c.arg(I)) * 180 / Math.PI;
  while (dPhi > 180) dPhi -= 360;
  while (dPhi <= -180) dPhi += 360;

  const legendSquare = (color, y) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.rect(pad.l + 2, y, 8, 8);
    ctx.fill();
  };
  ctx.font = '700 9.5px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  legendSquare(orange, 2);
  ctx.fillStyle = orange;
  ctx.fillText(`${isComp ? 'V' : 'Vsrc'} ${fmtSI(ampVreal, 'V')}`, pad.l + 14, 3);
  legendSquare(green, 14);
  ctx.fillStyle = green;
  ctx.fillText(`${isComp ? 'I' : 'Isrc'} ${fmtSI(ampIreal, 'A')}`, pad.l + 14, 15);
  ctx.textAlign = 'right';
  ctx.fillStyle = white;
  ctx.fillText(`∠Δ ${dPhi.toFixed(1)}°`, W - pad.r, 3);
}

function getBlockById(id) {
  for (const [key, block] of state.cells) {
    if (block.id === id) return { key, block };
  }
  return null;
}

/* ---------- canvas framing ---------- */
const canvas = {
  circuit: document.getElementById('circuit'),
  nyquist: document.getElementById('nyquist'),
  bodeMag: document.getElementById('bode-mag'),
  bodePhase: document.getElementById('bode-phase'),
  wave: document.getElementById('wave'),
  lissa: document.getElementById('lissa'),
};

function frameCanvas(cv) {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, cv.clientWidth);
  const h = Math.max(1, cv.clientHeight);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

/* ---------- frame loop ---------- */
let lastClock = 0;
let clock = 0;
let sweepStart = 0;

function loop(now) {
  const dt = Math.min(0.05, (now - lastClock) / 1000 || 0.016);
  lastClock = now;
  if (state.playing) clock += dt;

  const fDisp = Math.pow(10, state.speedLog);
  if (state.sweep) {
    if (!sweepStart) sweepStart = Date.now();
    const span = 9;
    const period = span / 0.45;
    const u = (((Date.now() - sweepStart) / 1000) % period) / period;
    const tri = u < 0.5 ? u * 2 : (1 - u) * 2;
    state.fLog = -3 + tri * span;
    const freqEl = document.getElementById('freq');
    if (freqEl) freqEl.value = state.fLog;
  }

  const f = Math.pow(10, state.fLog);
  const freqInputEl = document.getElementById('freq-input');
  if (freqInputEl && freqInputEl.readOnly) freqInputEl.value = fmtFreqInput(f);

  const w = 2 * Math.PI * f;
  const view = solveAt(w);
  lastSolution = view;
  const ampV = Math.abs(parseNum(state.amp)) || 1;

  const cc = frameCanvas(canvas.circuit);
  drawCircuit(cc.ctx, cc.w, cc.h, view, clock, fDisp, ampV);

  const nq = frameCanvas(canvas.nyquist);
  drawNyquist(nq.ctx, nq.w, nq.h);
  const bm = frameCanvas(canvas.bodeMag);
  drawBode(bm.ctx, bm.w, bm.h, 'mag');
  const bp = frameCanvas(canvas.bodePhase);
  drawBode(bp.ctx, bp.w, bp.h, 'phase');
  const wave = waveInfo(view);
  if (canvas.wave) {
    const wa = frameCanvas(canvas.wave);
    drawWave(wa.ctx, wa.w, wa.h, view, clock, fDisp, ampV, wave);
  }
  if (canvas.lissa) {
    const li = frameCanvas(canvas.lissa);
    drawWaveLissa(li.ctx, li.w, li.h, view, wave.V, wave.I, wave.isComp);
  }

  const Z = view ? view.Z : null;
  const roZ = document.getElementById('ro-z');
  if (roZ) roZ.textContent = !Z ? '–' : fmtSI(c.abs(Z), 'Ω');
  const roPhase = document.getElementById('ro-phase');
  if (roPhase) roPhase.textContent = !Z ? '–' : `${((c.arg(Z) * 180) / Math.PI).toFixed(1)}°`;
  const roI = document.getElementById('ro-i');
  if (roI) roI.textContent = !Z ? '–' : fmtSI(ampV / Math.max(1e-12, c.abs(Z)), 'A');
  const nyqNote = document.getElementById('nyq-note');
  if (nyqNote) nyqNote.textContent = `● = ${fmtFreq(f)}`;
  const waveTitle = document.getElementById('wave-title');
  if (waveTitle) waveTitle.textContent = wave.title;

  requestAnimationFrame(loop);
}

/* ---------- sidebar rendering ---------- */
function renderSidebar() {
  renderSelectedPanel();
  renderToolButtons();
  renderCompPalette();
  renderNoteColors();
}

function renderNoteColors() {
  const group = document.getElementById('note-colors');
  if (!group) return;
  group.hidden = state.tool !== 'note';
  document.querySelectorAll('[data-note-color]').forEach((b) => {
    const active = b.dataset.noteColor === normNoteColor(state.noteColor);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function renderToolButtons() {
  document.querySelectorAll('[data-tool]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === state.tool && !state.compTool);
  });
  document.querySelectorAll('[data-ctool]').forEach((b) => {
    if (b.dataset.ctool === 'WIRE') {
      b.classList.toggle('active', state.tool === 'wire' && !state.compTool);
    } else {
      b.classList.toggle('active', state.compTool === b.dataset.ctool);
    }
  });
}

function renderCompPalette() {
}

function renderSelectedPanel() {
  const panel = document.getElementById('selected-panel');
  if (!panel) return;
  panel.innerHTML = '';
  const found = state.selected ? getBlockById(state.selected) : null;
  const selBlock = found ? found.block : null;
  if (!selBlock) {
    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = 'なし';
    panel.append(p);
    return;
  }

  const head = document.createElement('div');
  head.className = 'sel-head';
  const name = document.createElement('span');
  name.className = 'sel-name';
  name.textContent = selBlock.kind === 'comp' ? ((selBlock.name && selBlock.name.trim()) || COMP_TYPES[selBlock.type].label) : selBlock.kind === 'wire' ? '配線' : (selBlock.label || '端子');
  if (selBlock.kind === 'comp') name.style.color = typeColor(selBlock.type);
  head.append(name);
  if (selBlock.kind === 'comp') {
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'op del';
    del.textContent = '✕ 削除';
    del.addEventListener('click', () => { deleteSelected(); });
    head.append(del);
  }
  panel.append(head);

  if (selBlock.kind === 'terminal') {
    const wrap = document.createElement('label');
    wrap.className = 'sel-field';
    const lbl = document.createElement('span');
    lbl.textContent = '名前';
    const inp = document.createElement('input');
    inp.value = selBlock.label || '';
    inp.placeholder = '溶液 / 電極';
    inp.autocomplete = 'off';
    inp.addEventListener('change', () => {
      const raw = inp.value.trim();
      selBlock.label = raw;
      if (state.source && state.source.a && state.source.a.cell === found.key) state.source.a.label = raw;
      if (state.source && state.source.b && state.source.b.cell === found.key) state.source.b.label = raw;
      markDirty();
      renderSidebar();
    });
    wrap.append(lbl, inp);
    panel.append(wrap);
    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = '端子（ドラッグで移動できます）';
    panel.append(p);
    return;
  }
  if (selBlock.kind === 'wire') {
    const wrap = document.createElement('label');
    wrap.className = 'sel-field';
    const lbl = document.createElement('span');
    lbl.textContent = '名前';
    const inp = document.createElement('input');
    inp.value = selBlock.name || '';
    inp.placeholder = '配線';
    inp.autocomplete = 'off';
    inp.addEventListener('change', () => {
      selBlock.name = inp.value.trim();
      markDirty();
      renderSidebar();
    });
    wrap.append(lbl, inp);
    panel.append(wrap);
    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = '配線ブロック（削除できます）';
    panel.append(p);
    return;
  }

  if (selBlock.kind === 'comp') {
    const wrap = document.createElement('label');
    wrap.className = 'sel-field';
    const lbl = document.createElement('span');
    lbl.textContent = '名前';
    const inp = document.createElement('input');
    inp.value = selBlock.name || '';
    inp.placeholder = COMP_TYPES[selBlock.type].label;
    inp.autocomplete = 'off';
    inp.addEventListener('change', () => {
      selBlock.name = inp.value.trim();
      markDirty();
      renderSidebar();
    });
    wrap.append(lbl, inp);
    panel.append(wrap);
    const p = document.createElement('p');
    p.className = 'note';
    p.textContent = '数値はダブルクリックで枠内編集 / 向きは周囲に合わせて自動';
    panel.append(p);
  }
}

/* ---------- inline cell editor ---------- */
function hideCellEditor() {
  const editor = document.getElementById('cell-editor');
  if (editor) {
    editor.hidden = true;
    editor.innerHTML = '';
  }
}

function cellEditorScreenRect(key) {
  const point = parseCellKey(key);
  if (!point) return null;
  const rect = blockRect(point.x, point.y);
  const v = state.view;
  return {
    x: v.tx + rect.x * v.scale,
    y: v.ty + rect.y * v.scale,
    w: rect.w * v.scale,
    h: rect.h * v.scale,
  };
}

function updateCellEditorPosition() {
  const key = state.editingCell;
  if (!key) return;
  const editor = document.getElementById('cell-editor');
  if (!editor || editor.hidden) return;
  const rect = cellEditorScreenRect(key);
  if (!rect) return;
  const cv = canvas.circuit;
  const block = state.cells.get(key);
  const t = block && COMP_TYPES[block.type];
  const exact = state.view.scale;
  const narrow = (cv.clientWidth || 0) < 620;
  const offsetLeft = cv.offsetLeft || 0;
  const offsetTop = cv.offsetTop || 0;

  let left = offsetLeft + rect.x;
  let top = offsetTop + rect.y;
  let width = rect.w;
  let height = rect.h;

  if (narrow) {
    const minSize = 44;
    if (width < minSize) { left -= (minSize - width) / 2; width = minSize; }
    if (height < minSize) { top -= (minSize - height) / 2; height = minSize; }
    const minLeft = offsetLeft + 4;
    const minTop = offsetTop + 4;
    const maxLeft = offsetLeft + cv.clientWidth - width - 4;
    const maxTop = offsetTop + cv.clientHeight - height - 4;
    left = Math.max(minLeft, Math.min(left, maxLeft));
    top = Math.max(minTop, Math.min(top, maxTop));
  }

  editor.style.left = `${left}px`;
  editor.style.top = `${top}px`;
  editor.style.width = `${width}px`;
  editor.style.height = `${height}px`;
  if (t) editor.style.paddingTop = `${height * (t.params.length <= 1 ? 0.5 : 0.32)}px`;
  const fontScale = narrow ? Math.max(14, 10 * exact) : 10 * exact;
  const inputHeight = narrow ? Math.max(18, 14 * exact) : 14 * exact;
  editor.querySelectorAll('input').forEach((input) => {
    input.style.fontSize = `${fontScale}px`;
    input.style.height = `${inputHeight}px`;
    input.style.lineHeight = `${inputHeight}px`;
  });
}

function openCellEditor(key, block) {
  const editor = document.getElementById('cell-editor');
  const point = parseCellKey(key);
  const t = block && COMP_TYPES[block.type];
  if (!editor || !point || !t) return;

  state.editingCell = key;
  editor.hidden = false;
  editor.innerHTML = '';
  editor.classList.toggle('is-single', t.params.length <= 1);
  editor.classList.toggle('is-multi', t.params.length > 1);
  editor.classList.toggle('is-note', false);
  state.editingNote = false;
  state.editingName = false;
  state.editingRegion = null;
  updateCellEditorPosition();

  const inputs = [];
  for (const [k, lab] of t.params.slice(0, 2)) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'cell-editor-input';
    input.dataset.key = k;
    input.value = block.params[k] ?? '';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', lab);
    input.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commitCellEditor();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        cancelCellEditor();
      }
    });
    input.addEventListener('blur', (ev) => {
      if (ev.relatedTarget && editor.contains(ev.relatedTarget)) return;
      commitCellEditor();
    });
    editor.append(input);
    inputs.push(input);
  }
  updateCellEditorPosition();
  if (inputs[0]) {
    try {
      inputs[0].focus({ preventScroll: true });
    } catch (err) {
      inputs[0].focus();
    }
    if (typeof inputs[0].select === 'function') inputs[0].select();
  }
}

function openRegionEditor(region) {
  const editor = document.getElementById('cell-editor');
  if (!editor || !region) return;
  state.selectedRegion = region.id;
  state.editingRegion = region.id;
  state.editingCell = cellKey(region.x + Math.floor((region.w - 1) / 2), region.y + Math.floor((region.h - 1) / 2));
  state.editingNote = true;
  editor.hidden = false;
  editor.innerHTML = '';
  editor.classList.toggle('is-single', true);
  editor.classList.toggle('is-multi', false);
  editor.classList.toggle('is-note', true);
  updateCellEditorPosition();
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'cell-editor-input';
  input.dataset.key = 'text';
  input.value = typeof region.text === 'string' ? region.text : '';
  input.placeholder = '';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', '注釈');
  input.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      commitCellEditor();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      cancelCellEditor();
    }
  });
  input.addEventListener('blur', (ev) => {
    if (ev.relatedTarget && editor.contains(ev.relatedTarget)) return;
    commitCellEditor();
  });
  editor.append(input);
  updateCellEditorPosition();
  try {
    input.focus({ preventScroll: true });
  } catch (err) {
    input.focus();
  }
  if (typeof input.select === 'function') input.select();
}

function openBlockNameEditor(key, block) {
  const editor = document.getElementById('cell-editor');
  if (!editor || !block) return;
  state.editingCell = key;
  state.editingName = true;
  state.editingNote = false;
  state.editingRegion = null;
  editor.hidden = false;
  editor.innerHTML = '';
  editor.classList.toggle('is-single', true);
  editor.classList.toggle('is-multi', false);
  editor.classList.toggle('is-note', true);
  updateCellEditorPosition();
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'cell-editor-input';
  input.dataset.key = 'name';
  input.value = block.kind === 'terminal' ? (block.label || '') : (block.name || '');
  input.placeholder = block.kind === 'comp' ? COMP_TYPES[block.type].label : block.kind === 'wire' ? '配線' : '溶液 / 電極';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', '名前');
  input.addEventListener('pointerdown', (ev) => ev.stopPropagation());
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); commitCellEditor(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); cancelCellEditor(); }
  });
  input.addEventListener('blur', (ev) => {
    if (ev.relatedTarget && editor.contains(ev.relatedTarget)) return;
    commitCellEditor();
  });
  editor.append(input);
  updateCellEditorPosition();
  try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
  if (typeof input.select === 'function') input.select();
}

function commitNoteEditor() {
  const id = state.editingRegion;
  const editor = document.getElementById('cell-editor');
  state.editingCell = null;
  state.editingNote = false;
  state.editingRegion = null;
  let text = null;
  if (editor) {
    const input = editor.querySelector('input');
    if (input) text = input.value;
  }
  const region = state.regions.find((r) => r.id === id);
  if (region) region.text = text || '';
  state.selectedRegion = null;
  hideCellEditor();
  markDirty();
  renderSidebar();
}

function commitCellEditor() {
  if (state.editingName) {
    const key = state.editingCell;
    const block = key ? state.cells.get(key) : null;
    const editor = document.getElementById('cell-editor');
    const input = editor ? editor.querySelector('input') : null;
    const value = input ? input.value.trim() : '';
    if (block) {
      if (block.kind === 'comp' || block.kind === 'wire') block.name = value;
      else if (block.kind === 'terminal') {
        block.label = value;
        if (state.source && state.source.a && state.source.a.cell === key) state.source.a.label = value;
        if (state.source && state.source.b && state.source.b.cell === key) state.source.b.label = value;
      }
    }
    state.editingCell = null;
    state.editingName = false;
    hideCellEditor();
    markDirty();
    renderSidebar();
    return;
  }
  if (state.editingNote) {
    commitNoteEditor();
    return;
  }
  const key = state.editingCell;
  if (!key) return;
  const block = state.cells.get(key);
  const editor = document.getElementById('cell-editor');
  state.editingCell = null;
  state.editingRegion = null;
  if (editor) {
    editor.querySelectorAll('input').forEach((input) => {
      if (!block) return;
      const k = input.dataset.key;
      const raw = input.value.trim();
      let valid = true;
      if (k === 'n') {
        const n = parseNum(raw);
        if (!(n >= 0.05 && n <= 1)) valid = false;
      } else if (!isFinite(parseNum(raw))) {
        valid = false;
      }
      if (!valid) {
        input.value = block.params[k];
        return;
      }
      block.params[k] = raw;
    });
    hideCellEditor();
  }
  markDirty();
  renderSidebar();
}

function cancelCellEditor() {
  if (!state.editingCell) return;
  state.editingCell = null;
  state.editingNote = false;
  state.editingName = false;
  state.editingRegion = null;
  state.selectedRegion = null;
  hideCellEditor();
  renderSidebar();
}

function getRegions() {
  return state.regions.map((r) => ({ ...r }));
}

function addRegion(x, y, w, h, text, color) {
  const nx = Math.max(0, Math.min(COLS - 1, Math.round(x)));
  const ny = Math.max(0, Math.min(ROWS - 1, Math.round(y)));
  const nw = Math.max(1, Math.min(COLS - nx, Math.round(w)));
  const nh = Math.max(1, Math.min(ROWS - ny, Math.round(h)));
  const region = {
    id: nextRegionId++,
    x: nx, y: ny, w: nw, h: nh,
    text: typeof text === 'string' ? text : '',
    color: normNoteColor(color),
  };
  state.regions.push(region);
  markDirty();
  return region;
}

function clearRegions() {
  state.regions = [];
  state.selectedRegion = null;
  state.regionPreview = null;
  markDirty();
}

function startRegionDrag(cell) {
  const p = parseCellKey(cell);
  if (!p) return null;
  state.selectedRegion = null;
  state.regionPreview = { x: p.x, y: p.y, w: 1, h: 1, text: '', color: normNoteColor(state.noteColor) };
  return { x: p.x, y: p.y };
}

function updateRegionPreview(start, cell) {
  const p = parseCellKey(cell);
  if (!p || !start) return;
  const x = Math.min(start.x, p.x);
  const y = Math.min(start.y, p.y);
  state.regionPreview = {
    x, y,
    w: Math.abs(p.x - start.x) + 1,
    h: Math.abs(p.y - start.y) + 1,
    text: '',
    color: normNoteColor(state.noteColor),
  };
}

function finishRegionDrag() {
  const prev = state.regionPreview;
  state.regionPreview = null;
  if (!prev) return;
  if (prev.w * prev.h > 1) {
    addRegion(prev.x, prev.y, prev.w, prev.h, '', prev.color);
    state.selectedRegion = null;
  } else {
    const key = cellKey(prev.x, prev.y);
    const block = state.cells.get(key);
    if (block) {
      if (block.kind === 'comp' || block.kind === 'terminal' || block.kind === 'wire') openBlockNameEditor(key, block);
      markDirty();
      renderSidebar();
      return;
    }
    const hit = regionAt(prev.x, prev.y);
    if (hit) {
      openRegionEditor(hit);
    } else {
      const r = addRegion(prev.x, prev.y, 1, 1, '', prev.color);
      openRegionEditor(r);
    }
  }
  markDirty();
  renderSidebar();
}

/* ---------- interaction ---------- */
let pointerState = null;
const activePointers = new Map();
let pinchState = null;
let spacePan = false;

function canvasLocal(sx, sy) {
  const rect = canvas.circuit.getBoundingClientRect();
  return { x: sx - rect.left, y: sy - rect.top };
}

function beginPinch() {
  const pts = [...activePointers.values()];
  if (pts.length < 2) return;
  const [a, b] = pts;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const v = state.view;
  pinchState = {
    dist,
    scale: v.scale,
    worldX: (mid.x - v.tx) / v.scale,
    worldY: (mid.y - v.ty) / v.scale,
  };
}

function updatePinch() {
  const pts = [...activePointers.values()];
  if (!pinchState || pts.length < 2) return;
  const [a, b] = pts;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const scale = clampScale(pinchState.scale * (dist / pinchState.dist));
  applyView(scale, mid.x - pinchState.worldX * scale, mid.y - pinchState.worldY * scale);
}

function onPointerDown(e) {
  const cv = canvas.circuit;
  const local = canvasLocal(e.clientX, e.clientY);
  try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers */ }
  activePointers.set(e.pointerId, { x: local.x, y: local.y });

  if (e.pointerType === 'touch') e.preventDefault();

  if (activePointers.size === 2) {
    commitCellEditor();
    pointerState = null;
    beginPinch();
    return;
  }
  if (activePointers.size > 2) {
    pointerState = null;
    return;
  }

  const wantsPan = e.button === 1 || (e.button === 0 && (spacePan || state.tool === 'hand'));
  if (wantsPan) {
    commitCellEditor();
    if (e.button === 1) e.preventDefault();
    pointerState = {
      tool: 'pan',
      startX: local.x,
      startY: local.y,
      startTx: state.view.tx,
      startTy: state.view.ty,
    };
    return;
  }

  if (e.pointerType === 'mouse' && e.button !== 0) return;

  const cell = hitTestCell(local.x, local.y);

  if (!cell) {
    if (state.tool === 'select') { state.selected = null; renderSidebar(); }
    return;
  }
  pointerState = { tool: state.compTool ? 'comp' : state.tool, cell, dragging: false };

  if (pointerState.tool === 'comp') {
    placeComp(cell, state.compTool);
    pointerState.dragging = true;
  } else if (pointerState.tool === 'wire') {
    toggleWire(cell);
    pointerState.dragging = true;
  } else if (pointerState.tool === 'erase') {
    eraseCell(cell);
    pointerState.dragging = true;
  } else if (pointerState.tool === 'note') {
    pointerState.dragging = true;
    pointerState.regionStart = startRegionDrag(cell);
  } else if (pointerState.tool === 'select') {
    const existing = state.cells.get(cell);
    if (existing) {
      state.selected = existing.id;
      renderSidebar();
      pointerState.dragging = true;
      pointerState.moving = true;
      pointerState.origCell = cell;
    } else {
      state.selected = null;
      renderSidebar();
    }
  }
}

function onDoubleClick(e) {
  const local = canvasLocal(e.clientX, e.clientY);
  const cell = hitTestCell(local.x, local.y);
  if (!cell) return;
  const block = state.cells.get(cell);
  if (!block) return;
  if (block.kind === 'wire') return;
  state.selected = block.id;
  renderSidebar();
  if (block.kind === 'comp') openCellEditor(cell, block);
}

function onPointerMove(e) {
  const local = canvasLocal(e.clientX, e.clientY);
  if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: local.x, y: local.y });

  if (pinchState) {
    if (activePointers.size >= 2) {
      updatePinch();
      return;
    }
    pinchState = null;
  }

  if (pointerState && pointerState.tool === 'pan') {
    applyView(
      state.view.scale,
      pointerState.startTx + (local.x - pointerState.startX),
      pointerState.startTy + (local.y - pointerState.startY),
    );
    return;
  }

  const cell = hitTestCell(local.x, local.y);
  state.hoverCell = cell;

  if (!pointerState || !pointerState.dragging) return;
  if (!cell || cell === pointerState.cell) return;
  pointerState.cell = cell;

  if (pointerState.tool === 'comp') {
    placeComp(cell, state.compTool);
  } else if (pointerState.tool === 'wire') {
    ensureWire(cell);
  } else if (pointerState.tool === 'erase') {
    eraseCell(cell);
  } else if (pointerState.tool === 'note') {
    updateRegionPreview(pointerState.regionStart, cell);
  }
}

function onPointerUp(e) {
  activePointers.delete(e.pointerId);
  if (pinchState) {
    if (activePointers.size < 2) {
      pinchState = null;
      pointerState = null;
    }
    return;
  }
  if (pointerState && pointerState.moving && pointerState.origCell) {
    const target = pointerState.cell;
    if (target && target !== pointerState.origCell) moveBlock(pointerState.origCell, target);
  }
  if (pointerState && pointerState.tool === 'note') {
    finishRegionDrag();
    pointerState = null;
    return;
  }

  pointerState = null;
}

function onWheel(e) {
  e.preventDefault();
  if (state.editingCell) commitCellEditor();
  const local = canvasLocal(e.clientX, e.clientY);
  let dy = e.deltaY;
  if (e.deltaMode === 1) dy *= 16;
  else if (e.deltaMode === 2) dy *= 100;
  const factor = Math.exp(-dy * 0.0015);
  zoomAt(factor, local.x, local.y);
}

function toggleWire(key) {
  const existing = state.cells.get(key);
  if (existing) {
    if (existing.kind === 'wire') {
      state.cells.delete(key);
      markDirty();
    }
    return;
  }
  state.cells.set(key, mkWire());
  markDirty();
}

function ensureWire(key) {
  const existing = state.cells.get(key);
  if (existing) return;
  state.cells.set(key, mkWire());
  markDirty();
}

function placeComp(key, type, orientation) {
  if (!type || !COMP_TYPES[type]) return;
  const existing = state.cells.get(key);
  if (existing && existing.kind === 'terminal') return;
  let orient = orientation;
  if (orient !== 'h' && orient !== 'v') {
    const p = parseCellKey(key);
    orient = p ? autoOrientation(p.x, p.y) : 'h';
  }
  if (existing && existing.kind === 'comp' && existing.type === type && existing.orientation === orient) {
    state.selected = existing.id;
    renderSidebar();
    return;
  }
  const defaults = { ...COMP_TYPES[type].defaults };
  const block = mkComp(type, defaults, orient);
  state.cells.set(key, block);
  state.selected = block.id;
  markDirty();
  renderSidebar();
}


function moveBlock(fromKey, toKey) {
  if (fromKey === toKey) return false;
  const from = state.cells.get(fromKey);
  if (!from) return false;
  const to = state.cells.get(toKey);
  if (to && to.kind === 'terminal') return false;
  if (from.kind === 'terminal') {
    if (to && to.kind === 'comp') return false;
  } else if (to && from.kind === 'wire' && to.kind !== 'wire') {
    return false;
  }
  state.cells.delete(fromKey);
  state.cells.set(toKey, from);
  if (from.kind === 'comp') {
    const pc = parseCellKey(toKey);
    if (pc) from.orientation = autoOrientation(pc.x, pc.y);
  }
  if (from.kind === 'terminal') {
    const src = state.source;
    const p = parseCellKey(toKey);
    if (p) {
      const occupied = (side) => {
        const n = neighborOf(p.x, p.y, side);
        return state.cells.has(cellKey(n.x, n.y));
      };
      let side = from.side;
      if (!occupied(side)) {
        for (const s of ALL_SIDES) {
          if (occupied(s)) { side = s; break; }
        }
      }
      from.side = side;
    }
    if (src) {
      for (const t of [src.a, src.b]) {
        if (t && t.cell === fromKey) {
          t.cell = toKey;
          t.side = from.side;
        }
      }
    }
  }
  state.hoverCell = toKey;
  markDirty();
  renderSidebar();
  return true;
}

function eraseCell(key) {
  const block = state.cells.get(key);
  const p = parseCellKey(key);
  if (state.editingCell === key) {
    state.editingCell = null;
    state.editingNote = false;
    state.editingRegion = null;
    hideCellEditor();
  }
  if (block && block.kind !== 'terminal') {
    if (block.kind === 'comp' && state.selected === block.id) state.selected = null;
    if (block.kind === 'wire' && state.selected === block.id) state.selected = null;
    state.cells.delete(key);
    markDirty();
    renderSidebar();
    return;
  }
  const region = p ? regionAt(p.x, p.y) : null;
  if (region) {
    state.regions = state.regions.filter((r) => r !== region);
    if (state.selectedRegion === region.id) state.selectedRegion = null;
    markDirty();
    renderSidebar();
  }
}

function deleteSelected() {
  if (!state.selected) return;
  const found = getBlockById(state.selected);
  if (!found || found.block.kind === 'terminal') return;
  if (state.editingCell === found.key) {
    state.editingCell = null;
    hideCellEditor();
  }
  state.cells.delete(found.key);
  state.selected = null;
  markDirty();
  renderSidebar();
}

function setTool(tool) {
  state.tool = tool;
  state.compTool = null;
  renderSidebar();
}

function setCompTool(type) {
  state.tool = 'comp';
  state.compTool = type;
  renderSidebar();
}

/* ---------- persistence (v5 cell schema) ---------- */
function normalizeSource(src) {
  if (!src || !src.a || !src.b) return null;
  const norm = (t, fallbackLabel) => {
    if (!t) return null;
    const reconcileSide = (cell, side) => {
      const block = state.cells.get(cell);
      return block && block.kind === 'terminal' && SIDE_SET[block.side] ? block.side : side;
    };
    if (typeof t.cell === 'string' && isCellKey(t.cell) && SIDE_SET[t.side]) {
      return { cell: t.cell, side: reconcileSide(t.cell, t.side), label: typeof t.label === 'string' ? t.label : fallbackLabel };
    }
    if (isFinite(t.x) && isFinite(t.y)) {
      const cell = cellKey(Number(t.x), Number(t.y));
      const side = SIDE_SET[t.side] ? t.side : 'E';
      return { cell, side: reconcileSide(cell, side), label: typeof t.label === 'string' ? t.label : fallbackLabel };
    }
    return null;
  };
  const a = norm(src.a, '溶液');
  const b = norm(src.b, '電極');
  if (!a || !b) return null;
  return { a, b };
}

function applyCells(arr) {
  state.cells = new Map();
  let maxId = 0;
  for (const e of arr) {
    if (!e || typeof e.key !== 'string' || !isCellKey(e.key)) continue;
    if (e.kind === 'wire') {
      state.cells.set(e.key, { kind: 'wire', name: typeof e.name === 'string' ? e.name : '', id: e.id });
      if (e.id > maxId) maxId = e.id;
    } else if (e.kind === 'comp') {
      state.cells.set(e.key, {
        kind: 'comp',
        type: e.type,
        name: typeof e.name === 'string' ? e.name : '',
        params: { ...e.params },
        orientation: e.orientation === 'v' ? 'v' : 'h',
        id: e.id,
      });
      if (e.id > maxId) maxId = e.id;
    } else if (e.kind === 'terminal') {
      state.cells.set(e.key, {
        kind: 'terminal',
        side: SIDE_SET[e.side] ? e.side : 'E',
        label: typeof e.label === 'string' ? e.label : '',
        id: e.id,
      });
      if (e.id > maxId) maxId = e.id;
    }
  }
  if (maxId >= nextId) nextId = maxId + 1;
}

function serializeState() {
  const arr = [];
  for (const [key, block] of state.cells) {
    if (block.kind === 'wire') arr.push({ key, kind: 'wire', name: block.name || '', id: block.id });
    else if (block.kind === 'comp') arr.push({ key, kind: 'comp', type: block.type, name: block.name || '', params: block.params, orientation: block.orientation, id: block.id });
    else if (block.kind === 'terminal') arr.push({ key, kind: 'terminal', side: block.side, label: block.label, id: block.id });
  }
  return {
    v: 6,
    cells: arr,
    regions: state.regions.map((r) => ({ ...r })),
    nextRegionId,
    source: state.source,
    preset: state.preset,
    amp: state.amp,
    fLog: state.fLog,
    speedLog: state.speedLog,
    nextId,
  };
}

function saveState() {
  try {
    localStorage.setItem('eis-flow/6', JSON.stringify(serializeState()));
  } catch (e) { /* ignore quota */ }
}

function readRegions(list) {
  const out = [];
  let maxId = 0;
  if (Array.isArray(list)) {
    for (const r of list) {
      if (!r || !isFinite(r.x) || !isFinite(r.y) || !isFinite(r.w) || !isFinite(r.h)) continue;
      const reg = {
        id: isFinite(r.id) ? r.id : nextRegionId++,
        x: Math.max(0, Math.min(COLS - 1, Math.round(r.x))),
        y: Math.max(0, Math.min(ROWS - 1, Math.round(r.y))),
        w: Math.max(1, Math.round(r.w)),
        h: Math.max(1, Math.round(r.h)),
        text: typeof r.text === 'string' ? r.text : '',
        color: normNoteColor(r.color),
      };
      reg.w = Math.min(reg.w, COLS - reg.x);
      reg.h = Math.min(reg.h, ROWS - reg.y);
      out.push(reg);
      if (reg.id > maxId) maxId = reg.id;
    }
  }
  if (maxId >= nextRegionId) nextRegionId = maxId + 1;
  return out;
}

function applySettings(d) {
  state.source = normalizeSource(d.source) || makeSource(0, 3, 'E', 10, 3, 'W');
  state.preset = typeof d.preset === 'string' ? d.preset : 'custom';
  if (typeof d.amp === 'string') state.amp = d.amp;
  if (isFinite(d.fLog)) state.fLog = d.fLog;
  if (isFinite(d.speedLog)) state.speedLog = d.speedLog;
  if (isFinite(d.nextId) && d.nextId > nextId) nextId = d.nextId;
  state.selected = null;
  state.selectedRegion = null;
  state.regionPreview = null;
}

function applyStateData(d) {
  if (!d || !Array.isArray(d.cells)) return false;
  applyCells(d.cells);
  state.regions = readRegions(d.regions);
  if (isFinite(d.nextRegionId) && d.nextRegionId > nextRegionId) nextRegionId = d.nextRegionId;
  applySettings(d);
  recomputeOrientations();
  state.editingCell = null;
  state.editingNote = false;
  state.editingName = false;
  state.editingRegion = null;
  hideCellEditor();
  return true;
}

function restoreState() {
  try {
    const raw6 = localStorage.getItem('eis-flow/6');
    if (raw6) {
      const d = JSON.parse(raw6);
      if (d && d.v === 6 && applyStateData(d)) return true;
    }

    const raw5 = localStorage.getItem('eis-flow/5');
    if (raw5) {
      const d = JSON.parse(raw5);
      if (d && d.v === 5 && Array.isArray(d.cells)) {
        applyCells(d.cells);
        state.regions = [];
        if (Array.isArray(d.notes)) {
          for (const n of d.notes) {
            if (!n || typeof n.key !== 'string') continue;
            const p = parseCellKey(n.key);
            if (!p || p.x < 0 || p.x >= COLS || p.y < 0 || p.y >= ROWS) continue;
            state.regions.push({
              id: nextRegionId++,
              x: p.x, y: p.y, w: 1, h: 1,
              text: typeof n.text === 'string' ? n.text : '',
              color: normNoteColor(n.color),
            });
          }
        }
        applySettings(d);
        saveState();
        return true;
      }
    }

    const raw4 = localStorage.getItem('eis-flow/4');
    if (raw4) {
      const d = JSON.parse(raw4);
      if (d && d.v === 4 && Array.isArray(d.edges)) {
        const name = typeof d.preset === 'string' ? d.preset : 'randles';
        const built = buildPreset(name);
        state.cells = built.cells;
        state.regions = [];
        state.source = built.source;
        state.preset = name;
        state.selected = null;
        if (typeof d.amp === 'string') state.amp = d.amp;
        if (isFinite(d.fLog)) state.fLog = d.fLog;
        if (isFinite(d.speedLog)) state.speedLog = d.speedLog;
        saveState();
        return true;
      }
    }
    return false;
  } catch (e) {
    return false;
  }
}

/* ---------- save / load / share / png ---------- */
function encodeBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
}

function restoreFromHash() {
  const m = location.hash.match(/[#&]s=([A-Za-z0-9_-]+)/);
  if (!m) return false;
  try {
    return applyStateData(JSON.parse(decodeBase64Url(m[1])));
  } catch (e) {
    return false;
  }
}

function syncControls() {
  const preset = document.getElementById('preset');
  if (preset) preset.value = state.preset;
  const amp = document.getElementById('amp');
  if (amp) amp.value = state.amp;
  const freq = document.getElementById('freq');
  if (freq) freq.value = state.fLog;
  syncFreqInput();
  const speed = document.getElementById('speed');
  if (speed) speed.value = state.speedLog;
  const speedOut = document.getElementById('speed-out');
  if (speedOut) speedOut.textContent = fmtFreq(Math.pow(10, state.speedLog));
}

let toastTimer = null;
function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

function downloadJSON() {
  try {
    const blob = new Blob([JSON.stringify(serializeState(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    a.download = `eis-flow-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast('JSON を保存しました');
  } catch (e) {
    showToast('JSON を保存できませんでした');
  }
}

async function importJSONFile(file) {
  try {
    const text = await file.text();
    const d = JSON.parse(text);
    if (!applyStateData(d)) throw new Error('invalid');
    markDirty();
    renderSidebar();
    syncControls();
    showToast('回路を読み込みました');
  } catch (e) {
    showToast('読み込めませんでした（JSON 形式を確認してください）');
  }
}

async function shareLink() {
  try {
    const hash = '#s=' + encodeBase64Url(JSON.stringify(serializeState()));
    const url = location.origin + location.pathname + hash;
    const ok = await copyText(url);
    if (!ok) {
      window.prompt('共有リンク（コピーしてください）', url);
    }
    showToast(ok ? '共有リンクをコピーしました' : '共有リンクを表示しました');
  } catch (e) {
    showToast('共有リンクを作れませんでした');
  }
}

function exportPNG() {
  try {
    canvas.circuit.toBlob((blob) => {
      if (!blob) { showToast('PNG を保存できませんでした'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      a.download = `eis-flow-${stamp}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      showToast('PNG を保存しました');
    }, 'image/png');
  } catch (e) {
    showToast('PNG を保存できませんでした');
  }
}

function markDirty() {
  recomputeOrientations();
  computeCurves();
  saveState();
}

function loadPreset(name) {
  const built = buildPreset(name);
  state.editingCell = null;
  state.editingNote = false;
  hideCellEditor();
  state.regions = [];
  state.selectedRegion = null;
  state.regionPreview = null;
  state.preset = name;
  state.cells = built.cells;
  state.source = built.source;
  state.selected = null;
  const presetEl = document.getElementById('preset');
  if (presetEl) presetEl.value = name;
  markDirty();
  renderSidebar();
}

/* ---------- UI binding ---------- */
function bindUi() {
  document.getElementById('preset').addEventListener('change', (e) => { loadPreset(e.target.value); });
  document.getElementById('reset').addEventListener('click', () => { loadPreset(state.preset); });

  const ampInput = document.getElementById('amp');
  ampInput.addEventListener('change', () => {
    if (!isFinite(parseNum(ampInput.value))) { ampInput.value = state.amp; return; }
    state.amp = ampInput.value.trim();
    markDirty();
  });

  const freq = document.getElementById('freq');
  const setFreq = (lf) => {
    state.fLog = Math.min(6, Math.max(-3, lf));
    freq.value = state.fLog;
    syncFreqInput();
  };
  freq.addEventListener('input', () => setFreq(parseFloat(freq.value)));
  document.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => setFreq(parseFloat(b.dataset.f))));

  const freqInput = document.getElementById('freq-input');
  if (freqInput) {
    const applyFreqInput = () => {
      const raw = freqInput.value.trim().replace(/hz/ig, '').replace(/\s+/g, '');
      const val = parseNum(raw);
      if (!(val > 0) || !isFinite(val)) {
        showToast('周波数の形式が違います（例: 1k, 100m, 10）');
        freqInput.readOnly = true;
        syncFreqInput();
        return;
      }
      setFreq(Math.log10(val));
      freqInput.readOnly = true;
      syncFreqInput();
      saveState();
    };
    freqInput.addEventListener('dblclick', () => {
      freqInput.readOnly = false;
      freqInput.value = fmtFreqInput(Math.pow(10, state.fLog));
      freqInput.focus();
      if (typeof freqInput.select === 'function') freqInput.select();
    });
    freqInput.addEventListener('change', () => { if (!freqInput.readOnly) applyFreqInput(); });
    freqInput.addEventListener('blur', () => { if (!freqInput.readOnly) applyFreqInput(); });
    freqInput.addEventListener('keydown', (e) => {
      if (freqInput.readOnly) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        applyFreqInput();
        freqInput.blur();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        freqInput.readOnly = true;
        syncFreqInput();
        freqInput.blur();
      }
    });
    syncFreqInput();
  }

  const speed = document.getElementById('speed');
  speed.addEventListener('input', () => {
    state.speedLog = parseFloat(speed.value);
    document.getElementById('speed-out').textContent = fmtFreq(Math.pow(10, state.speedLog));
  });

  document.getElementById('playing').addEventListener('change', (e) => { state.playing = e.target.checked; });
  document.getElementById('sweep').addEventListener('change', (e) => {
    state.sweep = e.target.checked;
    sweepStart = state.sweep ? Date.now() : 0;
  });

  document.querySelectorAll('[data-tool]').forEach((b) => {
    b.addEventListener('click', () => setTool(b.dataset.tool));
  });
  document.querySelectorAll('[data-ctool]').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.ctool === 'WIRE') setTool('wire');
      else setCompTool(b.dataset.ctool);
    });
  });
  document.querySelectorAll('[data-note-color]').forEach((b) => {
    b.addEventListener('click', () => {
      state.noteColor = normNoteColor(b.dataset.noteColor);
      if (state.selectedRegion && state.editingRegion === state.selectedRegion) {
        const r = state.regions.find((x) => x.id === state.selectedRegion);
        if (r) { r.color = state.noteColor; markDirty(); }
      }
      renderNoteColors();
    });
  });
  const ioMenu = document.getElementById('io-menu');
  const closeIoMenu = () => { if (ioMenu) ioMenu.open = false; };
  const saveJson = document.getElementById('save-json');
  if (saveJson) saveJson.addEventListener('click', () => { downloadJSON(); closeIoMenu(); });
  const loadJson = document.getElementById('load-json');
  const loadFile = document.getElementById('load-file');
  if (loadJson && loadFile) {
    loadJson.addEventListener('click', () => { loadFile.click(); closeIoMenu(); });
    loadFile.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importJSONFile(f);
      e.target.value = '';
    });
  }
  const shareBtn = document.getElementById('share-link');
  if (shareBtn) shareBtn.addEventListener('click', () => { shareLink(); closeIoMenu(); });
  const pngBtn = document.getElementById('save-png');
  if (pngBtn) pngBtn.addEventListener('click', () => { exportPNG(); closeIoMenu(); });
  document.addEventListener('pointerdown', (e) => {
    if (ioMenu && ioMenu.open && !ioMenu.contains(e.target)) ioMenu.open = false;
  });

  canvas.circuit.addEventListener('pointerdown', onPointerDown);
  canvas.circuit.addEventListener('pointermove', onPointerMove);
  canvas.circuit.addEventListener('pointerup', onPointerUp);
  canvas.circuit.addEventListener('pointercancel', onPointerUp);
  canvas.circuit.addEventListener('dblclick', onDoubleClick);
  canvas.circuit.addEventListener('pointerleave', () => { state.hoverCell = null; });
  canvas.circuit.addEventListener('wheel', onWheel, { passive: false });

  const zoomInBtn = document.getElementById('zoom-in');
  const zoomOutBtn = document.getElementById('zoom-out');
  const zoomFitBtn = document.getElementById('zoom-fit');
  if (zoomInBtn) zoomInBtn.addEventListener('click', () => {
    if (state.editingCell) commitCellEditor();
    const size = canvasSize();
    zoomAt(1.25, size.w / 2, size.h / 2);
  });
  if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => {
    if (state.editingCell) commitCellEditor();
    const size = canvasSize();
    zoomAt(0.8, size.w / 2, size.h / 2);
  });
  if (zoomFitBtn) zoomFitBtn.addEventListener('click', () => {
    if (state.editingCell) commitCellEditor();
    fitView();
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') spacePan = false;
  });
  window.addEventListener('blur', () => { spacePan = false; });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      spacePan = true;
      return;
    }
    if (e.key === 'Escape') {
      state.selected = null;
      setTool('select');
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      deleteSelected();
    } else if (e.key === '1') {
      setTool('select');
    } else if (e.key === '2') {
      setTool('wire');
    } else if (e.key === '3') {
      setTool('erase');
    } else if (e.key === '4') {
      setTool('note');
    }
  });
}

/* ---------- boot ---------- */
function boot() {
  readColors();
  bindUi();
  const fromHash = restoreFromHash();
  if (!fromHash && !restoreState()) loadPreset('randles');
  else {
    if (fromHash) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
      saveState();
      showToast('共有リンクから回路を読み込みました');
    }
    syncControls();
    computeCurves();
  }
  renderSidebar();
  setInterval(saveState, 3000);
  lastClock = performance.now();
  requestAnimationFrame(loop);
}

window.addEventListener('DOMContentLoaded', boot);

/* ---------- test API (headless verification) ---------- */
window.__eisTest = {
  solveAt,
  state,
  loadPreset,
  buildPreset,
  buildTopology,
  placeComp,
  autoOrientation,
  toggleWire,
  ensureWire,
  eraseCell,
  moveBlock,
  deleteSelected,
  saveState,
  restoreState,
  waveInfo,
  drawWave,
  drawWaveLissa,
  drawCircuit,
  hitTestCell,
  screenToCell,
  setZoom,
  panBy,
  fitView,
  getView,
  zoomAt,
  onDoubleClick,
  cellCenter,
  cellRect,
  computeGridLayout,
  getBlockById,
  computeCurves,
  parseNum,
  c,
  elementZ,
  exposedSides,
  compSides,
  portNode,
  centerNode,
  sourceNode,
  cellKey,
  COLS,
  ROWS,
  serializeState,
  applyStateData,
  restoreFromHash,
  downloadJSON,
  shareLink,
  getRegions,
  addRegion,
  clearRegions,
  setTool,
  nextId: () => nextId,
  setNextId: (v) => { nextId = v; },
};
