# Changelog

## Unreleased

- Parser: `A -> Target: "label"` is a labelled edge even when `Target` is a short name that isn't declared yet. Before, the short name was read as a branch condition and the label became a node. (#68)
- Parser: indented `->` lines under any node now fan out from it, as they already did under `#decision`. Before, they chained head to tail (`Root -> X`, `X -> Y`). (#43)
- Parser: a line with an inline arrow (`A -> B`, `#data Root -> X`, `@r Root -> X`) no longer adds a reverse edge from the arrow target back to the node, and keeps the edge from the previous line. (#45)
- The diagram title is drawn on the diagram: `title`, `subtitle` and `author` from the `---` block, top left by default. `@title-position` (top-left, top-center, top-right, bottom-left, bottom-right, none) or the `titlePosition` render option moves or hides it, and the editors have a Title menu. (#30)
- Treat a comma as label text unless it is inside a style block or it precedes `->` or `~>` (so `#note Omnisearch (installed, off)` is one node).
- An `@id` that starts a line now refers to its declared node.
- Editor: the layout engine choice is gone; the live editors always use layout engine v2. The classic engine stays in the library and `@engine classic` still works through the API and CLI.
- Editor: more examples. Swimlanes, groups, every shape, left to right, a three-way decision and edge labels, each laid out cleanly by v2. The duplicate "SaaS Onboarding (Dagre)" example is gone.
- Themes: three new built-in themes, `indigo` (white with indigo lines and text), `mono` (black on white, prints cleanly) and `blueprint` (pale blue on navy), in the editor's theme menu and as `@theme` values.
- Themes: `group.labelColors` and `lane.labelColors` set the group and lane header text colors. `clean-dark` now uses light label colors, so lane names are readable on the dark background.
- Editor: live rename. Click or arrow into a shape name that appears more than once and every spelling is outlined; typing changes them all (Esc edits just that one). F2 renames with a check that the diagram's arrows stay the same. Toggle with the chip at the bottom right of the editor. (#18)
- Editor: autocomplete for shape names after `->` / `~>` / conditions, `#shape` keywords, `@` directives and their values, and `@id` aliases. Ctrl+Space on a plain line suggests existing names.
- Editor: go to definition (F12), find references (Shift+F12), occurrence highlight, hover, a warning for near-duplicate names with a quick fix, and a hint for shapes no arrow leads to.
- Library: `parseDetailed()` and `analyze()` report where every label and `@id` is spelled.

## 0.1.1

- Fix an infinite loop in the lexer when a label contains `//` (for example a URL such as `http://example.com`, or an inline comment).
- Fix an infinite loop in style-block parsing when a `{...}` block contains a nested `{` or any unexpected token.
- Comment rule: `//` starts a comment only at the beginning of a line or after whitespace. `//` inside a token (for example `http://example.com` or `a//b`) stays part of the label. Tokenizer and parser loops that make no progress now advance or throw a bounded parse error.

