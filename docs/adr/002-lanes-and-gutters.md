# ADR 002 — Lanes and Gutters

**Date:** 2026-08-21
**Status:** Outdated. Kept as a record; not built and not planned.
**Update 2026-12-26:** This proposal is for the classic engine. Layout engine v2, now the default, solves the problem
it describes in a different way: `bun scratch/check-overlap.ts` shows the three `cber-*` fixtures went from 19
overlaps to 1 (32px, two arrows leaving the same box). The numbers below describe the classic engine.
**Supersedes:** ADR 001 items 1 and 4 (folds them into one mechanism)
**Context:** Real-world FDA SOPP documents rendered badly. Investigation found the
cause was not the router's decision logic but the absence of any allocation model
for edge runs in transit.

---

## The finding

The six invariants in CLAUDE.md cover segment-vs-node (1) and two edges at one
port (4). **Nothing covers two parallel edge runs overlaying each other in open
space** — which is the failure that actually destroys information, because two
edges render as one line.

Measured across the fixture corpus (`scratch/check-overlap.ts`):

| fixture | vertical | horizontal | longest |
|---|---|---|---|
| `cber-grok` | 6 | 2 | **1489px** |
| `cber-shortage` | 5 | 3 | 396px |
| `cber-sopp8506` | 3 | 0 | 201px |
| `swimlanes` | 2 | 1 | 205px |
| `textografo-benchmark` | 1 | 1 | 42px |
| `learning-flow` | 0 | 1 | 46px |
| *(9 other fixtures)* | 0 | 0 | — |
| **total** | **17** | **11** | |

Synthetic fixtures are near-clean; every real-world document is dirty. The corpus
does not reach the failure mode.

### This is already owner-ranked

`taste/principles.md` (branch `taste-p6-label-longest-segment`):

> **P3 — Parallel-channel clearance (strong reject).** Near-parallel vertical
> segments in a tight corridor are **never** acceptable, even if ports are
> "correct." *Mechanism later: min gap between co-running channel segments.*

P3 is ranked second only to P5 (visible-arrow defect). This ADR is P3's mechanism.

**Important:** P3 rejects *cramped*, not merely *coincident*. Clearance is a taste
parameter; `SPREAD = 14` may itself be below threshold. The detector must test
clearance, not coincidence.

---

## Vocabulary

| term | definition | can overlap? |
|---|---|---|
| **gutter** | node-free corridor between two adjacent columns (vertical) or rows (horizontal); has position and **width** | n/a |
| **lane** | one centreline inside a gutter | never — by definition |
| **run** | maximal straight segment of an edge, occupying a lane | **this is what we prevent** |

`gutterWidth = (lanes − 1) × pitch + clearance`

Avoid "line" in the spec — overloaded by SVG. Use **run**.

The rule, stated as allocation rather than geometry:

> **No two runs occupy the same lane over overlapping extent.**

Allocation rules are satisfied by construction. Geometric rules must be checked
and repaired. This is why the framing matters.

---

## Current state, by axis

The two axes are in very different shape. This was the main surprise.

| | vertical runs | horizontal runs |
|---|---|---|
| corridor exists? | yes — `SIDE_CHANNEL = 40` | **no** — `ROW_GAP = 60` is spacing, not a reserved corridor |
| lane mechanism? | yes, broken — `edgeIndex % 4` | **none** |
| work required | **repair** | **new construction** |

`SPREAD` is applied to a *x* coordinate at 6 sites and to a *y* coordinate at
**zero**. Greps for `channelY` / `laneY` / `rowChannel`: no matches.

Every horizontal-run y is a pure function of node geometry:

```ts
gapY = from.y ± from.height/2 ± 30    // source node only
midY = exit.y + dy/2                  // the two ports only
```

Five sites, none taking an edge index or occupancy state. Collisions are therefore
**deterministic, not incidental** — two edges in the same situation compute the
same y by construction.

### Two distinct horizontal holes

1. **`gapY`** — pure function of the source node; no per-edge variation at all.
2. **Port-y** — a face's port is a single point at its centre, so two edges using
   the same face share a y. Port reservation would spread them, but it only
   compares *same-role* ports; an **entry and an exit at the same point is legal
   today**. This is a second hole in invariant 4, independent of run overlap.

Worked example (`cber-grok`), the two halves stacked:

```
n6 "PSC evaluates"       centre (0, 443.5)  →  x −100..100
n5 ".hhs.gov or phone)"  centre (0, 687)    →  x −100..100

A: .hhs.gov → PSC   (−100,687) → (−510,687) → (−510,444) → (−100,444)
B: PSC → .hhs.gov   (−100,444) → (−468,444) → (−468,635) → (0,635) → (0,659)
```

A *ends* at exactly the point B *starts* from — n6's west-face centre — then both
run along `y=444` for 368px. Note the asymmetry: their **vertical** legs are 42px
apart (3 × SPREAD, separated by the existing mechanism); their **horizontal** legs
are collinear (no mechanism).

---

## Why this collapses to one pass

