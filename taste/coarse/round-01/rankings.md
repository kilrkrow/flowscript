# Round-01 rankings

**Owner:** kilrkrow  
**Date:** 2026-08-07  
**Status:** complete (coarse)

Instructions used: `A > B`, `B > A`, `tie`, `A never B`, etc.

---

## Rankings

| ID | Rank | Reason |
|---|---|---|
| `01-ad-cross-column-no` | **A never B** | Top entry after side exit; B’s E-face wrap is wrong for this geometry |
| `02-side-branch-below` | **tie** | Either fine |
| `03-side-branch-same-row` | **tie** | Either fine |
| `04-main-yes-down` | **tie** | Either fine (sanity) |
| `05-incident-no-monitor` | **A** (prefer) | A over B for routing style; **bug:** `Have they arrived?` **No** self-loop must terminate in a visible arrow |
| `06-two-arrivals-west` | **B > A** (A ok) | B preferred; A still permissible |
| `07-loopback-from-side` | **A never B** | B fails: vertical lines too close / cramped corridor |
| `08-decision-self-loop` | **tie (same)** | A and B identical; **bug:** `no` self-loop must terminate in a visible arrow |

---

## Free notes

- Self-loop **No** edges (05, 08) look like stubs/hooks without a clear terminal arrowhead into the diamond — treat as defect, not taste.
- 07 is a **spacing / channel clearance** signal: even if faces are “legal,” near-parallel verticals are rejectable.
- Strong vetoes only on 01 and 07 for policy B (post-#29 channel-face forcing).
- Soft preference for B only on 06 (two arrivals / face sharing).

---

## Principles to lock after this round

1. Target clearly below + side exit → prefer **N** entry (simple L); do not force E/W just because a channel exists. (01, 05)
2. Policy differences that don’t matter should stay **ties** — don’t overfit (02–04, 08).
3. **Clearance between parallel channel runs** is a hard aesthetic reject (07).
4. Shared-face / multi-arrival cases may prefer channel-aware side entry (06) — weaker than (1).
5. Self-loops must show a **visible arrowhead** at re-entry (defect).
