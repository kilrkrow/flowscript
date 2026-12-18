# Changelog

## Unreleased

- Site: new homepage in plain language. A "Which way in is right for you?" chooser, the bring-your-own-key demo linked from the top, an "Is my data safe?" section that matches what the code does, and a hosted-version preview.
- Generator (hosted): opens on a plain "New here? Press Load sample" note, folds the AI key settings away under "Drawing your own document? Add an AI key (optional)", and draws the examples straight away when opened as `/generate/#sample`.
- Site: new "Try it" page (`/try/`). Visitors say how comfortable they are, and each answer opens its own page: a plain "how it works" page (`/start/`) that leads to a guided first flowchart (`/generate/#guide`), the live editor, or the bring-your-own-key generator with the key settings open (`/generate/#key`). The homepage's try buttons go there.
- Generator (hosted): `/generate/#guide` shows only a steps box, three numbered tips, a visitor check-in example and one "Draw my flowchart" button. The key, sample and tab controls are hidden. On narrow screens the generator now stacks the input above the result.
- Site: the "tell me when it opens" sign-up now saves addresses through a small separate Worker (`workers/signup`) with its own D1 table. The BYOK relay stays storage-free.
- Editor: live rename. Click or arrow into a shape name that appears more than once and every spelling is outlined; typing changes them all (Esc edits just that one). F2 renames with a check that the diagram's arrows stay the same. Toggle with the chip at the bottom right of the editor. (#18)
- Editor: autocomplete for shape names after `->` / `~>` / conditions, `#shape` keywords, `@` directives and their values, and `@id` aliases. Ctrl+Space on a plain line suggests existing names.
- Editor: go to definition (F12), find references (Shift+F12), occurrence highlight, hover, a warning for near-duplicate names with a quick fix, and a hint for shapes no arrow leads to.
- Library: `parseDetailed()` and `analyze()` report where every label and `@id` is spelled.

## 0.1.1

- Fix an infinite loop in the lexer when a label contains `//` (for example a URL such as `http://example.com`, or an inline comment).
- Fix an infinite loop in style-block parsing when a `{...}` block contains a nested `{` or any unexpected token.
- Comment rule: `//` starts a comment only at the beginning of a line or after whitespace. `//` inside a token (for example `http://example.com` or `a//b`) stays part of the label. Tokenizer and parser loops that make no progress now advance or throw a bounded parse error.

