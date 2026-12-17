/**
 * The classic engine's tests pin `@engine classic`: layout engine v2 is the
 * default now (docs/layout-spec.md), and these suites cover the classic
 * grid/dagre engine and its router. Drop-in replacements for the imports.
 */
import type { FlowDocument } from '../../src/parser/ast.js';
import { layoutDocument as layoutAny } from '../../src/layout/dagre-layout.js';
import { render as renderAny, type RenderToSVGOptions } from '../../src/index.js';

export { getGridMeta } from '../../src/layout/dagre-layout.js';

export function layoutDocument(doc: FlowDocument): void {
  if (!doc.directives.some(d => d.key === 'engine')) doc.directives.push({ key: 'engine', value: 'classic' });
  layoutAny(doc);
}

export function render(source: string, options: RenderToSVGOptions = {}): string {
  return renderAny(source, { engine: 'classic', ...options });
}
