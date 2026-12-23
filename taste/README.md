# Routing taste oracle

Capture **your** chart style so routing can follow principles, not one-off issue patches.

## Coarse → fine

| Phase | Goal | What you do | What we store |
|---|---|---|---|
| **Coarse** | Big axes (entry face, bends, stacking) | Rank A/B (or best/ok/no) | Principles draft |
| **Medium** | Conflicts between principles | Rank hard cases | Weight priorities |
| **Fine** | Edge cases, dense fixtures | Spot-check oracles | Locked tests + scorer weights |

Do **not** implement router changes mid-round. Finish a ranking pass → extract principles → *then* code.

## Layout

```
taste/
  README.md                 ← you are here
  process.md                ← how rounds work
  principles.md             ← living taste spec (filled after rankings)
  coarse/
    round-01/               ← first coarse batch
      catalog.md
      rankings.md           ← YOU fill this
      scenarios/*.flow
      renders/<id>/{A,B}.{svg,png}
  scripts/
    render-round.mjs        ← regenerate renders for a round
```

## Variant keys (round-01)

| Key | Router | Intent (coarse labels, not sacred) |
|---|---|---|
| **A** | pre-#29 (`c219814`) | Residual vertical → often **N** entry after side exit |
| **B** | current `master` (post-#29) | Channel-facing **E/W** entry for cross-column |

Later rounds can add C/D (other policies) or go blind.

## Quick start

1. Open `coarse/round-01/catalog.md` and the PNGs under `renders/`.
2. Fill `coarse/round-01/rankings.md`.
3. Say when done — we distill into `principles.md` and plan the next finer round.