The instinct "bump gutters, then relayout" is right about the feedback but
overestimates the cost. **Bumping a gutter is a rigid translation, not a
re-layout.** Widen gutter *k* by δ and every column outboard of *k* shifts by δ.
Unchanged: node `y`; row and column assignments; skip/local classification; port
reservations; lane assignments.

The one function that looked like a geometric feedback edge,
`anyNodeBetweenSourceAndChannel`, compares **column x values** — an ordering
predicate. Bumping changes gaps, never order, so it is invariant under bumping too.

**Lane demand is topological, not geometric.** Nothing learned by widening changes
what was needed. So there is no fixed point to iterate toward:

```
place into (row, column)     ← topology, no pixels
classify edges
assign gutter + lane         ← interval coloring, exact
   ↓ demand now known
size gutters, assign pixels  ← cursor sweep with real widths
route
```

### Lane assignment is exact, not heuristic

Two runs need different lanes **iff their extents overlap**. That is interval-graph
coloring. Interval graphs are perfect, so a greedy sweep — sort by start, assign
lowest free lane, release on end — yields the *provable minimum* lane count in
O(n log n).

Measured demand (max overlap depth per gutter):

| fixture | maxOverlap | |
|---|---|---|
| `decision-back-edges`, `incident-response`, `registration` | 1 | 3 lanes of width wasted |
| `learning-flow` | 2 | |
| `cber-sopp8506` | 3 | |
| `cber-grok`, `cber-shortage` | 4 | at ceiling, no headroom |
| `textografo-benchmark-dagre` | **5** | **exceeds `% 4` — guaranteed collision** |

`edgeIndex % 4` is simultaneously too fat (11 of 17 fixtures need 1–2 lanes and
are charged for 4) and too thin (one already exceeds it). Crucially, coloring
lets runs *reuse* a lane where extents are disjoint — that is what keeps diagrams
narrow, and it is the half `% 4` cannot express.

---

## Plan

### Phase 0 — Detector (do first)

Promote `scratch/check-overlap.ts`, `check-invariants.ts`, `check-ports.ts` into
`validateRoutes(doc, routes)`.

- **Invariant 7 — no collinear overlap**, both axes. Test *clearance* against a
  taste threshold, not coincidence (P3).
- **Invariant 4a** — extend port stacking to compare entry-vs-exit, not only
  same-role.
- Wire into `bun test` over the whole corpus.

Cheaper than ADR 001 assumed (~40 lines produced the tables above) and needs none
of the owner review time the oracle corpus does. It is the safety net for
everything below.

### Phase 1 — Vertical lanes (repair)

Replace `edgeIndex % 4` with interval coloring. `GridChannels` gains lane state:

```ts
channel = { centre: number, lanes: number, pitch: number }
laneX(channel, slot) = centre + (slot − (lanes−1)/2) * pitch
```

The 22 `channelX = …` sites keep deciding *which channel* — a legitimately hard
topological question. They stop inventing a pixel value. This also dissolves the
"`predictSkipDirs` and `routeGridSkip` must agree" hazard: they agree on a channel
*identity*, and the pixel is resolved once, later, by a function neither calls.

### Phase 2 — Horizontal lanes (new construction)

Row gaps become real corridors. `gapY` / `midY` take a lane instead of a constant,
and row height becomes demand-driven:

```
rowHeight = max(tallestNode, lanes × pitch + clearance)
```

Same coloring, transposed — but the corridor must be *created*, not resized. This
is the larger of the two phases and covers the majority of what real documents hit.

### Phase 3 — Port roles

Spread entry and exit ports on the same face. Closes hole 2 above and prevents
runs from being collinear at birth, before lanes ever see them.

### Phase 4 — Demand-sized gutters

`SIDE_CHANNEL` becomes a per-gutter width fed by Phase 1/2 lane counts.
`finalizeColumns()` is already a cursor sweep — it only needs real widths instead
of the constant. One line, plus the demand pass.

### Phase 5 — P6 labels (last)

`getPathMidpoint()` already implements 50%-by-arc-length correctly on all
orthogonal routes. Audit of 107 labelled edges: 6% overhang a corner, 2% land on
a too-short segment. **Every failure correlates with label length, not path shape.**

So do *not* adopt "longest segment" (as the branch name proposes) — it relocates
all 107 labels to fix 6 and pushes labels off the visual middle everywhere. Keep
50% as the target; add a fit constraint: slide to the nearest position whose host
segment can contain the label box.

Deferred to last because labels inherit route instability — the `noncompliance`
label moved 672px between two builds with no label-code change at all.

---

## Corpus gap

Nine of seventeen fixtures have zero overlaps and none reach level-2 columns. The
synthetic corpus systematically misses the failure modes real documents produce.
Any oracle corpus must include at least one real converted document.

---

## What not to do

- Do not switch label placement to longest-segment (measured; fixes 6, harms 107).
- Do not iterate the layout loop to a fixed point — bumping is order-preserving,
  so demand does not change. One pass.
- Do not tune `SPREAD` as a fix. It is the wrong *kind* of thing; the number
  should fall out of lane demand.
- Do not treat the horizontal axis as "the vertical fix, transposed." Vertical is
  a repair; horizontal has no corridor to repair.
