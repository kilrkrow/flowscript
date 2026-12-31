# FlowScript layout engine v2: specification

Status: draft 1 (Dec 2026). Owner: kilrkrow. Engine code: `src/layout/v2/`.

The v2 engine replaces "place nodes with dagre or the grid engine, then bolt a
router on afterwards" with one engine that decides **where nodes go and how
edges will run at the same time**. Node placement exists to make the edges
straight; the router only has to pick between a handful of clean shapes.

The parser, AST, renderer, themes, editor and IDE features are unchanged. v2
writes the same outputs as the old engine (`node.x/y/width/height/labelLines`,
group and lane boxes, and a `Map<edgeId, RouteResult>`), so `renderSVG` draws
either engine's result.

## 1. Switching engines

| How | Effect |
|---|---|
| (nothing) | v2, the default since Dec 17 2026 (`@routing bezier`/`polyline` documents keep classic) |
| `@engine classic` | old engine (grid / dagre + router) |
| `@engine v2` | v2, even with non-orthogonal `@routing` |
| `render(src, { engine: 'classic' })` | API override (wins over the directive) |
| Live editors | always pass `engine: 'v2'`; they offer no engine choice |

Milestones: tag `milestone/layout-v2-optin` (commit 45b6c6c, v2 opt-in) and
`milestone/layout-v2-default` (v2 default).

## 2. Inputs the engine must handle (feature inventory)

Taken from `src/layout/*`, `test/*.test.ts` and `test/fixtures/*.flow`.

