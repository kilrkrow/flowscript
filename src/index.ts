/**
 * FlowScript — Public API
 * 
 * This is the main entry point. Consumers import from here.
 * All platform-specific I/O lives in the CLI or wrapper layers.
 * 
 * Usage:
 *   import { parse, layout, route, renderSVG } from 'flowscript';
 *   const doc = parse(sourceText);
 *   layout(doc);
 *   const routes = route(doc);
 *   const svg = renderSVG(doc, routes, { theme: cleanTheme });
 */

export { parse, parseDetailed } from './parser/parser.js';
export type { FlowDocument, FlowNode, FlowEdge, FlowGroup, FlowLane, Directive, ShapeType } from './parser/ast.js';
export { layoutDocument as layout } from './layout/dagre-layout.js';
export { routeEdges as route } from './layout/router.js';
export type { RouteResult } from './layout/router.js';
export { renderSVG } from './render/svg.js';
// Store-only zip writer, used by the live editor's Download all.
export { zipStore, type ZipFile } from './zip.js';
export type { WatermarkConfig, TitlePosition } from './render/svg.js';
export { TITLE_POSITIONS } from './render/svg.js';
export { jsonToFlow } from './compiler/json-to-flow.js';
export type { JsonGraph, JsonNode, JsonEdge } from './compiler/json-to-flow.js';
export { cleanTheme } from './themes/clean.js';
export { cleanDarkTheme } from './themes/clean-dark.js';
export { indigoTheme } from './themes/indigo.js';
export { monoTheme } from './themes/mono.js';
export { blueprintTheme } from './themes/blueprint.js';
export { resolveTheme, listThemes } from './themes/index.js';
export type { Theme } from './themes/clean.js';

// Editor language support (rename, autocomplete, hints) — used by the Monaco editors
export {
  analyze, symbolAt, occurrencesOf, definitionOf, linkedRanges, textAt,
  renameAt, applyEdits, needsQuotes,
  completionContext, completionCandidates,
  diagnose, describeNode,
  directiveValue, setDirective, hasLanes,
} from './language/index.js';
export type { FlowIndex, FlowSymbol, SourceRange, TextEdit, RenameResult, CompletionContext, CompletionCandidate, FlowDiagnostic } from './language/index.js';

// Convenience: full pipeline in one call
import { parse } from './parser/parser.js';
import { layoutDocument } from './layout/dagre-layout.js';
import { routeEdges } from './layout/router.js';
import { renderSVG } from './render/svg.js';
import { cleanTheme, type Theme } from './themes/clean.js';
import { resolveTheme } from './themes/index.js';
import { getDirective } from './parser/ast.js';
import type { WatermarkConfig, TitlePosition } from './render/svg.js';

export interface RenderToSVGOptions {
  theme?:     Theme;
  padding?:   number;
  watermark?: WatermarkConfig;
  /** Layout engine: 'v2' (default for orthogonal routing) or 'classic'. Overrides `@engine`. */
  engine?:    'classic' | 'v2';
  /** Where the frontmatter title goes. Overrides `@title-position`; default 'top-left'. */
  titlePosition?: TitlePosition;
}

/**
 * One-shot render: DSL text → SVG string.
 */
export function render(source: string, options: RenderToSVGOptions = {}): string {
  const doc = parse(source);
  if (options.engine) {
    doc.directives = doc.directives.filter(d => d.key !== 'engine');
    doc.directives.push({ key: 'engine', value: options.engine });
  }
  layoutDocument(doc);
  const routes = routeEdges(doc);
  // Theme priority: explicit option → @theme directive → 'clean' default
  const theme = options.theme ?? resolveTheme(getDirective(doc, 'theme', 'clean'));
  return renderSVG(doc, routes, {
    theme,
    padding:   options.padding ?? 40,
    watermark: options.watermark,
    titlePosition: options.titlePosition,
  });
}
