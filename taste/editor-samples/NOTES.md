# Live editor sample notes (owner)

**Baseline render:** `taste/editor-samples/` @ `9d1e1c4`  
**Status:** frozen notes for fix work. Re-render after each slice; no merge without explicit OK.

## Dropdown samples

| Sample | Verdict | Notes |
|---|---|---|
| **registration** | Issues | **try again** and **resend** labels should sit at the **center of their primary path segment** (uniform label placement — P6). Not special-casing “no”. |
| **security** | **OK** | Positive reference; do not regress. |
| **benchmark** (grid) | Issues | (1) Explore Solo: if path interacts with retry region, exit **S**. (2) **Connection successful? Yes** must use a **separate channel** from anything involving **Onboarding Complete** — **no path overlap** (corrected: do *not* require “up the right side of the page”). (3) **Connection successful? No** → **left**, own path, no overdraw. Also audit possible phantom `#end` → remediation chain. |
| **benchmark-dagre** | Broken | No lines behind shapes; missing **No** label on Integrations working?; Review Integration Guide path missing arrowhead. |
| **minimal** | Issues | Like it? **No** → enter **N** of Try Again; Try Again → World exit **E** and **line-jump** over the No stem. |

## Label aesthetic (P6)

Prefer **uniform** placement on **comparable segments**: when edges share congruent runs (same axis, similar length, aligned starts), center each label on that segment so labels **line up**. Prefer center of the dominant segment over whole-path arc-length midpoint when those disagree.

## Orphans (EXAMPLES only, not in menu)

`deploy`, `support`, `swimlanes` — not required unless requested.
