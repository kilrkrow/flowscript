# Coarse round-01 catalog

**Question for you:** For each scenario, which variant matches how *you* draw charts?

| ID | File | Axis (what we’re testing) |
|---|---|---|
| `01-ad-cross-column-no` | [scenarios/01-ad-cross-column-no.flow](scenarios/01-ad-cross-column-no.flow) | Cross-column **No**, target below-side: **N** entry (A) vs **E** entry (B) |
| `02-side-branch-below` | [scenarios/02-side-branch-below.flow](scenarios/02-side-branch-below.flow) | Minimal version of the same axis |
| `03-side-branch-same-row` | [scenarios/03-side-branch-same-row.flow](scenarios/03-side-branch-same-row.flow) | True side-by-side: entry should be lateral |
| `04-main-yes-down` | [scenarios/04-main-yes-down.flow](scenarios/04-main-yes-down.flow) | Sanity: happy path still S→N |
| `05-incident-no-monitor` | [scenarios/05-incident-no-monitor.flow](scenarios/05-incident-no-monitor.flow) | Real-ish: No to side column below |
| `06-two-arrivals-west` | [scenarios/06-two-arrivals-west.flow](scenarios/06-two-arrivals-west.flow) | Two edges into one side node (stacking) |
| `07-loopback-from-side` | [scenarios/07-loopback-from-side.flow](scenarios/07-loopback-from-side.flow) | Side-column decision, yes loops up to main |
| `08-decision-self-loop` | [scenarios/08-decision-self-loop.flow](scenarios/08-decision-self-loop.flow) | Self-loop **No** + forward **Yes** on same diamond |

## Variants

| Key | Meaning |
|---|---|
| **A** | Router at `c219814` (before issue #29 merge) |
| **B** | Router at current `master` (after #29) |

PNGs: `renders/<id>/A.png`, `renders/<id>/B.png`

## How to rank

Edit [rankings.md](rankings.md). One line per scenario is enough.
