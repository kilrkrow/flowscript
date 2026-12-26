# FlowScript

Diagram-as-code for flowcharts — write readable `.flow` text, get production-quality SVG.

![FlowScript live editor showing a Security Incident response diagram](docs/screenshots/hero.png)

Flowchart tools are either click-heavy or locked into proprietary formats that break the moment someone opens them on a different machine. FlowScript compiles a human-readable DSL to clean SVG in milliseconds, and the output is a plain file that goes anywhere.

## What it does

- **Readable DSL** — decisions, branches, loops and swimlanes in indented text; no XML, no JSON, no drag
- **Live editor** — paste `.flow` source, see the diagram update in real time at [flowscript.foxanddoveconsulting.com/editor.html](https://flowscript.foxanddoveconsulting.com/editor.html)
- **Line jumps** — crossing paths get a small arc bump automatically so routes stay readable
- **MCP server** — `compile_flow` and `render_flow` tools let an LLM generate or iterate on diagrams
- **CLI** — `bun src/cli.ts <file.flow>` pipes `.flow` to SVG
- **Clean theme** — dark background, minimal palette, consistent spacing at any scale

## Quick start

Open the live editor — no install required:

[flowscript.foxanddoveconsulting.com/editor.html](https://flowscript.foxanddoveconsulting.com/editor.html)

To run locally:

```bash
bun install
bun src/cli.ts test/fixtures/incident-response.flow -o out.svg
```

Bun 1.x is the runtime. `npx tsx` works for one-off scripts if Bun is not available.

## Screenshots

The live editor with the Security Incident example loaded — left panel is `.flow` source, right panel is the rendered diagram.

## MCP server

```bash
bun src/mcp-server.ts
```

Exposes `compile_flow` (source to AST) and `render_flow` (source to SVG string). Compatible with Claude Desktop, Continue, and any MCP client.

## Building

```bash
bun run build          # compile library to dist/
bun run build:editor   # self-contained browser bundle
bun test               # run all tests
bun test --watch       # watch mode
```

## Commas

A comma is a separator only inside a `{ ... }` style block, or when it is followed by `->` or `~>` (a list of further targets, as in `A -> X, -> Y, -> Z`). Anywhere else, including inside a label, it is ordinary text, so `#note Omnisearch (installed, off)` is one note. A bare `A -> X, Y, Z` is not a fan-out; it is one target labelled `X, Y, Z`.

`@` starts an `@id` only at the beginning of a name or after whitespace, so an email address such as `bob@example.com` is ordinary label text.

## Comments

`//` starts a comment only at the beginning of a line or after whitespace. The rest of that line is a comment and is dropped.

`//` inside a token stays in the label. URLs such as `http://example.com` and tokens such as `a//b` are not treated as comments.

```
// A full-line comment
#start foo // an inline comment; the node label is "foo"
#start See http://example.com
#start a//b
```

## License

[Elastic License 2.0](LICENSE)

## Feedback

Questions, ideas and bug reports are welcome in [Issues](https://github.com/kilrkrow/flowscript/issues).

---

Built by kilrkrow · [Fox & Dove](https://foxanddoveconsulting.com) · more tools at [github.com/kilrkrow](https://github.com/kilrkrow)
