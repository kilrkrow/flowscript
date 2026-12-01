# Process

## Each round

1. **Catalog** — scenarios with one clear question each.
2. **Render** — 2+ legal variants (same layout, different route policy when possible).
3. **Rank** — owner fills rankings (A>B, B>A, tie, or best/ok/no).
4. **Distill** — write/update `principles.md` (no fixture names in rules).
5. **Only then** — code or weight changes; lock a few oracle checks.
6. **Confirm pass** — re-render; owner okays without full re-rank.

## Ranking language

| Mark | Meaning |
|---|---|
| `A > B` | Prefer A |
| `B > A` | Prefer B |
| `tie` | Both fine |
| `A ok / B no` | A acceptable, B wrong |
| `both no` | Need another variant (note why) |

Optional one-line reason: `bends`, `wrong face`, `touching`, `clearer flow`, …

## Rules for “translation”

A ranking may become code only if we can state it as:

- a **score term** (e.g. prefer entry matching residual travel axis), or
- a **hard invariant** (e.g. no pierce, no stacked ports without spread)

Never: `if (scenario == 01-ad) …`.

## Coarse axes (round-01 targets)

1. Target **below** + source **side** → N vs E/W entry  
2. Target **same row** + source **side** → should prefer side entry  
3. Same-column forward → S→N (sanity)  
4. Loopback / upward  
5. Two edges sharing a face (stacking / touching)  
6. Decision self-loop vs second branch  

## Iteration

- **Coarse:** few scenarios, labeled policies, discover principles.  
- **Fine:** more density, holdouts, blind A/B, weight tuning.  
- Store every round under `coarse/round-NN` or `fine/round-NN` — never overwrite ranks; new round = new folder.
