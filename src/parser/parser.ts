/**
 * FlowScript Parser — recursive descent parser that converts a token stream into an AST.
 * 
 * Handles:
 * - Frontmatter metadata
 * - Directives (@theme, @direction, etc.)
 * - Node declarations with shape keywords
 * - Explicit connections (->)
 * - Implicit sequential connections (indented lists)
 * - Groups (#group)
 * - Style overrides ({ fill: "...", ... })
 * - Edge labels ("label" or condition: label)
 * - @id node references
 */

import { tokenize, type Token, type TokenType } from './lexer.js';
import type {
  FlowDocument, FlowNode, FlowEdge, FlowGroup, FlowLane,
  Directive, ShapeType, StyleOverrides,
} from './ast.js';

export class ParseError extends Error {
  constructor(message: string, public line: number, public col: number) {
    super(`Parse error at line ${line}, col ${col}: ${message}`);
    this.name = 'ParseError';
  }
}

/**
 * Parse a FlowScript source string into a FlowDocument AST.
 */
export function parse(source: string): FlowDocument {
  const tokens = tokenize(source);
  const parser = new Parser(tokens);
  return parser.parse();
}

/**
 * Where a node's label is spelled in the source. Columns are 1-based,
 * endCol exclusive (Monaco ranges use the same convention). For a quoted
 * label the span covers the text inside the quotes.
 */
export interface LabelOccurrence {
  nodeId: string;
  line: number;
  startCol: number;
  endCol: number;
  /** 'definition' = the label starts a line; 'reference' = an arrow target. */
  kind: 'definition' | 'reference';
  quoted: boolean;
}

/** Where an @id alias is spelled. The span includes the leading '@'. */
export interface AliasOccurrence {
  name: string;
  /** Unset when the alias is used before (or without) its declaration. */
  nodeId?: string;
  line: number;
  startCol: number;
  endCol: number;
  kind: 'definition' | 'reference';
}

export interface ParseDetails {
  doc: FlowDocument;
  occurrences: LabelOccurrence[];
  aliases: AliasOccurrence[];
}

/**
 * Parse and also report where every node label and @id alias is spelled.
 * The document is identical to what parse() returns.
 */
export function parseDetailed(source: string): ParseDetails {
  const parser = new Parser(tokenize(source));
  const doc = parser.parse();
  return { doc, occurrences: parser.occurrences, aliases: parser.aliasOccurrences };
}