| Feature | Source syntax | Fixtures |
|---|---|---|
| Shapes: start, end, process, subprocess, decision, io, data, circle, note, manual, delay | `#start`, `#decision`, … | all |
| Implicit chaining (indentation / declaration order) | plain lines | all |
| Explicit edges, labelled edges | `A -> B`, `A -> B: "text"` | registration, line-jumps |
| Decision branches with conditions | `-> yes: X`, `-> 'no' X`, custom (`high`, `low`) | multi-branch-decision, swimlanes |
| Retry / loop-back edges, dashed | `~> X`, labels `try again`/`resend` | retry-edges, learning-flow |
| Back-edges (target above source) | any edge closing a cycle | decision-back-edges, incident-response |
| Self-loops | `A -> A` | self-loop |
| Duplicate edges between the same pair | | duplicate-edges |
| Several independent flows in one diagram | | security-sop (kilrkrow's SOP), textografo-benchmark |
| Shared merge targets (End reached from many places) | | security-sop, learning-flow |
| Groups (cluster box with header) | `#group` | grok-gsoc, user-request, textografo-benchmark |
| Swimlanes (vertical lane columns) | `#lane` | swimlanes |
| Direction TB / LR / BT / RL | `@direction` | (TB in all fixtures) |
| Spacing | `@spacing N` | |
| Corner radius | `@corner-radius N` | |
| Routing style orthogonal / bezier / polyline | `@routing` | |
| Line jumps (arc bump where edges cross) | `@line-jumps on/off` | line-jumps |
| Label auto-wrap | automatic | security-sop |
| `@layout grid|dagre` | classic-only switch, ignored by v2 | textografo-benchmark-dagre |

## 3. Aesthetic rules (hard requirements: "normal Visio")

"Technically legal" (no edge through a box) is the floor, not the goal. Each
rule below is a hard requirement; the test suite checks every one that can be
checked from geometry (`test/helpers/v2-aesthetics.ts`).

- **A1 Center ports only.** An edge leaves or lands on the exact center of a
  box side. Never slide along a face to save a bend. (Swimlane / >4-edge
  overflow is the only exception, see A4.)
- **A2 Diamond tips.** Decisions exit only from a tip (S, E or W). N is
  inbound only.
- **A3 Columns.** A node sits directly under its parent so the edge between
  them is one straight vertical. Chains stay in one column. Different flows
  get their own columns, side by side.
- **A4 One edge per side.** A side carries one exit, or inbound edges, never
  both. A second edge that would use a taken side switches to another free
  side instead of sharing or sliding. Only when all usable sides are taken do
  inbound edges share a side, and then they share its center point (a clean
  join, see A6).
  Exception, TB without swimlanes whose Start sat right of centre only (issue #78): a decision with three or more forward
  branches sends the first one down and the rest out of its East tip. Those
  branches may share the East tip and one horizontal line out of it; each
  then drops to its own box, and its label sits beside its own drop, never
  on the shared line.
- **A5 Minimal bends.** Prefer, in order: straight; one bend (L); two bends
  (Z or U through a channel). Never more than needed, never a jog of a few
  pixels.
- **A6 Tidy merges.** Edges into a shared target (End) arrive on different
  sides where they can (N, then W/E toward the source). When two must share
  a side, the first keeps the arrow and the other stops where it meets that
  line (a T-join, no second arrowhead), so no two lines run on top of each
  other.
- **A7 Side-step merges.** When a decision's branch B goes to one node and
  comes straight back to the other branch's target T (`D -no-> B -> T`,
  `D -yes-> T`), B sits on the **same row as T**, beside it. D's branch to T
  runs straight down; D's other branch leaves its tip, turns down and enters
  the **top center** of B; B leaves the side facing T and enters T's side
  center with one straight horizontal. In TB without swimlanes whose Start sat right of centre (issue #78) B sits to the
  **right** of T, so D's branch to B leaves the East tip and B's left side
  feeds T's East side. In LR, RL, BT and diagrams with swimlanes, B sits on the side of its label as
  before ("no" → West). (kilrkrow's example, TB: "no" from "Pre-registered in
  Visitor System?" → top of "Employee registers visitor", whose left side
  feeds "Show government ID".)
- **A8 Branch sides.** `yes`/`true` goes straight down.
  - **TB without swimlanes whose Start sat right of centre (issue #78):** every other branch goes East, so the re-layout moves Start left of
    centre and the main path runs down the left side: `no`/`false`, extra
    custom branches and a side-stepped branch (A7) all open to the right.
    Loop-back lines may still run in a channel left of the main column.
    "Right of centre" is decided from the diagram's shape, not its name: the
    diagram is laid out with the unchanged rules first, and Start counts as
    right of centre when its centre lies past two thirds of the width spanned
    by all boxes. Otherwise the first layout is kept, so balanced diagrams
    (flow down the middle) and diagrams already left are drawn as before.
  - **LR, RL, BT, and diagrams with swimlanes:** unchanged. `no`/`false` goes West. In a side-step (A7)
    the branch that goes straight to the shared target T goes down; the
    side-stepped branch goes West if it is `no`, East if it is `yes`. Extra
    custom branches go W, then E.
- **A9 Loops.** Back-edges leave a side, run up a channel outside every box
  they pass, and land on the target's side center facing that channel
  (U shape, two bends). They never cut back through the column.
- **A10 Labels wrap.** Box labels over 32 characters and diamond labels over
  20 wrap onto balanced lines; the box grows taller, not wider.
- **A11 Branch labels.** `yes`/`no` sit next to the tip they leave from,
  beside the line, not on top of another edge.
- **A12 No overlap.** No two edges run on top of each other (except a join
  into the same target per A6). Parallel edges in one channel get separate
  tracks.

Correctness invariants from `CLAUDE.md` (no pierce, finite coordinates, no
port stacking) still hold.

## 4. Algorithm

Pipeline: `size → rank → order/columns → rows → route → labels → jumps`.

### 4.1 Size
Every node is measured once (balanced wrap, A10) before placement, using the
same metrics as the renderer (13px font, 0.58em per char, 1.3 line height).
Nodes never resize later.

### 4.2 Rank (rows)
1. Back-edges: DFS from the roots in declaration order; an edge to a node on
   the DFS stack is a back-edge. Retry edges (`~>`) are always back-edges if
   they point at an ancestor.
2. Longest-path ranking over forward edges (rank = max(pred rank + 1)).
3. Side-step rule (A7): for decision D with branch targets B and T where B's
   only predecessor is D and B's only successor is T, rank(B) = rank(T), and
   the edge B→T is a same-row edge.

### 4.3 Columns (tidy tree with contours)
1. Spanning tree: each node's tree parent is its forward predecessor on the
   row just above (declaration order breaks ties). Side-stepped B's parent is D.
2. Child order: one child is the "through" child placed directly below
   (x offset 0). Others are side children, West or East per A8: East in TB without swimlanes whose Start sat right of centre,
   West first in LR, RL and BT. Several children placed East are packed one
   after another, each further right.
   Non-decision nodes with several children keep the first below and put the
   rest East (a second flow).
3. Bottom-up, each subtree is laid out relative to its root, keeping a
   per-row left/right contour. Side children are packed against their
   siblings' contours with `COL_GAP`. The vertical drop of a branch edge
   (rows between the parent and the child) is added to the child's contour
   so nothing else is placed on that line.
4. Roots (independent flows) are packed left to right the same way.

### 4.4 Rows (y)
Row height = tallest node in the row; nodes are vertically centered in their
row so same-row horizontals are straight. Row gap = `ROW_GAP`, plus extra
tracks when more horizontal edge segments need the gap.

### 4.5 Route (shape search over center ports)
Edges are routed in order: tree edges, same-row edges, forward merges,
back-edges, self-loops. For each edge, every (exit side, entry side) pair
allowed by A1–A4 produces candidate paths: straight, L, Z through a row-gap
or column-gap track, U through an outer channel. Each candidate is rejected
if it pierces a box, overlaps an existing edge (A12) or leaves a side the
wrong way; the rest are scored:

`cost = 1000·bends + length + 400·crossings + side penalties`

Side penalties encode A2/A4/A6/A8 (taken side, N exit on a diamond, `no`
leaving away from its target: in a TB diagram re-laid out by issue #78, `no` leaving West when its target is
not to the West; in TB diagrams that keep the master layout, and in LR, RL, BT and swimlane diagrams, `no` leaving East when its target is not
to the East). For the A4 exception, a further branch of a decision in a TB diagram re-laid out by issue #78 with
three or more branches may leave an East tip that another branch already
uses. The cheapest candidate wins and its sides are
reserved. Tracks inside a gap are allocated so parallel segments never
coincide.

### 4.6 Labels and jumps
Branch labels sit 6px off the first segment, 16px from the tip (A11).
Free-text labels go at the midpoint of the longest segment. Line jumps reuse
the classic post-pass.

### 4.7 Groups, lanes and other directions
- **Groups:** members are kept in contiguous columns; the group box is the
  members' bounding box plus padding and a header.
  A line running along the outside of the box keeps `GROUP_CLEAR` (16px) from
  the border on every side: tracks and outer channels start there, and a
  closer line costs `NEAR_GROUP` (less than a crossing or a bend, so it may
  still happen in a crowded gap). `NEAR_BOX` keeps that line off the boxes
  across from the group. If lines are still too close, the diagram is laid out
  once more with wider gaps beside its groups.
- **Lanes:** a lane is a column. Each node's column is fixed to its lane;
  two nodes of one lane on one row push the later one down a row.
- **LR / RL / BT:** placement runs in TB space with width/height swapped,
  then coordinates are rotated/mirrored; the router runs in final space.

## 5. Stale classic rules NOT carried over
- Keeping dagre's off-center bend points.
- Sliding ports along a face to save a bend.
- Near-zero cost for off-center landings.
- A fixed 16px same-face offset for a second edge.
- `edgeIndex % 4` channel spreading.

## 6. Testing
- `test/v2-engine.test.ts`: every fixture routes with zero violations of
  A1, A2, A4, A12 and the CLAUDE.md invariants; targeted tests for A7 (kilrkrow's
  SOP) and A9.
- `scripts/compare-engines.ts`: renders every fixture with both engines into
  `test/output/compare/*.png` side by side.
- kilrkrow's bar: rebuild `editor/` and `docs/` bundles, open his exact SOP in
  the branch preview with the v2 engine selected, and review the image.

## STATUS (resume notes)

Kept current so a resumed run can pick up. Branch `claude/project-thread-rh144g`
(built on PR 54's branch, so it includes the dagre-router, the
route-invariants validator and label wrapping).

- [x] Spec drafted
- [x] v2 engine in `src/layout/v2/engine.ts`, behind `@engine v2` /
      `render(src, { engine: 'v2' })`. Hooks: `layoutDocument` (dagre-layout.ts)
      calls `layoutV2`, `routeEdges` (router.ts) returns the routes v2 made.
- [x] Tests: `test/v2-engine.test.ts` (A1, A2, A4, A5, invariants on every
      fixture; A3/A7/A10 on kilrkrow's SOP). Full suite green.
- [x] Side by side: `bun scripts/compare-engines.ts` writes
      `test/output/compare/<fixture>.html` (classic | v2).
- [x] Editor "Layout" dropdown (docs/editor.html, editor/index.html), also
      `?engine=v2`; both bundles rebuilt.
- [x] Checked kilrkrow's SOP in the Cloudflare preview (Layout: v2), Dec 17. PR #55 (stacked on #54).
- [x] kilrkrow approved the v2 look ("Beautiful", Dec 17). v2 is now the default;
      classic tests pin `@engine classic` via `test/helpers/classic.ts`.
- [x] A6 merges are T-joins (`RouteResult.noArrow`), fixing End's shared left side.

Known gaps / next steps:
- The classic validator's "share a port/trunk" check is relaxed for v2
  T-joins in the v2 test only.
- Groups: the box is drawn around members but nothing stops a non-member
  from sitting inside it.
- LR/RL/BT are implemented by rotating the TB placement; no fixture covers
  them yet.
- Speed: ~120 ms warm for the SOP (classic ~50 ms). Candidate search could
  be narrowed further if the editor feels sluggish.
