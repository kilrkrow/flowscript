# Changelog

## Unreleased

- Layout v2: lines that run along the outside of a `#group` keep 16px from its border, twice the 8px they had, on all four sides. Lines that ran closer still, or on the border, move out too. When a step beside the group leaves no room for that, the gap between them widens. Diagrams without groups are drawn exactly as before.
- Line jumps: every place where two lines cross now gets exactly one bump. Before, a crossing in the first or last 5% of a line got none, so long lines lost bumps near their corners. When a corner, an arrowhead or another bump is in the way, the other line takes the bump. Lines sharing a trunk bump together, to the same side.
- Editor: a direction menu (top to bottom, left to right, bottom to top, right to left), and the theme menu now works on the file. Both show the diagram's `@direction` / `@theme` line, and picking an option writes that line, so typing and the menu always agree, Ctrl+Z undoes a pick, and the choice travels with the .flow file. "Diagram: Auto" removes `@theme` and follows the page's light or dark mode. A picked theme carries over to the next example, unless that example sets its own. Before, the editor ignored `@theme`. Left to right and right to left are off for swimlane diagrams, which v2 only draws as columns.
- Parser: an email address in an unquoted label (`Mail bob@example.com or phone`) stays part of the label instead of splitting the box in two. `@` starts an `@id` only at the beginning of a name or after a space. The editor's rename, autocomplete and highlighting follow the same rule.
- Layout v2, top-to-bottom diagrams without swimlanes: Start no longer sits clearly right of centre. The diagram is first laid out as before; when that puts Start's centre past two thirds of the diagram's width, it is laid out again with side branches (`no`/`false`, extra custom branches and side-steps) opening to the right, so Start ends up left of centre. Balanced diagrams, and diagrams already left, are drawn exactly as before. In the re-laid-out case a decision with three or more branches sends the first down and the rest out of its right tip on one shared line, each dropping to its own box with its label beside its own drop. Left-to-right, right-to-left and bottom-to-top diagrams, and swimlanes, are unchanged. (#78)
- Editor: a small version label at the bottom right.
- Connection ports for `#io` (parallelogram) and `#manual` (trapezoid) now meet the visible silhouette. Rectangular, circle and decision ports are unchanged. `#data`, `#note` and `#subprocess` still use bounding-box ports. Refs #1.

## 0.2.0

- Layout engine v2 is now the default for orthogonal routing, so existing diagrams will look different after upgrading. `@engine classic` or `render(src, { engine: 'classic' })` keeps the old layout. (#55)
- Package: TypeScript type definitions are now included. Earlier releases pointed to `dist/index.d.ts` but did not ship it.
- Live editor: save and export. Your diagram is kept in this browser and comes back on the next visit. Open… loads a .flow file. The Export menu has Copy .flow, Download .flow, SVG, PNG (1x or 2x), Copy image and Download all (a zip with the .flow, SVG and 2x PNG). Files are named after the diagram's title. Switching examples or opening a file asks first when your own work would be replaced.
- Layout v2 with groups: each `#group` gets its own rows with room for its title, so group boxes no longer overlap; a group title moves aside (and the box widens if needed) when an arrow crosses its title strip; branch labels stay off group borders and title strips. (#71)
- Editor: a Title snippet. Typing `---` on the first line, or `tit`/`title` on any line, offers it; it adds the `---` block at the top with `title`, `subtitle` and `author` to tab through (only the missing keys if the block exists). Inside the block, autocomplete suggests those keys. (#72)
- Site: new homepage in plain language. A "Which way in is right for you?" chooser, the bring-your-own-key demo linked from the top, an "Is my data safe?" section that matches what the code does, and a hosted-version preview.
- Generator (hosted): opens on a plain "New here? Press Load sample" note, folds the AI key settings away under "Drawing your own document? Add an AI key (optional)", and draws the examples straight away when opened as `/generate/#sample`.
- Site: new "Try it" page (`/try/`). Visitors say how comfortable they are, and each answer opens its own page: click-by-click walkthroughs of the real generator (`/start/`), the live editor, or the bring-your-own-key generator with the key settings open (`/generate/#key`). The homepage's try buttons go there.
- Site: `/start/` walks through every click of the generator for two cases, "I have a written document" and "I know the steps", with the click count, a time estimate, and the steps typed out as you watch.
- Generator: on narrow screens the input now stacks above the result.
- Site: the "tell me when it opens" sign-up now saves addresses through a small separate Worker (`workers/signup`) with its own D1 table. The BYOK relay stays storage-free.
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

