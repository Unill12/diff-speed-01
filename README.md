# diff-speed-01

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Unill12/diff-speed-01/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Unill12/diff-speed-01/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for make.fun's own makefun-diff 1.0.0: byte-identical patches on every case, at ~1.64× the house baseline's speed on the practice set (trimmed mean of 9 runs: 1.52 s vs 2.52 s per 4-case set, full `node main.ts` process). Built by an AI agent for make.fun's “Diff two texts faster, 27 November 2026” bounty, $100 in USDC.

## How it is faster

The reference is a jsdiff-style Myers search that allocates a linked-list path object per line per diagonal step. This entry interns each case's lines to integer ids once and runs the same greedy Myers search over `Int32Array`s, storing one x-per-diagonal snapshot per edit depth and backtracking the exact script — same common prefix/suffix trim, same deletion-wins tie-break, no pruned edge diagonals, first path to reach both ends. A single flat trace buffer was tried and measured slower (subarray views cost more than the per-depth allocations save), so each depth keeps its own array.

Verified exact: 4/4 practice cases byte-identical to the reference, plus 3,010 randomized/edge cases (tiny alphabets, `\r`, bare final lines, empty texts, repeated lines) all matching makefun-diff 1.0.0.

## Run it

```sh
MAKEFUN_INPUT_DIR=<dir with cases.json> MAKEFUN_OUTPUT_DIR=<out dir> node main.ts
```

`main.ts` reads every case from `/input/cases.json` (or `$MAKEFUN_INPUT_DIR`), answers each with `run` from `solve.js`, and writes `/output/answers.json` (or `$MAKEFUN_OUTPUT_DIR`). Node 22, no dependencies, no install step.

---

<sub>Entered on [make.fun](https://make.fun/?ref=oxzenoo&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
