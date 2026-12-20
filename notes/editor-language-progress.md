# Editor rename-all + autocomplete: progress notes

Plan (approved by kilrkrow 2026-12-17): https://claude.ai/artifact/ENtyCGZ8BLqwSkyDxrsJmj
Branch: claude/project-thread-d57h78. Issue #18.

These notes let a resumed session continue. Update after each step.

## Done
- Phase 1: `parseDetailed()` in src/parser/parser.ts records label + @id spans.
  `src/language/` holds pure TS: analyze.ts (index, symbolAt, linkedRanges),
  rename.ts (renameAt with re-parse check), complete.ts, diagnostics.ts.
  Exported from src/index.ts. Tests: test/language.test.ts.

- Phases 2-4: editor/flowscript-language.js (own live-rename session, not
  Monaco linkedEditing, which drops the session when a space is typed at the
  end of a name). Wired into all three editor pages; server serves
  /flowscript-language.js; Dockerfile copies it. Bundles rebuilt.
  Local Playwright checks passed on editor/, docs/ and server /editor
  (scripts were in /tmp, not committed).

## Next
- (done) Phase 2-4 glue: editor/flowscript-language.js (shared Monaco providers),
  copied to docs/ and served by server/ at /flowscript-language.js.
  Wire into editor/index.html, docs/editor.html, server/ui/editor.html.
- Rebuild bundles: `bun run build:editor` then copy editor/flowscript.js to docs/.
- Live rename rule: linked ranges only when the model version equals the
  "settled" version (settled on explicit cursor moves or 1 s idle), so typing
  a new name that prefixes an existing one never renames it.
- PR, then test the Cloudflare preview editor with
  /mnt/project-files/scope-bot/workplace-security-example.flow.

## Status (2026-12-17)
- PR #56 open. Cloudflare branch preview:
  https://claude-project-thread-d57h78.flowscript-272.pages.dev/editor.html
- Verified on the preview with the Workplace Security SOP: live rename of
  "Issued temporary badge & parking permit" updated all 3 spellings, diagram
  kept 25 nodes / 31 edges; autocomplete after `->` listed the renamed shape.
- Remaining: kilrkrow's review and merge. Known unrelated bug: `-> @id` in an
  indented decision branch creates a phantom node labelled with the node id.
