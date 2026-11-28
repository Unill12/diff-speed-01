// Fast exact drop-in for makefun-diff 1.0.0 (diff-speed-01-run-20261126).
//
// Same answer as the house baseline on every input, faster: the reference
// (jsdiff-style Myers) allocates a linked-list path object per line per
// diagonal step; this one interns each case's lines to integer ids once and
// runs Myers's greedy search over Int32Arrays, storing one x-per-diagonal
// snapshot per edit depth and backtracking the exact script. Snapshots
// store x+1 so 0 means "no path" and no per-depth fill is needed.
//
// Exactness: the forward search reproduces the reference rule step for step
// — common prefix, then common suffix, then Myers from the first lines with
// the deletion tie-break (when a deletion and an insertion reach the same
// point into the old text, the deletion wins), no pruning of edge diagonals,
// every equal run followed as far as it goes, first path to reach both ends.
// The backtrack re-derives the same predecessor choice at every depth, so
// it rebuilds that same first path, not just any shortest one.

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;

const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
function tokenize(text) {
  const parts = text.split('\n');
  const lines = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(parts[i] + '\n');
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

/**
 * The edit runs of the trimmed middle (a[0..N), b[0..M), integer line ids)
 * by the reference's Myers rule. Returns [{ kind, count }] in order, kinds
 * KEEP/DELETE/INSERT. The trace keeps, per depth d, the x reached on each
 * diagonal k in -d..d (index k+d), stored as x+1 so 0 means "no path"
 * and no per-depth fill is needed. (A single flat buffer for all depths
 * was tried and measured slower — subarray views cost more than the
 * per-depth allocations save — so each depth keeps its own array.)
 */
function myersRuns(a, aOff, N, b, bOff, M) {
  if (N === 0) return M === 0 ? [] : [{ kind: INSERT, count: M }];
  if (M === 0) return [{ kind: DELETE, count: N }];
  const max = N + M;
  const trace = [];
  // d = 0: the snake from (0, 0).
  let x = 0;
  let y = 0;
  while (x < N && y < M && a[aOff + x] === b[bOff + y]) { x++; y++; }
  const first = new Int32Array(1);
  first[0] = x + 1;
  trace.push(first);
  if (x >= N && y >= M) return [{ kind: KEEP, count: x }];

  let D = -1;
  let kEnd = 0;
  outer: for (let d = 1; d <= max; d++) {
    const prev = trace[d - 1];
    const arr = new Int32Array(2 * d + 1);
    for (let k = -d; k <= d; k += 2) {
      // Predecessor on k-1 (a deletion) and on k+1 (an insertion), each
      // valid only when the step stays inside its text, as the reference's
      // canRemove / canAdd. Stored value 0 marks no candidate.
      let xDel = -1;
      let xIns = -1;
      if (k - 1 >= -(d - 1)) {
        const pd = prev[k + d - 2] - 1;
        if (pd >= 0 && pd < N) xDel = pd;
      }
      if (k + 1 <= d - 1) {
        const pi = prev[k + d] - 1;
        if (pi >= 0 && pi - 1 - k < M) xIns = pi;
      }
      if (xDel < 0 && xIns < 0) continue;
      // Deletion wins ties: byDeletion xDel vs byInsertion xIns - 1.
      let xx;
      if (xDel >= 0 && (xIns < 0 || xDel >= xIns - 1)) xx = xDel + 1;
      else xx = xIns;
      let yy = xx - k;
      while (xx < N && yy < M && a[aOff + xx] === b[bOff + yy]) { xx++; yy++; }
      arr[k + d] = xx + 1;
      if (xx >= N && yy >= M) { D = d; kEnd = k; trace.push(arr); break outer; }
    }
    trace.push(arr);
  }
  if (D < 0) throw new Error('makefun-diff: the search ended without reaching both ends');

  // Backtrack the first path: at each depth re-derive the predecessor the
  // forward search chose, then walk its snake back as keeps.
  const ops = [];
  x = N;
  y = M;
  for (let d = D; d >= 1; d--) {
    const prev = trace[d - 1];
    const k = x - y;
    let xDel = -1;
    let xIns = -1;
    if (k - 1 >= -(d - 1)) {
      const pd = prev[k + d - 2] - 1;
      if (pd >= 0 && pd < N) xDel = pd;
    }
    if (k + 1 <= d - 1) {
      const pi = prev[k + d] - 1;
      if (pi >= 0 && pi - 1 - k < M) xIns = pi;
    }
    if (xDel < 0 && xIns < 0) throw new Error('makefun-diff: backtrack lost its path');
    const isDel = xDel >= 0 && (xIns < 0 || xDel >= xIns - 1);
    let px;
    let py;
    let sx;
    let sy;
    if (isDel) {
      px = xDel; py = xDel - (k - 1); sx = px + 1; sy = py;
    } else {
      px = xIns; py = xIns - (k + 1); sx = px; sy = py + 1;
    }
    const keep = x - sx;
    if (keep > 0) ops.push({ kind: KEEP, count: keep });
    ops.push({ kind: isDel ? DELETE : INSERT, count: 1 });
    x = px;
    y = py;
  }
  if (x > 0) ops.push({ kind: KEEP, count: x });
  ops.reverse();
  // Merge adjacent runs of one kind.
  const runs = [];
  for (const op of ops) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === op.kind) last.count += op.count;
    else runs.push({ kind: op.kind, count: op.count });
  }
  return runs;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? op + line : op + line + '\n%\n';
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const a = tokenize(input.old);
  const b = tokenize(input.new);
  const n = a.length;
  const m = b.length;

  // Intern this case's lines to integer ids (fresh per case: nothing is
  // shared or cached from one case to the next).
  const idOf = new Map();
  const A = new Int32Array(n);
  const B = new Int32Array(m);
  let nextId = 0;
  for (let i = 0; i < n; i++) {
    let id = idOf.get(a[i]);
    if (id === undefined) { id = nextId++; idOf.set(a[i], id); }
    A[i] = id;
  }
  for (let i = 0; i < m; i++) {
    let id = idOf.get(b[i]);
    if (id === undefined) { id = nextId++; idOf.set(b[i], id); }
    B[i] = id;
  }

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && A[prefix] === B[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && A[n - 1 - suffix] === B[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...myersRuns(A, prefix, n - prefix - suffix, B, prefix, m - prefix - suffix));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', a[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', a[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', b[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', a[at]));
  }
  return out.join('');
}