class Parser {
  private pos = 0;
  private tokens: Token[];
  private doc: FlowDocument;
  private currentGroup: string | null = null;
  private currentLane: string | null = null;
  private implicitPrev: string | null = null;
  private nodeCounter = 0;
  private idMap = new Map<string, string>(); // @id -> generated node id
  readonly occurrences: LabelOccurrence[] = [];
  readonly aliasOccurrences: AliasOccurrence[] = [];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
    this.doc = {
      meta: {},
      directives: [],
      nodes: new Map(),
      edges: [],
      groups: [],
      lanes: [],
    };
  }

  parse(): FlowDocument {
    this.parseFrontmatter();
    this.parseBody();
    return this.doc;
  }

  // --- Token navigation ---

  private peek(): Token {
    return this.tokens[this.pos] ?? { type: 'EOF', value: '', line: 0, col: 0 };
  }

  private advance(): Token {
    const t = this.tokens[this.pos];
    this.pos++;
    return t;
  }

  private expect(type: TokenType): Token {
    const t = this.peek();
    if (t.type !== type) {
      throw new ParseError(`Expected ${type}, got ${t.type} ("${t.value}")`, t.line, t.col);
    }
    return this.advance();
  }

  private match(type: TokenType): Token | null {
    if (this.peek().type === type) return this.advance();
    return null;
  }

  private skipNewlines(): void {
    while (this.peek().type === 'NEWLINE' || this.peek().type === 'INDENT' || this.peek().type === 'COMMENT') {
      this.advance();
    }
  }

  private isAtEnd(): boolean {
    return this.peek().type === 'EOF';
  }

  private isArrow(t: TokenType): boolean {
    return t === 'ARROW' || t === 'RETRY_ARROW';
  }

  // --- Frontmatter ---

  private parseFrontmatter(): void {
    this.skipNewlines();
    if (this.peek().type !== 'FRONTMATTER_DELIM') return;

    this.advance(); // skip opening ---
    this.match('NEWLINE');

    while (this.peek().type === 'FRONTMATTER_LINE') {
      const line = this.advance().value;
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0) {
        const key = line.slice(0, colonIdx).trim();
        const value = line.slice(colonIdx + 1).trim();
        this.doc.meta[key] = value;
      }
      this.match('NEWLINE');
    }

    if (this.peek().type === 'FRONTMATTER_DELIM') {
      this.advance(); // skip closing ---
      this.match('NEWLINE');
    }
  }

  // --- Body ---

  private parseBody(): void {
    while (!this.isAtEnd()) {
      this.skipNewlines();
      if (this.isAtEnd()) break;

      const token = this.peek();

      if (token.type === 'DIRECTIVE') {
        this.parseDirective();
      } else if (token.type === 'SHAPE_KEYWORD' && token.value === 'group') {
        this.parseGroup();
      } else if (token.type === 'SHAPE_KEYWORD' && token.value === 'lane') {
        this.parseLane();
      } else if (token.type === 'SHAPE_KEYWORD') {
        this.parseShapedNode();
      } else if (token.type === 'AT_ID') {
        this.parseAtIdLine();
      } else if (token.type === 'TEXT') {
        this.parseTextLine();
      } else {
        // Skip unknown tokens
        this.advance();
      }
    }
  }

  // --- Directives ---

  private parseDirective(): void {
    const token = this.advance();
    const spaceIdx = token.value.indexOf(' ');
    if (spaceIdx > 0) {
      const key = token.value.slice(0, spaceIdx);
      const value = token.value.slice(spaceIdx + 1).trim();
      this.doc.directives.push({ key, value });
    }
  }

  // --- Groups ---

  private parseGroup(): void {
    this.advance(); // skip #group keyword

    // Group label
    let label = '';
    if (this.peek().type === 'TEXT') {
      label = this.advance().value;
    } else if (this.peek().type === 'STRING') {
      label = this.advance().value;
    }

    const groupId = this.makeGroupId(label);
    const style = this.tryParseStyle();

    const group: FlowGroup = {
      id: groupId,
      label,
      children: [],
      style: style || undefined,
    };

    this.doc.groups.push(group);

    // Parse indented children on subsequent lines
    this.match('NEWLINE');
    const prevGroup = this.currentGroup;
    const prevImplicit = this.implicitPrev;
    this.currentGroup = groupId;
    this.implicitPrev = null;

    this.parseIndentedBlock(group);

    this.currentGroup = prevGroup;
    this.implicitPrev = prevImplicit;
  }

  /**
   * Parse indented lines as children of a group.
   * An indented block continues while lines start with INDENT tokens.
   */
  private parseIndentedBlock(group: FlowGroup): void {
    while (!this.isAtEnd()) {
      // Skip blank lines
      if (this.peek().type === 'NEWLINE') {
        this.advance();
        continue;
      }
      if (this.peek().type === 'COMMENT') {
        this.advance();
        continue;
      }

      // If next meaningful token is not indented, block is over
      if (this.peek().type !== 'INDENT') break;

      this.advance(); // consume INDENT

      const token = this.peek();

      if (token.type === 'SHAPE_KEYWORD') {
        const nodeId = this.parseShapedNode();
        if (nodeId) group.children.push(nodeId);
      } else if (token.type === 'AT_ID') {
        const nodeId = this.parseAtIdLine();
        if (nodeId) group.children.push(nodeId);
      } else if (token.type === 'TEXT') {
        const nodeId = this.parseTextLine();
        if (nodeId) group.children.push(nodeId);
      } else if (token.type === 'COMMENT' || token.type === 'NEWLINE') {
        this.advance();
      } else {
        break;
      }
    }
  }

  // --- Lanes ---

  private parseLane(): void {
    this.advance(); // skip #lane keyword

    // Lane label
    let label = '';
    if (this.peek().type === 'TEXT') {
      label = this.advance().value;
    } else if (this.peek().type === 'STRING') {
      label = this.advance().value;
    }

    // Opt-out of implicit chaining: `#lane Name nochain` or `#lane "Name" nochain`
    let noChain = false;
    if (this.peek().type === 'TEXT' && this.peek().value.trim() === 'nochain') {
      this.advance();
      noChain = true;
    } else {
      const m = label.match(/^(.*\S)\s+nochain$/);
      if (m) {
        label = m[1];
        noChain = true;
      }
    }

    const laneId = `lane_${label.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
    const style = this.tryParseStyle();

    const lane: FlowLane = {
      id: laneId,
      label,
      children: [],
      style: style || undefined,
    };

    this.doc.lanes.push(lane);

    // Parse indented children on subsequent lines
    this.match('NEWLINE');
    const prevLane = this.currentLane;
    const prevImplicit = this.implicitPrev;
    this.currentLane = laneId;
    // Implicit chain is NOT reset — cross-lane edges are explicit only,
    // but within a lane we allow implicit chaining from wherever the caller left off.
    // Actually, per our design: implicit within lane, explicit across lanes.
    // `#lane Name nochain` disables implicit chaining between lines (#58).
    this.implicitPrev = null;

    this.parseLaneBlock(lane, noChain);

    this.currentLane = prevLane;
    this.implicitPrev = prevImplicit;
  }

  /**
   * Parse indented lines as children of a lane.
   * Identical structure to parseIndentedBlock but adds nodes to a FlowLane.
   */
  private parseLaneBlock(lane: FlowLane, noChain = false): void {
    while (!this.isAtEnd()) {
      if (this.peek().type === 'NEWLINE') {
        this.advance();
        continue;
      }
      if (this.peek().type === 'COMMENT') {
        this.advance();
        continue;
      }

      if (this.peek().type !== 'INDENT') break;
      this.advance(); // consume INDENT
      if (noChain) this.implicitPrev = null;

      const token = this.peek();

      if (token.type === 'SHAPE_KEYWORD') {
        const nodeId = this.parseShapedNode();
        if (nodeId) lane.children.push(nodeId);
      } else if (token.type === 'AT_ID') {
        const nodeId = this.parseAtIdLine();
        if (nodeId) lane.children.push(nodeId);
      } else if (token.type === 'TEXT') {
        const nodeId = this.parseTextLine();
        if (nodeId) lane.children.push(nodeId);
      } else if (token.type === 'COMMENT' || token.type === 'NEWLINE') {
        this.advance();
      } else {
        break;
      }
    }
  }

  // --- Shaped nodes (#start, #decision, etc.) ---

  private parseShapedNode(): string | null {
    const shapeToken = this.advance();
    const shape = shapeToken.value as ShapeType;

    // Read label — consume TEXT tokens and any embedded "word: word" colons
    // so that labels like "#circle Milestone: Setup Done" work without quoting.
    // Stops when it sees an arrow, style block, NEWLINE, or EOF.
    let label = '';
    let firstTok: Token | null = null;
    let lastTok: Token | null = null;
    if (this.peek().type === 'STRING') {
      firstTok = lastTok = this.advance();
      label = firstTok.value;
    } else if (this.peek().type === 'TEXT') {
      firstTok = lastTok = this.advance();
      label = firstTok.value;
      // Consume "colon + more text" as part of the label as long as no arrow
      // or style block follows. This lets "#circle Foo: Bar Baz" parse correctly.
      while (this.peek().type === 'COLON') {
        const savedPos = this.pos;
        const prevLast: Token = lastTok;
        this.advance(); // consume ':'
        if (this.peek().type === 'TEXT') {
          lastTok = this.advance();
          label += ': ' + lastTok.value;
        } else {
          // Nothing useful after colon — put it back and stop
          this.pos = savedPos;
          break;
        }
        // Stop if an arrow is next (the colon was an edge-label separator)
        if (this.isArrow(this.peek().type)) {
          // Strip the ": tail" we just consumed — it belongs to the edge
          const lastColon = label.lastIndexOf(': ');
          label = label.slice(0, lastColon);
          lastTok = prevLast;
          this.pos = savedPos;
          break;
        }
      }
    }

    if (!label) {
      label = shape.charAt(0).toUpperCase() + shape.slice(1);
    }

    const isExistingNode = this.nodeExistsByLabel(label);
    const nodeId = this.ensureNode(label, shape, shapeToken.line);
    if (firstTok && lastTok) this.noteLabel(nodeId, firstTok, lastTok, 'definition');
    const style = this.tryParseStyle();
    if (style) {
      const node = this.doc.nodes.get(nodeId)!;
      node.style = { ...node.style, ...style };
    }

    // Capture the chain cursor before inline connections move it to the
    // arrow target; otherwise "#data Root -> X" chains X back into Root
    // (issue #45).
    const prev = this.implicitPrev;
    const isReferenceLine = isExistingNode && this.isArrow(this.peek().type);

    // Check for inline connections: #start Begin -> Step A
    this.parseInlineConnections(nodeId);

    // Implicit sequential connection. Like a plain text line, a line that
    // re-references an existing node to declare its own edge is not a step.
    if (prev && shape !== 'start' && !isReferenceLine) {
      this.addEdge(prev, nodeId);
    }
    // An end node closes the chain: the next line starts a new one rather
    // than becoming a phantom step after the end.
    this.implicitPrev = shape === 'end' ? null : nodeId;

    // Parse decision branches (indented -> yes: / -> no:)
    if (shape === 'decision') {
      const branchCount = this.parseDecisionBranches(nodeId);
      // When a decision has explicit branches, every successor must be
      // declared explicitly. Clear the implicit chain so the next sibling
      // line does not become a phantom unconditional fall-through from
      // the decision (issue #8). Authors who want a fall-through can
      // declare it with an explicit `->` arrow.
      if (branchCount > 0) {
        this.implicitPrev = null;
      }
    } else {
      this.parseIndentedArrows(nodeId);
    }

    return nodeId;
  }

  // --- Text lines (plain node labels) ---

  private parseTextLine(): string | null {
    const labelToken = this.advance();
    const label = labelToken.value;
    if (!label) return null;

    // Check if this node already exists (i.e., this is a re-reference)
    const isExistingNode = this.nodeExistsByLabel(label);
    const nodeId = this.ensureNode(label, 'process', labelToken.line);
    this.noteLabel(nodeId, labelToken, labelToken, 'definition');
    const style = this.tryParseStyle();
    if (style) {
      const node = this.doc.nodes.get(nodeId)!;
      node.style = { ...node.style, ...style };
    }

    const hasExplicitConnection = this.isArrow(this.peek().type);
    // Capture the cursor before inline connections move it (issue #45).
    const prev = this.implicitPrev;
    this.parseInlineConnections(nodeId);

    // Implicit sequential — add edge from previous node to this one.
    // Skip if: this is a re-referenced existing node with an explicit ->
    // (e.g., "Show Error Message -> Enter Email & Password: 'try again'")
    // In that case, the line is defining an explicit edge, not a sequential step.
    const isReferenceLine = isExistingNode && hasExplicitConnection;
    if (prev && !isReferenceLine) {
      this.addEdge(prev, nodeId);
    }
    
    // Break the implicit chain after explicit connection lines
    if (hasExplicitConnection) {
      this.implicitPrev = null;
    } else {
      this.implicitPrev = nodeId;
    }

    this.parseIndentedArrows(nodeId);

    return nodeId;
  }

  // --- @id lines ---

  private parseAtIdLine(): string | null {
    const idToken = this.advance();
    const atId = idToken.value;

    // May be followed by a shape keyword, label, or connection
    let shape: ShapeType = 'process';
    let hasShape = false;
    if (this.peek().type === 'SHAPE_KEYWORD') {
      shape = this.advance().value as ShapeType;
      hasShape = true;
    }

    let label = '';
    let labelTok: Token | null = null;
    if (this.peek().type === 'TEXT' || this.peek().type === 'STRING') {
      labelTok = this.advance();
      label = labelTok.value;
    }

    // A bare @id (no shape, no label) that was already declared refers
    // back to that node. Do not mint a phantom named after the id.
    let nodeId: string;
    let isExistingNode: boolean;
    if (!hasShape && !label && this.idMap.has(atId)) {
      nodeId = this.idMap.get(atId)!;
      isExistingNode = true;
      this.noteAlias(idToken, nodeId, 'reference');
    } else {
      if (!label) label = atId;
      isExistingNode = this.nodeExistsByLabel(label);
      nodeId = this.ensureNode(label, shape, idToken.line);
      this.idMap.set(atId, nodeId);
      this.noteAlias(idToken, nodeId, 'definition');
      if (labelTok) this.noteLabel(nodeId, labelTok, labelTok, 'definition');
    }

    const style = this.tryParseStyle();
    if (style) {
      const node = this.doc.nodes.get(nodeId)!;
      node.style = { ...node.style, ...style };
    }

    // Same cursor capture as parseShapedNode (issue #45).
    const prev = this.implicitPrev;
    const isReferenceLine = isExistingNode && this.isArrow(this.peek().type);

    this.parseInlineConnections(nodeId);

    if (prev && !isReferenceLine) {
      this.addEdge(prev, nodeId);
    }
    this.implicitPrev = nodeId;

    this.parseIndentedArrows(nodeId);

    return nodeId;
  }

  // --- Inline connections ---

  /**
   * Parse -> Target, -> Target: "label" etc. on the same line after a node.
   * 
   * Patterns:
   *   -> TargetLabel
   *   -> TargetLabel: "edge label"
   *   -> condition: TargetLabel           (short word like yes/no before colon)
   *   -> condition: TargetLabel: "label"  (condition + target + label)
   *   -> @id
   *   -> #shape Label
   */
  private parseInlineConnections(fromId: string): void {
    while (this.isArrow(this.peek().type)) {
      const arrowTok = this.advance(); // consume -> or ~>
      const isRetry = arrowTok.type === 'RETRY_ARROW';

      let condition: string | undefined;
      let label: string | undefined;

      // Unambiguous condition: 'single-quoted' form — no colon required.
      if (this.peek().type === 'CONDITION') {
        condition = this.advance().value;
      } else {
        // Legacy heuristic: short TEXT (≤10 chars) followed by COLON.
        // Avoids misinterpreting long labels like "Enter Email & Password".
        const saved = this.pos;
        if (this.peek().type === 'TEXT') {
          const maybeCondition = this.peek().value;
          const isShortCondition = maybeCondition.length <= 10 && !this.nodeExistsByLabel(maybeCondition);

          if (isShortCondition) {
            this.advance();
            // `-> X: "label"` is a target with an edge label, not a
            // condition with a quoted target: a quoted string that ends the
            // connection after the colon is a label (issue #68).
            const next = this.tokens[this.pos + 1];
            const after = this.tokens[this.pos + 2];
            const isTargetWithLabel = next?.type === 'STRING' &&
              (!after || after.type === 'NEWLINE' || after.type === 'EOF' ||
               after.type === 'COMMA' || after.type === 'COMMENT');
            if (this.peek().type === 'COLON' && !isTargetWithLabel) {
              this.advance(); // consume :
              condition = maybeCondition;
            } else {
              this.pos = saved; // back up
            }
          }
        }
      }

      // Target node
      let targetLabel = '';
      let targetShape: ShapeType = 'process';

      let targetFirst: Token | null = null;
      let targetLast: Token | null = null;

      if (this.peek().type === 'AT_ID') {
        const refTok = this.advance();
        const refId = refTok.value;
        const resolvedId = this.idMap.get(refId);
        this.noteAlias(refTok, resolvedId, 'reference');
        if (resolvedId) {
          if (this.peek().type === 'COLON') {
            this.advance();
            if (this.peek().type === 'STRING') label = this.advance().value;
            else if (this.peek().type === 'TEXT') label = this.advance().value;
          }
          this.addEdge(fromId, resolvedId, label, condition, isRetry);
          this.implicitPrev = resolvedId;
          if (this.peek().type === 'COMMA') { this.advance(); continue; }
          return;
        }
        targetLabel = refId;
      } else if (this.peek().type === 'SHAPE_KEYWORD') {
        targetShape = this.advance().value as ShapeType;
        if (this.peek().type === 'TEXT' || this.peek().type === 'STRING') {
          targetFirst = targetLast = this.advance();
          targetLabel = targetFirst.value;
        }
        else targetLabel = targetShape.charAt(0).toUpperCase() + targetShape.slice(1);
      } else if (this.peek().type === 'TEXT') {
        targetFirst = targetLast = this.advance();
        targetLabel = targetFirst.value;
        // Consume subsequent words for multi-word labels
        while (this.peek().type === 'TEXT') {
          targetLast = this.advance();
          targetLabel += ' ' + targetLast.value;
        }
      } else if (this.peek().type === 'STRING') {
        targetFirst = targetLast = this.advance();
        targetLabel = targetFirst.value;
      }

      if (!targetLabel) continue;

      const targetId = this.ensureNode(targetLabel, targetShape, arrowTok.line);
      if (targetFirst && targetLast) this.noteLabel(targetId, targetFirst, targetLast, 'reference');

      // Edge label after target: -> Target: "label"
      if (this.peek().type === 'COLON') {
        this.advance();
        if (this.peek().type === 'STRING') label = this.advance().value;
        else if (this.peek().type === 'TEXT') label = this.advance().value;
      }

      this.addEdge(fromId, targetId, label, condition, isRetry);
      this.implicitPrev = targetId;

      if (this.peek().type === 'COMMA') {
        this.advance();
        continue;
      }
      break;
    }
  }

  // --- Indented arrows under a non-decision node ---

  /**
   * Indented `->` lines under any node fan out from it, the same way
   * decision branches do (issue #43):
   *
   *   #data Root
   *     -> X
   *     -> Y: "label"
   *
   * Each line is parsed like an inline connection from the parent. As with
   * decisions (issue #8), a node with indented arrows ends the implicit
   * chain: the next sibling line is not a fall-through from it.
   */
  private parseIndentedArrows(parentId: string): number {
    let count = 0;
    while (this.peek().type === 'NEWLINE') this.advance();

    while (this.peek().type === 'INDENT') {
      const indentPos = this.pos;
      this.advance();
      if (count > 0 && this.peek().type === 'COMMENT') {
        // A comment line between arrows does not end the fan-out.
        while (this.peek().type === 'NEWLINE' || this.peek().type === 'COMMENT') this.advance();
        continue;
      }
      if (!this.isArrow(this.peek().type)) {
        this.pos = indentPos;
        break;
      }
      this.parseInlineConnections(parentId);
      count++;
      while (this.peek().type === 'NEWLINE' || this.peek().type === 'COMMENT') this.advance();
    }

    if (count > 0) this.implicitPrev = null;
    return count;
  }

  // --- Decision branches ---

  /**
   * Parse indented decision branches:
   *   -> yes: Target
   *   -> no: Target
   *
   * Returns the number of branches consumed. Callers use this to decide
   * whether to break the implicit chain (decisions with explicit
   * branches must not fall through to the next sibling — issue #8).
   */
  private parseDecisionBranches(decisionId: string): number {
    let branchCount = 0;

    // Skip newline
    while (this.peek().type === 'NEWLINE') this.advance();

    // Look for INDENT + ARROW pattern
    while (this.peek().type === 'INDENT') {
      const indentPos = this.pos;
      this.advance(); // skip indent

      if (this.isArrow(this.peek().type)) {
        const arrowTok = this.advance(); // consume -> or ~>
        const isRetry = arrowTok.type === 'RETRY_ARROW';

        // Condition: 'single-quoted' (unambiguous) or legacy short-word: form.
        let condition: string | undefined;
        let label: string | undefined;

        if (this.peek().type === 'CONDITION') {
          condition = this.advance().value;
        } else if (this.peek().type === 'TEXT') {
          const maybeCondition = this.peek().value;
          const savedInner = this.pos;
          this.advance();
          if (this.peek().type === 'COLON') {
            this.advance();
            condition = maybeCondition;
          } else {
            this.pos = savedInner;
          }
        }

        // Target
        let targetLabel = '';
        let targetShape: ShapeType = 'process';

        let targetFirst: Token | null = null;
        let targetLast: Token | null = null;

        if (this.peek().type === 'SHAPE_KEYWORD') {
          targetShape = this.advance().value as ShapeType;
          if (this.peek().type === 'TEXT' || this.peek().type === 'STRING') {
            targetFirst = targetLast = this.advance();
            targetLabel = targetFirst.value;
          }
        } else if (this.peek().type === 'TEXT') {
          targetFirst = targetLast = this.advance();
          targetLabel = targetFirst.value;
          // Consume subsequent words for multi-word labels
          while (this.peek().type === 'TEXT') {
            targetLast = this.advance();
            targetLabel += ' ' + targetLast.value;
          }
        } else if (this.peek().type === 'STRING') {
          targetFirst = targetLast = this.advance();
          targetLabel = targetFirst.value;
        } else if (this.peek().type === 'AT_ID') {
          const refTok = this.advance();
          const refId = refTok.value;
          const resolvedId = this.idMap.get(refId);
          this.noteAlias(refTok, resolvedId, 'reference');
          targetLabel = resolvedId ?? refId;
        }

        if (!targetLabel) continue;

        const targetId = this.ensureNode(targetLabel, targetShape, arrowTok.line);
        if (targetFirst && targetLast) this.noteLabel(targetId, targetFirst, targetLast, 'reference');

        // Optional label after colon
        if (this.peek().type === 'COLON') {
          this.advance();
          if (this.peek().type === 'STRING') label = this.advance().value;
          else if (this.peek().type === 'TEXT') label = this.advance().value;
        }

        this.addEdge(decisionId, targetId, label, condition, isRetry);
        branchCount++;

        // Skip newlines for next branch
        while (this.peek().type === 'NEWLINE') this.advance();
      } else {
        // Not an arrow after indent — back up and stop
        this.pos = indentPos;
        break;
      }
    }

    return branchCount;
  }

  // --- Style blocks ---

  /**
   * If a loop iteration consumed no tokens, consume one or throw so
   * the parser cannot stall.
   */
  private guardProgress(loopStart: number): void {
    if (this.pos > loopStart) return;
    if (this.isAtEnd()) {
      const t = this.peek();
      throw new ParseError('parser made no progress', t.line, t.col);
    }
    this.advance();
  }

  private tryParseStyle(): StyleOverrides | null {
    if (this.peek().type !== 'LBRACE') return null;
    this.advance(); // skip {

    const style: StyleOverrides = {};

    while (this.peek().type !== 'RBRACE' && !this.isAtEnd()) {
      const loopStart = this.pos;

      // Expect key: value pairs
      if (this.peek().type === 'TEXT') {
        const key = this.advance().value;
        if (this.peek().type === 'COLON') {
          this.advance();
          let value = '';
          if (this.peek().type === 'STRING') value = this.advance().value;
          else if (this.peek().type === 'TEXT') value = this.advance().value;

          switch (key.toLowerCase()) {
            case 'fill': style.fill = value; break;
            case 'stroke': style.stroke = value; break;
            case 'text': style.text = value; break;
            case 'border': style.border = value; break;
          }
        }
      }
      if (this.peek().type === 'COMMA') this.advance();
      if (this.peek().type === 'NEWLINE') this.advance();

      // Unexpected token (nested '{', a string as the first inner token, etc.):
      // consume it so the loop cannot stall.
      this.guardProgress(loopStart);
    }

    this.match('RBRACE');
    return Object.keys(style).length > 0 ? style : null;
  }

  // --- Helpers ---

  /**
   * Ensure a node exists in the document, creating it if needed.
   * Handles label-based deduplication and group-qualified names.
   */
  private ensureNode(label: string, shape: ShapeType, line?: number): string {
    // Check if a node with this label already exists
    for (const [id, node] of this.doc.nodes) {
      if (node.label === label) {
        // Update shape if we're giving it a more specific one
        if (shape !== 'process' && node.shape === 'process') {
          node.shape = shape;
        }
        return id;
      }
    }

    // Create new node
    this.nodeCounter++;
    const id = `n${this.nodeCounter}`;
    const node: FlowNode = {
      id,
      label,
      shape,
      line,
      group: this.currentGroup ?? undefined,
      lane: this.currentLane ?? undefined,
    };
    this.doc.nodes.set(id, node);
    return id;
  }

  private addEdge(
    from: string, to: string,
    label?: string, condition?: string, retry?: boolean,
  ): void {
    // Avoid duplicate edges
    const exists = this.doc.edges.some(
      e => e.from === from && e.to === to && e.condition === condition
    );
    if (exists) return;

    // Backward compatibility: legacy magic-label retries (`try again`,
    // `resend`) implicitly mark the edge as a retry. New code should
    // prefer `~>` so retries don't depend on a specific label string.
    const isMagicRetry =
      label === 'try again' || label === 'resend';

    this.doc.edges.push({
      from,
      to,
      label,
      condition,
      retry: retry || isMagicRetry || undefined,
    });
  }

  private noteLabel(nodeId: string, first: Token, last: Token, kind: LabelOccurrence['kind']): void {
    const quoted = first.type === 'STRING';
    const startCol = quoted ? first.col + 1 : first.col;
    const endCol = (last.type === 'STRING' ? last.col + 1 : last.col) + last.value.length;
    this.occurrences.push({ nodeId, line: first.line, startCol, endCol, kind, quoted });
  }

  private noteAlias(tok: Token, nodeId: string | undefined, kind: AliasOccurrence['kind']): void {
    this.aliasOccurrences.push({
      name: tok.value, nodeId, line: tok.line,
      startCol: tok.col, endCol: tok.col + 1 + tok.value.length, kind,
    });
  }

  private nodeExistsByLabel(label: string): boolean {
    for (const [_, node] of this.doc.nodes) {
      if (node.label === label) return true;
    }
    return false;
  }

  private makeGroupId(label: string): string {
    return `g_${label.toLowerCase().replace(/[^a-z0-9]/g, '_')}`;
  }
}
