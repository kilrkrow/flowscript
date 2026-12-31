var __defProp = Object.defineProperty;
var __returnValue = (v) => v;
function __exportSetter(name, newValue) {
  this[name] = __returnValue.bind(null, newValue);
}
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, {
      get: all[name],
      enumerable: true,
      configurable: true,
      set: __exportSetter.bind(all, name)
    });
};

// node_modules/@dagrejs/dagre/dist/dagre.esm.js
var exports_dagre_esm = {};
__export(exports_dagre_esm, {
  Graph: () => p,
  debug: () => fe,
  default: () => To,
  graphlib: () => z,
  layout: () => he,
  util: () => xo,
  version: () => U
});

// src/parser/lexer.ts
var SHAPE_KEYWORDS = new Set([
  "start",
  "end",
  "decision",
  "process",
  "subprocess",
  "io",
  "data",
  "circle",
  "note",
  "group",
  "lane",
  "manual",
  "delay"
]);
var DIRECTIVE_KEYS = new Set([
  "theme",
  "direction",
  "spacing",
  "font",
  "routing",
  "corner-radius",
  "connections",
  "line-jumps",
  "layout",
  "engine",
  "title-position"
]);
function tokenize(source) {
  const tokens = [];
  const lines = source.split(`
`);
  let inFrontmatter = false;
  let frontmatterSeen = false;
  const state = { braceDepth: 0 };
  for (let lineNum = 0;lineNum < lines.length; lineNum++) {
    const rawLine = lines[lineNum];
    const line = lineNum + 1;
    if (rawLine.trim() === "---") {
      tokens.push({ type: "FRONTMATTER_DELIM", value: "---", line, col: 1 });
      if (!frontmatterSeen) {
        inFrontmatter = true;
        frontmatterSeen = true;
      } else {
        inFrontmatter = false;
      }
      tokens.push({ type: "NEWLINE", value: `
`, line, col: rawLine.length + 1 });
      continue;
    }
    if (inFrontmatter) {
      tokens.push({ type: "FRONTMATTER_LINE", value: rawLine.trim(), line, col: 1 });
      tokens.push({ type: "NEWLINE", value: `
`, line, col: rawLine.length + 1 });
      continue;
    }
    const indentMatch = rawLine.match(/^(\s+)/);
    if (indentMatch) {
      tokens.push({ type: "INDENT", value: indentMatch[1], line, col: 1 });
    }
    const trimmed = rawLine.trim();
    if (trimmed === "") {
      tokens.push({ type: "NEWLINE", value: `
`, line, col: 1 });
      continue;
    }
    if (trimmed.startsWith("//")) {
      tokens.push({ type: "COMMENT", value: trimmed.slice(2).trim(), line, col: rawLine.indexOf("//") + 1 });
      tokens.push({ type: "NEWLINE", value: `
`, line, col: rawLine.length + 1 });
      continue;
    }
    tokenizeLine(trimmed, line, rawLine.indexOf(trimmed) + 1, tokens, state);
    tokens.push({ type: "NEWLINE", value: `
`, line, col: rawLine.length + 1 });
  }
  tokens.push({ type: "EOF", value: "", line: lines.length + 1, col: 1 });
  return tokens;
}
function isGrammaticalComma(line, pos, braceDepth) {
  if (braceDepth > 0)
    return true;
  let i = pos + 1;
  while (i < line.length && (line[i] === " " || line[i] === "\t"))
    i++;
  return line[i] === "-" && line[i + 1] === ">" || line[i] === "~" && line[i + 1] === ">";
}
function tokenizeLine(line, lineNum, baseCol, tokens, state) {
  let pos = 0;
  function col() {
    return baseCol + pos;
  }
  function peek() {
    return line[pos] ?? "";
  }
  function remaining() {
    return line.slice(pos);
  }
  function skipSpaces() {
    while (pos < line.length && (line[pos] === " " || line[pos] === "\t")) {
      pos++;
    }
  }
  while (pos < line.length) {
    const loopStart = pos;
    skipSpaces();
    if (pos >= line.length)
      break;
    const c = col();
    if (peek() === "@") {
      pos++;
      const wordStart = pos;
      while (pos < line.length && /[a-zA-Z0-9_-]/.test(line[pos]))
        pos++;
      const word = line.slice(wordStart, pos);
      if (DIRECTIVE_KEYS.has(word)) {
        skipSpaces();
        const valueStart = pos;
        const value = line.slice(valueStart).trim();
        tokens.push({ type: "DIRECTIVE", value: `${word} ${value}`, line: lineNum, col: c });
        pos = line.length;
      } else {
        tokens.push({ type: "AT_ID", value: word, line: lineNum, col: c });
      }
      continue;
    }
    if (peek() === "#") {
      pos++;
      const wordStart = pos;
      while (pos < line.length && /[a-zA-Z]/.test(line[pos]))
        pos++;
      const word = line.slice(wordStart, pos).toLowerCase();
      if (SHAPE_KEYWORDS.has(word)) {
        tokens.push({ type: "SHAPE_KEYWORD", value: word, line: lineNum, col: c });
      } else {
        pos = wordStart - 1;
        const text = readTextSegment(line, pos, lineNum, state.braceDepth);
        tokens.push({ type: "TEXT", value: text.value, line: lineNum, col: c });
        pos = text.endPos;
      }
      continue;
    }
    if (peek() === "-" && line[pos + 1] === ">") {
      tokens.push({ type: "ARROW", value: "->", line: lineNum, col: c });
      pos += 2;
      continue;
    }
    if (peek() === "~" && line[pos + 1] === ">") {
      tokens.push({ type: "RETRY_ARROW", value: "~>", line: lineNum, col: c });
      pos += 2;
      continue;
    }
    if (peek() === ":") {
      tokens.push({ type: "COLON", value: ":", line: lineNum, col: c });
      pos++;
      continue;
    }
    if (peek() === ",") {
      if (isGrammaticalComma(line, pos, state.braceDepth)) {
        tokens.push({ type: "COMMA", value: ",", line: lineNum, col: c });
        pos++;
        continue;
      }
    }
    if (peek() === "{") {
      tokens.push({ type: "LBRACE", value: "{", line: lineNum, col: c });
      state.braceDepth++;
      pos++;
      continue;
    }
    if (peek() === "}") {
      tokens.push({ type: "RBRACE", value: "}", line: lineNum, col: c });
      if (state.braceDepth > 0)
        state.braceDepth--;
      pos++;
      continue;
    }
    if (peek() === '"') {
      pos++;
      const strStart = pos;
      while (pos < line.length && line[pos] !== '"') {
        if (line[pos] === "\\")
          pos++;
        pos++;
      }
      const str = line.slice(strStart, pos);
      if (pos < line.length)
        pos++;
      tokens.push({ type: "STRING", value: str, line: lineNum, col: c });
      continue;
    }
    if (peek() === "'") {
      pos++;
      const strStart = pos;
      while (pos < line.length && line[pos] !== "'") {
        if (line[pos] === "\\")
          pos++;
        pos++;
      }
      const str = line.slice(strStart, pos);
      if (pos < line.length)
        pos++;
      tokens.push({ type: "CONDITION", value: str, line: lineNum, col: c });
      continue;
    }
    if (peek() === "/" && line[pos + 1] === "/") {
      tokens.push({ type: "COMMENT", value: line.slice(pos + 2).trim(), line: lineNum, col: c });
      pos = line.length;
      continue;
    }
    const text = readTextSegment(line, pos, lineNum, state.braceDepth);
    if (text.value) {
      tokens.push({ type: "TEXT", value: text.value, line: lineNum, col: c });
    }
    pos = text.endPos;
    if (pos <= loopStart) {
      pos++;
    }
  }
}
function readTextSegment(line, startPos, _lineNum, braceDepth) {
  let pos = startPos;
  let text = "";
  while (pos < line.length) {
    const loopStart = pos;
    if (line[pos] === ",") {
      if (isGrammaticalComma(line, pos, braceDepth))
        break;
      text += ",";
      pos++;
      continue;
    }
    if (line[pos] === "{" || line[pos] === "}" || line[pos] === '"')
      break;
    if (line[pos] === ":") {
      if (line[pos + 1] === "/" && line[pos + 2] === "/") {
        text += "://";
        pos += 3;
      } else {
        break;
      }
    } else if (line[pos] === "-" && line[pos + 1] === ">") {
      break;
    } else if (line[pos] === "~" && line[pos + 1] === ">") {
      break;
    } else if (line[pos] === "@" && pos > startPos && /\s/.test(line[pos - 1])) {
      break;
    } else if (line[pos] === "#" && pos > startPos) {
      break;
    } else if (line[pos] === "/" && line[pos + 1] === "/") {
      const afterWs = pos === 0 || line[pos - 1] === " " || line[pos - 1] === "\t";
      if (afterWs)
        break;
      text += "//";
      pos += 2;
    } else {
      text += line[pos];
      pos++;
    }
    if (pos <= loopStart) {
      pos++;
    }
  }
  return { value: text.trim(), endPos: pos };
}

// src/parser/parser.ts
class ParseError extends Error {
  line;
  col;
  constructor(message, line, col) {
    super(`Parse error at line ${line}, col ${col}: ${message}`);
    this.line = line;
    this.col = col;
    this.name = "ParseError";
  }
}
function parse(source) {
  const tokens = tokenize(source);
  const parser = new Parser(tokens);
  return parser.parse();
}
function parseDetailed(source) {
  const parser = new Parser(tokenize(source));
  const doc = parser.parse();
  return { doc, occurrences: parser.occurrences, aliases: parser.aliasOccurrences };
}

class Parser {
  pos = 0;
  tokens;
  doc;
  currentGroup = null;
  currentLane = null;
  implicitPrev = null;
  nodeCounter = 0;
  idMap = new Map;
  occurrences = [];
  aliasOccurrences = [];
  constructor(tokens) {
    this.tokens = tokens;
    this.doc = {
      meta: {},
      directives: [],
      nodes: new Map,
      edges: [],
      groups: [],
      lanes: []
    };
  }
  parse() {
    this.parseFrontmatter();
    this.parseBody();
    return this.doc;
  }
  peek() {
    return this.tokens[this.pos] ?? { type: "EOF", value: "", line: 0, col: 0 };
  }
  advance() {
    const t = this.tokens[this.pos];
    this.pos++;
    return t;
  }
  expect(type) {
    const t = this.peek();
    if (t.type !== type) {
      throw new ParseError(`Expected ${type}, got ${t.type} ("${t.value}")`, t.line, t.col);
    }
    return this.advance();
  }
  match(type) {
    if (this.peek().type === type)
      return this.advance();
    return null;
  }
  skipNewlines() {
    while (this.peek().type === "NEWLINE" || this.peek().type === "INDENT" || this.peek().type === "COMMENT") {
      this.advance();
    }
  }
  isAtEnd() {
    return this.peek().type === "EOF";
  }
  isArrow(t) {
    return t === "ARROW" || t === "RETRY_ARROW";
  }
  parseFrontmatter() {
    this.skipNewlines();
    if (this.peek().type !== "FRONTMATTER_DELIM")
      return;
    this.advance();
    this.match("NEWLINE");
    while (this.peek().type === "FRONTMATTER_LINE") {
      const line = this.advance().value;
      const colonIdx = line.indexOf(":");
      if (colonIdx > 0) {
        const key = line.slice(0, colonIdx).trim();
        const value = line.slice(colonIdx + 1).trim();
        this.doc.meta[key] = value;
      }
      this.match("NEWLINE");
    }
    if (this.peek().type === "FRONTMATTER_DELIM") {
      this.advance();
      this.match("NEWLINE");
    }
  }
  parseBody() {
    while (!this.isAtEnd()) {
      this.skipNewlines();
      if (this.isAtEnd())
        break;
      const token = this.peek();
      if (token.type === "DIRECTIVE") {
        this.parseDirective();
      } else if (token.type === "SHAPE_KEYWORD" && token.value === "group") {
        this.parseGroup();
      } else if (token.type === "SHAPE_KEYWORD" && token.value === "lane") {
        this.parseLane();
      } else if (token.type === "SHAPE_KEYWORD") {
        this.parseShapedNode();
      } else if (token.type === "AT_ID") {
        this.parseAtIdLine();
      } else if (token.type === "TEXT") {
        this.parseTextLine();
      } else {
        this.advance();
      }
    }
  }
  parseDirective() {
    const token = this.advance();
    const spaceIdx = token.value.indexOf(" ");
    if (spaceIdx > 0) {
      const key = token.value.slice(0, spaceIdx);
      const value = token.value.slice(spaceIdx + 1).trim();
      this.doc.directives.push({ key, value });
    }
  }
  parseGroup() {
    this.advance();
    let label = "";
    if (this.peek().type === "TEXT") {
      label = this.advance().value;
    } else if (this.peek().type === "STRING") {
      label = this.advance().value;
    }
    const groupId = this.makeGroupId(label);
    const style = this.tryParseStyle();
    const group = {
      id: groupId,
      label,
      children: [],
      style: style || undefined
    };
    this.doc.groups.push(group);
    this.match("NEWLINE");
    const prevGroup = this.currentGroup;
    const prevImplicit = this.implicitPrev;
    this.currentGroup = groupId;
    this.implicitPrev = null;
    this.parseIndentedBlock(group);
    this.currentGroup = prevGroup;
    this.implicitPrev = prevImplicit;
  }
  parseIndentedBlock(group) {
    while (!this.isAtEnd()) {
      if (this.peek().type === "NEWLINE") {
        this.advance();
        continue;
      }
      if (this.peek().type === "COMMENT") {
        this.advance();
        continue;
      }
      if (this.peek().type !== "INDENT")
        break;
      this.advance();
      const token = this.peek();
      if (token.type === "SHAPE_KEYWORD") {
        const nodeId = this.parseShapedNode();
        if (nodeId)
          group.children.push(nodeId);
      } else if (token.type === "AT_ID") {
        const nodeId = this.parseAtIdLine();
        if (nodeId)
          group.children.push(nodeId);
      } else if (token.type === "TEXT") {
        const nodeId = this.parseTextLine();
        if (nodeId)
          group.children.push(nodeId);
      } else if (token.type === "COMMENT" || token.type === "NEWLINE") {
        this.advance();
      } else {
        break;
      }
    }
  }
  parseLane() {
    this.advance();
    let label = "";
    if (this.peek().type === "TEXT") {
      label = this.advance().value;
    } else if (this.peek().type === "STRING") {
      label = this.advance().value;
    }
    const laneId = `lane_${label.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
    const style = this.tryParseStyle();
    const lane = {
      id: laneId,
      label,
      children: [],
      style: style || undefined
    };
    this.doc.lanes.push(lane);
    this.match("NEWLINE");
    const prevLane = this.currentLane;
    const prevImplicit = this.implicitPrev;
    this.currentLane = laneId;
    this.implicitPrev = null;
    this.parseLaneBlock(lane);
    this.currentLane = prevLane;
    this.implicitPrev = prevImplicit;
  }
  parseLaneBlock(lane) {
    while (!this.isAtEnd()) {
      if (this.peek().type === "NEWLINE") {
        this.advance();
        continue;
      }
      if (this.peek().type === "COMMENT") {
        this.advance();
        continue;
      }
      if (this.peek().type !== "INDENT")
        break;
      this.advance();
      const token = this.peek();
      if (token.type === "SHAPE_KEYWORD") {
        const nodeId = this.parseShapedNode();
        if (nodeId)
          lane.children.push(nodeId);
      } else if (token.type === "AT_ID") {
        const nodeId = this.parseAtIdLine();
        if (nodeId)
          lane.children.push(nodeId);
      } else if (token.type === "TEXT") {
        const nodeId = this.parseTextLine();
        if (nodeId)
          lane.children.push(nodeId);
      } else if (token.type === "COMMENT" || token.type === "NEWLINE") {
        this.advance();
      } else {
        break;
      }
    }
  }
  parseShapedNode() {
    const shapeToken = this.advance();
    const shape = shapeToken.value;
    let label = "";
    let firstTok = null;
    let lastTok = null;
    if (this.peek().type === "STRING") {
      firstTok = lastTok = this.advance();
      label = firstTok.value;
    } else if (this.peek().type === "TEXT") {
      firstTok = lastTok = this.advance();
      label = firstTok.value;
      while (this.peek().type === "COLON") {
        const savedPos = this.pos;
        const prevLast = lastTok;
        this.advance();
        if (this.peek().type === "TEXT") {
          lastTok = this.advance();
          label += ": " + lastTok.value;
        } else {
          this.pos = savedPos;
          break;
        }
        if (this.isArrow(this.peek().type)) {
          const lastColon = label.lastIndexOf(": ");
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
    if (firstTok && lastTok)
      this.noteLabel(nodeId, firstTok, lastTok, "definition");
    const style = this.tryParseStyle();
    if (style) {
      const node = this.doc.nodes.get(nodeId);
      node.style = { ...node.style, ...style };
    }
    const prev = this.implicitPrev;
    const isReferenceLine = isExistingNode && this.isArrow(this.peek().type);
    this.parseInlineConnections(nodeId);
    if (prev && shape !== "start" && !isReferenceLine) {
      this.addEdge(prev, nodeId);
    }
    this.implicitPrev = shape === "end" ? null : nodeId;
    if (shape === "decision") {
      const branchCount = this.parseDecisionBranches(nodeId);
      if (branchCount > 0) {
        this.implicitPrev = null;
      }
    } else {
      this.parseIndentedArrows(nodeId);
    }
    return nodeId;
  }
  parseTextLine() {
    const labelToken = this.advance();
    const label = labelToken.value;
    if (!label)
      return null;
    const isExistingNode = this.nodeExistsByLabel(label);
    const nodeId = this.ensureNode(label, "process", labelToken.line);
    this.noteLabel(nodeId, labelToken, labelToken, "definition");
    const style = this.tryParseStyle();
    if (style) {
      const node = this.doc.nodes.get(nodeId);
      node.style = { ...node.style, ...style };
    }
    const hasExplicitConnection = this.isArrow(this.peek().type);
    const prev = this.implicitPrev;
    this.parseInlineConnections(nodeId);
    const isReferenceLine = isExistingNode && hasExplicitConnection;
    if (prev && !isReferenceLine) {
      this.addEdge(prev, nodeId);
    }
    if (hasExplicitConnection) {
      this.implicitPrev = null;
    } else {
      this.implicitPrev = nodeId;
    }
    this.parseIndentedArrows(nodeId);
    return nodeId;
  }
  parseAtIdLine() {
    const idToken = this.advance();
    const atId = idToken.value;
    let shape = "process";
    let hasShape = false;
    if (this.peek().type === "SHAPE_KEYWORD") {
      shape = this.advance().value;
      hasShape = true;
    }
    let label = "";
    let labelTok = null;
    if (this.peek().type === "TEXT" || this.peek().type === "STRING") {
      labelTok = this.advance();
      label = labelTok.value;
    }
    let nodeId;
    let isExistingNode;
    if (!hasShape && !label && this.idMap.has(atId)) {
      nodeId = this.idMap.get(atId);
      isExistingNode = true;
      this.noteAlias(idToken, nodeId, "reference");
    } else {
      if (!label)
        label = atId;
      isExistingNode = this.nodeExistsByLabel(label);
      nodeId = this.ensureNode(label, shape, idToken.line);
      this.idMap.set(atId, nodeId);
      this.noteAlias(idToken, nodeId, "definition");
      if (labelTok)
        this.noteLabel(nodeId, labelTok, labelTok, "definition");
    }
    const style = this.tryParseStyle();
    if (style) {
      const node = this.doc.nodes.get(nodeId);
      node.style = { ...node.style, ...style };
    }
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
  parseInlineConnections(fromId) {
    while (this.isArrow(this.peek().type)) {
      const arrowTok = this.advance();
      const isRetry = arrowTok.type === "RETRY_ARROW";
      let condition;
      let label;
      if (this.peek().type === "CONDITION") {
        condition = this.advance().value;
      } else {
        const saved = this.pos;
        if (this.peek().type === "TEXT") {
          const maybeCondition = this.peek().value;
          const isShortCondition = maybeCondition.length <= 10 && !this.nodeExistsByLabel(maybeCondition);
          if (isShortCondition) {
            this.advance();
            const next = this.tokens[this.pos + 1];
            const after = this.tokens[this.pos + 2];
            const isTargetWithLabel = next?.type === "STRING" && (!after || after.type === "NEWLINE" || after.type === "EOF" || after.type === "COMMA" || after.type === "COMMENT");
            if (this.peek().type === "COLON" && !isTargetWithLabel) {
              this.advance();
              condition = maybeCondition;
            } else {
              this.pos = saved;
            }
          }
        }
      }
      let targetLabel = "";
      let targetShape = "process";
      let targetFirst = null;
      let targetLast = null;
      if (this.peek().type === "AT_ID") {
        const refTok = this.advance();
        const refId = refTok.value;
        const resolvedId = this.idMap.get(refId);
        this.noteAlias(refTok, resolvedId, "reference");
        if (resolvedId) {
          if (this.peek().type === "COLON") {
            this.advance();
            if (this.peek().type === "STRING")
              label = this.advance().value;
            else if (this.peek().type === "TEXT")
              label = this.advance().value;
          }
          this.addEdge(fromId, resolvedId, label, condition, isRetry);
          this.implicitPrev = resolvedId;
          if (this.peek().type === "COMMA") {
            this.advance();
            continue;
          }
          return;
        }
        targetLabel = refId;
      } else if (this.peek().type === "SHAPE_KEYWORD") {
        targetShape = this.advance().value;
        if (this.peek().type === "TEXT" || this.peek().type === "STRING") {
          targetFirst = targetLast = this.advance();
          targetLabel = targetFirst.value;
        } else
          targetLabel = targetShape.charAt(0).toUpperCase() + targetShape.slice(1);
      } else if (this.peek().type === "TEXT") {
        targetFirst = targetLast = this.advance();
        targetLabel = targetFirst.value;
        while (this.peek().type === "TEXT") {
          targetLast = this.advance();
          targetLabel += " " + targetLast.value;
        }
      } else if (this.peek().type === "STRING") {
        targetFirst = targetLast = this.advance();
        targetLabel = targetFirst.value;
      }
      if (!targetLabel)
        continue;
      const targetId = this.ensureNode(targetLabel, targetShape, arrowTok.line);
      if (targetFirst && targetLast)
        this.noteLabel(targetId, targetFirst, targetLast, "reference");
      if (this.peek().type === "COLON") {
        this.advance();
        if (this.peek().type === "STRING")
          label = this.advance().value;
        else if (this.peek().type === "TEXT")
          label = this.advance().value;
      }
      this.addEdge(fromId, targetId, label, condition, isRetry);
      this.implicitPrev = targetId;
      if (this.peek().type === "COMMA") {
        this.advance();
        continue;
      }
      break;
    }
  }
  parseIndentedArrows(parentId) {
    let count = 0;
    while (this.peek().type === "NEWLINE")
      this.advance();
    while (this.peek().type === "INDENT") {
      const indentPos = this.pos;
      this.advance();
      if (count > 0 && this.peek().type === "COMMENT") {
        while (this.peek().type === "NEWLINE" || this.peek().type === "COMMENT")
          this.advance();
        continue;
      }
      if (!this.isArrow(this.peek().type)) {
        this.pos = indentPos;
        break;
      }
      this.parseInlineConnections(parentId);
      count++;
      while (this.peek().type === "NEWLINE" || this.peek().type === "COMMENT")
        this.advance();
    }
    if (count > 0)
      this.implicitPrev = null;
    return count;
  }
  parseDecisionBranches(decisionId) {
    let branchCount = 0;
    while (this.peek().type === "NEWLINE")
      this.advance();
    while (this.peek().type === "INDENT") {
      const indentPos = this.pos;
      this.advance();
      if (this.isArrow(this.peek().type)) {
        const arrowTok = this.advance();
        const isRetry = arrowTok.type === "RETRY_ARROW";
        let condition;
        let label;
        if (this.peek().type === "CONDITION") {
          condition = this.advance().value;
        } else if (this.peek().type === "TEXT") {
          const maybeCondition = this.peek().value;
          const savedInner = this.pos;
          this.advance();
          if (this.peek().type === "COLON") {
            this.advance();
            condition = maybeCondition;
          } else {
            this.pos = savedInner;
          }
        }
        let targetLabel = "";
        let targetShape = "process";
        let targetFirst = null;
        let targetLast = null;
        if (this.peek().type === "SHAPE_KEYWORD") {
          targetShape = this.advance().value;
          if (this.peek().type === "TEXT" || this.peek().type === "STRING") {
            targetFirst = targetLast = this.advance();
            targetLabel = targetFirst.value;
          }
        } else if (this.peek().type === "TEXT") {
          targetFirst = targetLast = this.advance();
          targetLabel = targetFirst.value;
          while (this.peek().type === "TEXT") {
            targetLast = this.advance();
            targetLabel += " " + targetLast.value;
          }
        } else if (this.peek().type === "STRING") {
          targetFirst = targetLast = this.advance();
          targetLabel = targetFirst.value;
        } else if (this.peek().type === "AT_ID") {
          const refTok = this.advance();
          const refId = refTok.value;
          const resolvedId = this.idMap.get(refId);
          this.noteAlias(refTok, resolvedId, "reference");
          targetLabel = resolvedId ?? refId;
        }
        if (!targetLabel)
          continue;
        const targetId = this.ensureNode(targetLabel, targetShape, arrowTok.line);
        if (targetFirst && targetLast)
          this.noteLabel(targetId, targetFirst, targetLast, "reference");
        if (this.peek().type === "COLON") {
          this.advance();
          if (this.peek().type === "STRING")
            label = this.advance().value;
          else if (this.peek().type === "TEXT")
            label = this.advance().value;
        }
        this.addEdge(decisionId, targetId, label, condition, isRetry);
        branchCount++;
        while (this.peek().type === "NEWLINE")
          this.advance();
      } else {
        this.pos = indentPos;
        break;
      }
    }
    return branchCount;
  }
  guardProgress(loopStart) {
    if (this.pos > loopStart)
      return;
    if (this.isAtEnd()) {
      const t = this.peek();
      throw new ParseError("parser made no progress", t.line, t.col);
    }
    this.advance();
  }
  tryParseStyle() {
    if (this.peek().type !== "LBRACE")
      return null;
    this.advance();
    const style = {};
    while (this.peek().type !== "RBRACE" && !this.isAtEnd()) {
      const loopStart = this.pos;
      if (this.peek().type === "TEXT") {
        const key = this.advance().value;
        if (this.peek().type === "COLON") {
          this.advance();
          let value = "";
          if (this.peek().type === "STRING")
            value = this.advance().value;
          else if (this.peek().type === "TEXT")
            value = this.advance().value;
          switch (key.toLowerCase()) {
            case "fill":
              style.fill = value;
              break;
            case "stroke":
              style.stroke = value;
              break;
            case "text":
              style.text = value;
              break;
            case "border":
              style.border = value;
              break;
          }
        }
      }
      if (this.peek().type === "COMMA")
        this.advance();
      if (this.peek().type === "NEWLINE")
        this.advance();
      this.guardProgress(loopStart);
    }
    this.match("RBRACE");
    return Object.keys(style).length > 0 ? style : null;
  }
  ensureNode(label, shape, line) {
    for (const [id, node] of this.doc.nodes) {
      if (node.label === label) {
        if (shape !== "process" && node.shape === "process") {
          node.shape = shape;
        }
        return id;
      }
    }
    this.nodeCounter++;
    const id = `n${this.nodeCounter}`;
    const node = {
      id,
      label,
      shape,
      line,
      group: this.currentGroup ?? undefined,
      lane: this.currentLane ?? undefined
    };
    this.doc.nodes.set(id, node);
    return id;
  }
  addEdge(from, to, label, condition, retry) {
    const exists = this.doc.edges.some((e) => e.from === from && e.to === to && e.condition === condition);
    if (exists)
      return;
    const isMagicRetry = label === "try again" || label === "resend";
    this.doc.edges.push({
      from,
      to,
      label,
      condition,
      retry: retry || isMagicRetry || undefined
    });
  }
  noteLabel(nodeId, first, last, kind) {
    const quoted = first.type === "STRING";
    const startCol = quoted ? first.col + 1 : first.col;
    const endCol = (last.type === "STRING" ? last.col + 1 : last.col) + last.value.length;
    this.occurrences.push({ nodeId, line: first.line, startCol, endCol, kind, quoted });
  }
  noteAlias(tok, nodeId, kind) {
    this.aliasOccurrences.push({
      name: tok.value,
      nodeId,
      line: tok.line,
      startCol: tok.col,
      endCol: tok.col + 1 + tok.value.length,
      kind
    });
  }
  nodeExistsByLabel(label) {
    for (const [_, node] of this.doc.nodes) {
      if (node.label === label)
        return true;
    }
    return false;
  }
  makeGroupId(label) {
    return `g_${label.toLowerCase().replace(/[^a-z0-9]/g, "_")}`;
  }
}
// node_modules/@dagrejs/dagre/dist/dagre.esm.js
var ge = Object.defineProperty;
var hn = (e, n, t) => (n in e) ? ge(e, n, { enumerable: true, configurable: true, writable: true, value: t }) : e[n] = t;
var fn = (e, n) => {
  for (var t in n)
    ge(e, t, { get: n[t], enumerable: true });
};
var pe = (e, n, t) => hn(e, typeof n != "symbol" ? n + "" : n, t);
var z = {};
fn(z, { Graph: () => p, alg: () => R, json: () => ye, version: () => pn });
var bn = Object.defineProperty;
var Le = (e, n) => {
  for (var t in n)
    bn(e, t, { get: n[t], enumerable: true });
};
var p = class {
  constructor(e) {
    this._isDirected = true, this._isMultigraph = false, this._isCompound = false, this._nodes = {}, this._in = {}, this._preds = {}, this._out = {}, this._sucs = {}, this._edgeObjs = {}, this._edgeLabels = {}, this._nodeCount = 0, this._edgeCount = 0, this._defaultNodeLabelFn = () => {}, this._defaultEdgeLabelFn = () => {}, e && (this._isDirected = ("directed" in e) ? e.directed : true, this._isMultigraph = ("multigraph" in e) ? e.multigraph : false, this._isCompound = ("compound" in e) ? e.compound : false), this._isCompound && (this._parent = {}, this._children = {}, this._children["\x00"] = {});
  }
  isDirected() {
    return this._isDirected;
  }
  isMultigraph() {
    return this._isMultigraph;
  }
  isCompound() {
    return this._isCompound;
  }
  setGraph(e) {
    return this._label = e, this;
  }
  graph() {
    return this._label;
  }
  setDefaultNodeLabel(e) {
    return typeof e != "function" ? this._defaultNodeLabelFn = () => e : this._defaultNodeLabelFn = e, this;
  }
  nodeCount() {
    return this._nodeCount;
  }
  nodes() {
    return Object.keys(this._nodes);
  }
  sources() {
    return this.nodes().filter((e) => Object.keys(this._in[e]).length === 0);
  }
  sinks() {
    return this.nodes().filter((e) => Object.keys(this._out[e]).length === 0);
  }
  setNodes(e, n) {
    return e.forEach((t) => {
      n !== undefined ? this.setNode(t, n) : this.setNode(t);
    }), this;
  }
  setNode(e, n) {
    return e in this._nodes ? (arguments.length > 1 && (this._nodes[e] = n), this) : (this._nodes[e] = arguments.length > 1 ? n : this._defaultNodeLabelFn(e), this._isCompound && (this._parent[e] = "\x00", this._children[e] = {}, this._children["\x00"][e] = true), this._in[e] = {}, this._preds[e] = {}, this._out[e] = {}, this._sucs[e] = {}, ++this._nodeCount, this);
  }
  node(e) {
    return this._nodes[e];
  }
  hasNode(e) {
    return e in this._nodes;
  }
  removeNode(e) {
    if (e in this._nodes) {
      let n = (t) => this.removeEdge(this._edgeObjs[t]);
      delete this._nodes[e], this._isCompound && (this._removeFromParentsChildList(e), delete this._parent[e], this.children(e).forEach((t) => {
        this.setParent(t);
      }), delete this._children[e]), Object.keys(this._in[e]).forEach(n), delete this._in[e], delete this._preds[e], Object.keys(this._out[e]).forEach(n), delete this._out[e], delete this._sucs[e], --this._nodeCount;
    }
    return this;
  }
  setParent(e, n) {
    if (!this._isCompound)
      throw new Error("Cannot set parent in a non-compound graph");
    if (n === undefined)
      n = "\x00";
    else {
      n += "";
      for (let t = n;t !== undefined; t = this.parent(t))
        if (t === e)
          throw new Error("Setting " + n + " as parent of " + e + " would create a cycle");
      this.setNode(n);
    }
    return this.setNode(e), this._removeFromParentsChildList(e), this._parent[e] = n, this._children[n][e] = true, this;
  }
  parent(e) {
    if (this._isCompound) {
      let n = this._parent[e];
      if (n !== "\x00")
        return n;
    }
  }
  children(e = "\x00") {
    if (this._isCompound) {
      let n = this._children[e];
      if (n)
        return Object.keys(n);
    } else {
      if (e === "\x00")
        return this.nodes();
      if (this.hasNode(e))
        return [];
    }
    return [];
  }
  predecessors(e) {
    let n = this._preds[e];
    if (n)
      return Object.keys(n);
  }
  successors(e) {
    let n = this._sucs[e];
    if (n)
      return Object.keys(n);
  }
  neighbors(e) {
    let n = this.predecessors(e);
    if (n) {
      let t = new Set(n);
      for (let r of this.successors(e))
        t.add(r);
      return Array.from(t.values());
    }
  }
  isLeaf(e) {
    let n;
    return this.isDirected() ? n = this.successors(e) : n = this.neighbors(e), n.length === 0;
  }
  filterNodes(e) {
    let n = new this.constructor({ directed: this._isDirected, multigraph: this._isMultigraph, compound: this._isCompound });
    n.setGraph(this.graph()), Object.entries(this._nodes).forEach(([o, i]) => {
      e(o) && n.setNode(o, i);
    }), Object.values(this._edgeObjs).forEach((o) => {
      n.hasNode(o.v) && n.hasNode(o.w) && n.setEdge(o, this.edge(o));
    });
    let t = {}, r = (o) => {
      let i = this.parent(o);
      return !i || n.hasNode(i) ? (t[o] = i != null ? i : undefined, i != null ? i : undefined) : (i in t) ? t[i] : r(i);
    };
    return this._isCompound && n.nodes().forEach((o) => n.setParent(o, r(o))), n;
  }
  setDefaultEdgeLabel(e) {
    return typeof e != "function" ? this._defaultEdgeLabelFn = () => e : this._defaultEdgeLabelFn = e, this;
  }
  edgeCount() {
    return this._edgeCount;
  }
  edges() {
    return Object.values(this._edgeObjs);
  }
  setPath(e, n) {
    return e.reduce((t, r) => (n !== undefined ? this.setEdge(t, r, n) : this.setEdge(t, r), r)), this;
  }
  setEdge(e, n, t, r) {
    let o, i, s, a, d = false;
    typeof e == "object" && e !== null && "v" in e ? (o = e.v, i = e.w, s = e.name, arguments.length === 2 && (a = n, d = true)) : (o = e, i = n, s = r, arguments.length > 2 && (a = t, d = true)), o = "" + o, i = "" + i, s !== undefined && (s = "" + s);
    let l = C(this._isDirected, o, i, s);
    if (l in this._edgeLabels)
      return d && (this._edgeLabels[l] = a), this;
    if (s !== undefined && !this._isMultigraph)
      throw new Error("Cannot set a named edge when isMultigraph = false");
    this.setNode(o), this.setNode(i), this._edgeLabels[l] = d ? a : this._defaultEdgeLabelFn(o, i, s);
    let u = gn(this._isDirected, o, i, s);
    return o = u.v, i = u.w, Object.freeze(u), this._edgeObjs[l] = u, me(this._preds[i], o), me(this._sucs[o], i), this._in[i][l] = u, this._out[o][l] = u, this._edgeCount++, this;
  }
  edge(e, n, t) {
    let r = arguments.length === 1 ? Y(this._isDirected, e) : C(this._isDirected, e, n, t);
    return this._edgeLabels[r];
  }
  edgeAsObj(e, n, t) {
    let r = arguments.length === 1 ? this.edge(e) : this.edge(e, n, t);
    return typeof r != "object" ? { label: r } : r;
  }
  hasEdge(e, n, t) {
    return (arguments.length === 1 ? Y(this._isDirected, e) : C(this._isDirected, e, n, t)) in this._edgeLabels;
  }
  removeEdge(e, n, t) {
    let r = arguments.length === 1 ? Y(this._isDirected, e) : C(this._isDirected, e, n, t), o = this._edgeObjs[r];
    if (o) {
      let { v: i, w: s } = o;
      delete this._edgeLabels[r], delete this._edgeObjs[r], Ee(this._preds[s], i), Ee(this._sucs[i], s), delete this._in[s][r], delete this._out[i][r], this._edgeCount--;
    }
    return this;
  }
  inEdges(e, n) {
    return this.isDirected() ? this.filterEdges(this._in[e], e, n) : this.nodeEdges(e, n);
  }
  outEdges(e, n) {
    return this.isDirected() ? this.filterEdges(this._out[e], e, n) : this.nodeEdges(e, n);
  }
  nodeEdges(e, n) {
    if (e in this._nodes)
      return this.filterEdges({ ...this._in[e], ...this._out[e] }, e, n);
  }
  _removeFromParentsChildList(e) {
    delete this._children[this._parent[e]][e];
  }
  filterEdges(e, n, t) {
    if (!e)
      return;
    let r = Object.values(e);
    return t ? r.filter((o) => o.v === n && o.w === t || o.v === t && o.w === n) : r;
  }
};
function me(e, n) {
  e[n] ? e[n]++ : e[n] = 1;
}
function Ee(e, n) {
  e[n] !== undefined && !--e[n] && delete e[n];
}
function C(e, n, t, r) {
  let o = "" + n, i = "" + t;
  if (!e && o > i) {
    let s = o;
    o = i, i = s;
  }
  return o + "\x01" + i + "\x01" + (r === undefined ? "\x00" : r);
}
function gn(e, n, t, r) {
  let o = "" + n, i = "" + t;
  if (!e && o > i) {
    let a = o;
    o = i, i = a;
  }
  let s = { v: o, w: i };
  return r && (s.name = r), s;
}
function Y(e, n) {
  return C(e, n.v, n.w, n.name);
}
var pn = "4.0.1";
var ye = {};
Le(ye, { read: () => yn, write: () => mn });
function mn(e) {
  let n = { options: { directed: e.isDirected(), multigraph: e.isMultigraph(), compound: e.isCompound() }, nodes: En(e), edges: Ln(e) }, t = e.graph();
  return t !== undefined && (n.value = structuredClone(t)), n;
}
function En(e) {
  return e.nodes().map((n) => {
    let t = e.node(n), r = e.parent(n), o = { v: n };
    return t !== undefined && (o.value = t), r !== undefined && (o.parent = r), o;
  });
}
function Ln(e) {
  return e.edges().map((n) => {
    let t = e.edge(n), r = { v: n.v, w: n.w };
    return n.name !== undefined && (r.name = n.name), t !== undefined && (r.value = t), r;
  });
}
function yn(e) {
  let n = new p(e.options);
  return e.value !== undefined && n.setGraph(e.value), e.nodes.forEach((t) => {
    n.setNode(t.v, t.value), t.parent && n.setParent(t.v, t.parent);
  }), e.edges.forEach((t) => {
    n.setEdge({ v: t.v, w: t.w, name: t.name }, t.value);
  }), n;
}
var R = {};
Le(R, { CycleException: () => D, bellmanFord: () => we, components: () => Gn, dijkstra: () => F, dijkstraAll: () => _n, findCycles: () => xn, floydWarshall: () => On, isAcyclic: () => Cn, postorder: () => Pn, preorder: () => Mn, prim: () => jn, shortestPaths: () => Sn, tarjan: () => Ge, topsort: () => ke });
var wn = () => 1;
function we(e, n, t, r) {
  return Nn(e, String(n), t || wn, r || function(o) {
    return e.outEdges(o);
  });
}
function Nn(e, n, t, r) {
  let o = {}, i, s = 0, a = e.nodes(), d = function(c) {
    let h = t(c);
    o[c.v].distance + h < o[c.w].distance && (o[c.w] = { distance: o[c.v].distance + h, predecessor: c.v }, i = true);
  }, l = function() {
    a.forEach(function(c) {
      r(c).forEach(function(h) {
        let f = h.v === c ? h.v : h.w, g = f === h.v ? h.w : h.v;
        d({ v: f, w: g });
      });
    });
  };
  a.forEach(function(c) {
    let h = c === n ? 0 : Number.POSITIVE_INFINITY;
    o[c] = { distance: h, predecessor: "" };
  });
  let u = a.length;
  for (let c = 1;c < u && (i = false, s++, l(), !!i); c++)
    ;
  if (s === u - 1 && (i = false, l(), i))
    throw new Error("The graph contains a negative weight cycle");
  return o;
}
function Gn(e) {
  let n = {}, t = [], r;
  function o(i) {
    i in n || (n[i] = true, r.push(i), e.successors(i).forEach(o), e.predecessors(i).forEach(o));
  }
  return e.nodes().forEach(function(i) {
    r = [], o(i), r.length && t.push(r);
  }), t;
}
var Ne = class {
  constructor() {
    this._arr = [], this._keyIndices = {};
  }
  size() {
    return this._arr.length;
  }
  keys() {
    return this._arr.map((e) => e.key);
  }
  has(e) {
    return e in this._keyIndices;
  }
  priority(e) {
    let n = this._keyIndices[e];
    if (n !== undefined)
      return this._arr[n].priority;
  }
  min() {
    if (this.size() === 0)
      throw new Error("Queue underflow");
    return this._arr[0].key;
  }
  add(e, n) {
    let t = this._keyIndices, r = String(e);
    if (!(r in t)) {
      let o = this._arr, i = o.length;
      return t[r] = i, o.push({ key: r, priority: n }), this._decrease(i), true;
    }
    return false;
  }
  removeMin() {
    this._swap(0, this._arr.length - 1);
    let e = this._arr.pop();
    return delete this._keyIndices[e.key], this._heapify(0), e.key;
  }
  decrease(e, n) {
    let t = this._keyIndices[e];
    if (t === undefined)
      throw new Error(`Key not found: ${e}`);
    let r = this._arr[t].priority;
    if (n > r)
      throw new Error(`New priority is greater than current priority. Key: ${e} Old: ${r} New: ${n}`);
    this._arr[t].priority = n, this._decrease(t);
  }
  _heapify(e) {
    let n = this._arr, t = 2 * e, r = t + 1, o = e;
    t < n.length && (o = n[t].priority < n[o].priority ? t : o, r < n.length && (o = n[r].priority < n[o].priority ? r : o), o !== e && (this._swap(e, o), this._heapify(o)));
  }
  _decrease(e) {
    let n = this._arr, t = n[e].priority, r;
    for (;e !== 0 && (r = e >> 1, !(n[r].priority < t)); )
      this._swap(e, r), e = r;
  }
  _swap(e, n) {
    let t = this._arr, r = this._keyIndices, o = t[e], i = t[n];
    t[e] = i, t[n] = o, r[i.key] = e, r[o.key] = n;
  }
};
var kn = () => 1;
function F(e, n, t, r) {
  let o = function(i) {
    return e.outEdges(i);
  };
  return vn(e, String(n), t || kn, r || o);
}
function vn(e, n, t, r) {
  let o = {}, i = new Ne, s, a, d = function(l) {
    let u = l.v !== s ? l.v : l.w, c = o[u], h = t(l), f = a.distance + h;
    if (h < 0)
      throw new Error("dijkstra does not allow negative edge weights. Bad edge: " + l + " Weight: " + h);
    f < c.distance && (c.distance = f, c.predecessor = s, i.decrease(u, f));
  };
  for (e.nodes().forEach(function(l) {
    let u = l === n ? 0 : Number.POSITIVE_INFINITY;
    o[l] = { distance: u, predecessor: "" }, i.add(l, u);
  });i.size() > 0 && (s = i.removeMin(), a = o[s], a.distance !== Number.POSITIVE_INFINITY); )
    r(s).forEach(d);
  return o;
}
function _n(e, n, t) {
  return e.nodes().reduce(function(r, o) {
    return r[o] = F(e, o, n, t), r;
  }, {});
}
function Ge(e) {
  let n = 0, t = [], r = {}, o = [];
  function i(s) {
    let a = r[s] = { onStack: true, lowlink: n, index: n++ };
    if (t.push(s), e.successors(s).forEach(function(d) {
      d in r ? r[d].onStack && (a.lowlink = Math.min(a.lowlink, r[d].index)) : (i(d), a.lowlink = Math.min(a.lowlink, r[d].lowlink));
    }), a.lowlink === a.index) {
      let d = [], l;
      do
        l = t.pop(), r[l].onStack = false, d.push(l);
      while (s !== l);
      o.push(d);
    }
  }
  return e.nodes().forEach(function(s) {
    s in r || i(s);
  }), o;
}
function xn(e) {
  return Ge(e).filter(function(n) {
    return n.length > 1 || n.length === 1 && e.hasEdge(n[0], n[0]);
  });
}
var Tn = () => 1;
function On(e, n, t) {
  return In(e, n || Tn, t || function(r) {
    return e.outEdges(r);
  });
}
function In(e, n, t) {
  let r = {}, o = e.nodes();
  return o.forEach(function(i) {
    r[i] = {}, r[i][i] = { distance: 0, predecessor: "" }, o.forEach(function(s) {
      i !== s && (r[i][s] = { distance: Number.POSITIVE_INFINITY, predecessor: "" });
    }), t(i).forEach(function(s) {
      let a = s.v === i ? s.w : s.v, d = n(s);
      r[i][a] = { distance: d, predecessor: i };
    });
  }), o.forEach(function(i) {
    let s = r[i];
    o.forEach(function(a) {
      let d = r[a];
      o.forEach(function(l) {
        let u = d[i], c = s[l], h = d[l], f = u.distance + c.distance;
        f < h.distance && (h.distance = f, h.predecessor = c.predecessor);
      });
    });
  }), r;
}
var D = class extends Error {
  constructor(...e) {
    super(...e);
  }
};
function ke(e) {
  let n = {}, t = {}, r = [];
  function o(i) {
    if (i in t)
      throw new D;
    i in n || (t[i] = true, n[i] = true, e.predecessors(i).forEach(o), delete t[i], r.push(i));
  }
  if (e.sinks().forEach(o), Object.keys(n).length !== e.nodeCount())
    throw new D;
  return r;
}
function Cn(e) {
  try {
    ke(e);
  } catch (n) {
    if (n instanceof D)
      return false;
    throw n;
  }
  return true;
}
function Rn(e, n, t, r, o) {
  Array.isArray(n) || (n = [n]);
  let i = (a) => {
    var d;
    return (d = e.isDirected() ? e.successors(a) : e.neighbors(a)) != null ? d : [];
  }, s = {};
  return n.forEach(function(a) {
    if (!e.hasNode(a))
      throw new Error("Graph does not have node: " + a);
    o = ve(e, a, t === "post", s, i, r, o);
  }), o;
}
function ve(e, n, t, r, o, i, s) {
  return n in r || (r[n] = true, t || (s = i(s, n)), o(n).forEach(function(a) {
    s = ve(e, a, t, r, o, i, s);
  }), t && (s = i(s, n))), s;
}
function _e(e, n, t) {
  return Rn(e, n, t, function(r, o) {
    return r.push(o), r;
  }, []);
}
function Pn(e, n) {
  return _e(e, n, "post");
}
function Mn(e, n) {
  return _e(e, n, "pre");
}
function jn(e, n) {
  let t = new p, r = {}, o = new Ne, i;
  function s(d) {
    let l = d.v === i ? d.w : d.v, u = o.priority(l);
    if (u !== undefined) {
      let c = n(d);
      c < u && (r[l] = i, o.decrease(l, c));
    }
  }
  if (e.nodeCount() === 0)
    return t;
  e.nodes().forEach(function(d) {
    o.add(d, Number.POSITIVE_INFINITY), t.setNode(d);
  }), o.decrease(e.nodes()[0], 0);
  let a = false;
  for (;o.size() > 0; ) {
    if (i = o.removeMin(), i in r)
      t.setEdge(i, r[i]);
    else {
      if (a)
        throw new Error("Input graph is not connected: " + e);
      a = true;
    }
    e.nodeEdges(i).forEach(s);
  }
  return t;
}
function Sn(e, n, t, r) {
  return Fn(e, n, t, r != null ? r : (o) => {
    let i = e.outEdges(o);
    return i != null ? i : [];
  });
}
function Fn(e, n, t, r) {
  if (t === undefined)
    return F(e, n, t, r);
  let o = false, i = e.nodes();
  for (let s = 0;s < i.length; s++) {
    let a = r(i[s]);
    for (let d = 0;d < a.length; d++) {
      let l = a[d], u = l.v === i[s] ? l.v : l.w, c = u === l.v ? l.w : l.v;
      t({ v: u, w: c }) < 0 && (o = true);
    }
    if (o)
      return we(e, n, t, r);
  }
  return F(e, n, t, r);
}
function w(e, n, t, r) {
  let o = r;
  for (;e.hasNode(o); )
    o = j(r);
  return t.dummy = n, e.setNode(o, t), o;
}
function xe(e) {
  let n = new p().setGraph(e.graph());
  return e.nodes().forEach((t) => n.setNode(t, e.node(t))), e.edges().forEach((t) => {
    let r = n.edge(t.v, t.w) || { weight: 0, minlen: 1 }, o = e.edge(t);
    n.setEdge(t.v, t.w, { weight: r.weight + o.weight, minlen: Math.max(r.minlen, o.minlen) });
  }), n;
}
function A(e) {
  let n = new p({ multigraph: e.isMultigraph() }).setGraph(e.graph());
  return e.nodes().forEach((t) => {
    e.children(t).length || n.setNode(t, e.node(t));
  }), e.edges().forEach((t) => {
    n.setEdge(t, e.edge(t));
  }), n;
}
function H(e, n) {
  let { x: t, y: r } = e, o = n.x - t, i = n.y - r, s = e.width / 2, a = e.height / 2;
  if (!o && !i)
    throw new Error("Not possible to find intersection inside of the rectangle");
  let d, l;
  return Math.abs(i) * s > Math.abs(o) * a ? (i < 0 && (a = -a), d = a * o / i, l = a) : (o < 0 && (s = -s), d = s, l = s * i / o), { x: t + d, y: r + l };
}
function N(e) {
  let n = k(X(e) + 1).map(() => []);
  return e.nodes().forEach((t) => {
    let r = e.node(t), o = r.rank;
    o !== undefined && (n[o] || (n[o] = []), n[o][r.order] = t);
  }), n;
}
function Te(e) {
  let n = e.nodes().map((r) => {
    let o = e.node(r).rank;
    return o === undefined ? Number.MAX_VALUE : o;
  }), t = L(Math.min, n);
  e.nodes().forEach((r) => {
    let o = e.node(r);
    Object.hasOwn(o, "rank") && (o.rank -= t);
  });
}
function Oe(e) {
  let n = e.nodes().map((s) => e.node(s).rank).filter((s) => s !== undefined), t = L(Math.min, n), r = [];
  e.nodes().forEach((s) => {
    let a = e.node(s).rank - t;
    r[a] || (r[a] = []), r[a].push(s);
  });
  let o = 0, i = e.graph().nodeRankFactor;
  Array.from(r).forEach((s, a) => {
    s === undefined && a % i !== 0 ? --o : s !== undefined && o && s.forEach((d) => e.node(d).rank += o);
  });
}
function q(e, n, t, r) {
  let o = { width: 0, height: 0 };
  return arguments.length >= 4 && (o.rank = t, o.order = r), w(e, "border", o, n);
}
function Dn(e, n = Ie) {
  let t = [];
  for (let r = 0;r < e.length; r += n) {
    let o = e.slice(r, r + n);
    t.push(o);
  }
  return t;
}
var Ie = 65535;
function L(e, n) {
  if (n.length > Ie) {
    let t = Dn(n);
    return e(...t.map((r) => e(...r)));
  } else
    return e(...n);
}
function X(e) {
  let t = e.nodes().map((r) => {
    let o = e.node(r).rank;
    return o === undefined ? Number.MIN_VALUE : o;
  });
  return L(Math.max, t);
}
function Ce(e, n) {
  let t = { lhs: [], rhs: [] };
  return e.forEach((r) => {
    n(r) ? t.lhs.push(r) : t.rhs.push(r);
  }), t;
}
function P(e, n) {
  let t = Date.now();
  try {
    return n();
  } finally {
    console.log(e + " time: " + (Date.now() - t) + "ms");
  }
}
function M(e, n) {
  return n();
}
var An = 0;
function j(e) {
  let n = ++An;
  return e + ("" + n);
}
function k(e, n, t = 1) {
  n == null && (n = e, e = 0);
  let r = (i) => i < n;
  t < 0 && (r = (i) => n < i);
  let o = [];
  for (let i = e;r(i); i += t)
    o.push(i);
  return o;
}
function T(e, n) {
  let t = {};
  for (let r of n)
    e[r] !== undefined && (t[r] = e[r]);
  return t;
}
function O(e, n) {
  let t;
  return typeof n == "string" ? t = (r) => r[n] : t = n, Object.entries(e).reduce((r, [o, i]) => (r[o] = t(i, o), r), {});
}
function Re(e, n) {
  return e.reduce((t, r, o) => (t[r] = n[o], t), {});
}
var _ = "\x00";
var U = "3.0.0";
var K = class {
  constructor() {
    pe(this, "_sentinel");
    let n = {};
    n._next = n._prev = n, this._sentinel = n;
  }
  dequeue() {
    let n = this._sentinel, t = n._prev;
    if (t !== n)
      return Pe(t), t;
  }
  enqueue(n) {
    let t = this._sentinel;
    n._prev && n._next && Pe(n), n._next = t._next, t._next._prev = n, t._next = n, n._prev = t;
  }
  toString() {
    let n = [], t = this._sentinel, r = t._prev;
    for (;r !== t; )
      n.push(JSON.stringify(r, Vn)), r = r._prev;
    return "[" + n.join(", ") + "]";
  }
};
function Pe(e) {
  e._prev._next = e._next, e._next._prev = e._prev, delete e._next, delete e._prev;
}
function Vn(e, n) {
  if (e !== "_next" && e !== "_prev")
    return n;
}
var Me = K;
var Wn = () => 1;
function Q(e, n) {
  if (e.nodeCount() <= 1)
    return [];
  let t = Yn(e, n || Wn);
  return Bn(t.graph, t.buckets, t.zeroIdx).flatMap((o) => e.outEdges(o.v, o.w) || []);
}
function Bn(e, n, t) {
  var a;
  let r = [], o = n[n.length - 1], i = n[0], s;
  for (;e.nodeCount(); ) {
    for (;s = i.dequeue(); )
      $(e, n, t, s);
    for (;s = o.dequeue(); )
      $(e, n, t, s);
    if (e.nodeCount()) {
      for (let d = n.length - 2;d > 0; --d)
        if (s = (a = n[d]) == null ? undefined : a.dequeue(), s) {
          r = r.concat($(e, n, t, s, true) || []);
          break;
        }
    }
  }
  return r;
}
function $(e, n, t, r, o) {
  let i = [], s = o ? i : undefined;
  return (e.inEdges(r.v) || []).forEach((a) => {
    let d = e.edge(a), l = e.node(a.v);
    o && i.push({ v: a.v, w: a.w }), l.out -= d, J(n, t, l);
  }), (e.outEdges(r.v) || []).forEach((a) => {
    let d = e.edge(a), l = a.w, u = e.node(l);
    u.in -= d, J(n, t, u);
  }), e.removeNode(r.v), s;
}
function Yn(e, n) {
  let t = new p, r = 0, o = 0;
  e.nodes().forEach((a) => {
    t.setNode(a, { v: a, in: 0, out: 0 });
  }), e.edges().forEach((a) => {
    let d = t.edge(a.v, a.w) || 0, l = n(a), u = d + l;
    t.setEdge(a.v, a.w, u);
    let c = t.node(a.v), h = t.node(a.w);
    o = Math.max(o, c.out += l), r = Math.max(r, h.in += l);
  });
  let i = zn(o + r + 3).map(() => new Me), s = r + 1;
  return t.nodes().forEach((a) => {
    J(i, s, t.node(a));
  }), { graph: t, buckets: i, zeroIdx: s };
}
function J(e, n, t) {
  var r, o, i;
  t.out ? t.in ? (i = e[t.out - t.in + n]) == null || i.enqueue(t) : (o = e[e.length - 1]) == null || o.enqueue(t) : (r = e[0]) == null || r.enqueue(t);
}
function zn(e) {
  let n = [];
  for (let t = 0;t < e; t++)
    n.push(t);
  return n;
}
function je(e) {
  (e.graph().acyclicer === "greedy" ? Q(e, t(e)) : Hn(e)).forEach((r) => {
    let o = e.edge(r);
    e.removeEdge(r), o.forwardName = r.name, o.reversed = true, e.setEdge(r.w, r.v, o, j("rev"));
  });
  function t(r) {
    return (o) => r.edge(o).weight;
  }
}
function Hn(e) {
  let n = [], t = {}, r = {};
  function o(i) {
    Object.hasOwn(r, i) || (r[i] = true, t[i] = true, e.outEdges(i).forEach((s) => {
      Object.hasOwn(t, s.w) ? n.push(s) : o(s.w);
    }), delete t[i]);
  }
  return e.nodes().forEach(o), n;
}
function Se(e) {
  e.edges().forEach((n) => {
    let t = e.edge(n);
    if (t.reversed) {
      e.removeEdge(n);
      let r = t.forwardName;
      delete t.reversed, delete t.forwardName, e.setEdge(n.w, n.v, t, r);
    }
  });
}
function Fe(e) {
  e.graph().dummyChains = [], e.edges().forEach((n) => Xn(e, n));
}
function Xn(e, n) {
  let t = n.v, r = e.node(t).rank, o = n.w, i = e.node(o).rank, s = n.name, a = e.edge(n), d = a.labelRank;
  if (i === r + 1)
    return;
  e.removeEdge(n);
  let l, u, c;
  for (c = 0, ++r;r < i; ++c, ++r)
    a.points = [], u = { width: 0, height: 0, edgeLabel: a, edgeObj: n, rank: r }, l = w(e, "edge", u, "_d"), r === d && (u.width = a.width, u.height = a.height, u.dummy = "edge-label", u.labelpos = a.labelpos), e.setEdge(t, l, { weight: a.weight }, s), c === 0 && e.graph().dummyChains.push(l), t = l;
  e.setEdge(t, o, { weight: a.weight }, s);
}
function De(e) {
  e.graph().dummyChains.forEach((n) => {
    let t = e.node(n), r = t.edgeLabel, o;
    for (e.setEdge(t.edgeObj, r);t.dummy; )
      o = e.successors(n)[0], e.removeNode(n), r.points.push({ x: t.x, y: t.y }), t.dummy === "edge-label" && (r.x = t.x, r.y = t.y, r.width = t.width, r.height = t.height), n = o, t = e.node(n);
  });
}
function S(e) {
  let n = {};
  function t(r) {
    let o = e.node(r);
    if (Object.hasOwn(n, r))
      return o.rank;
    n[r] = true;
    let i = e.outEdges(r), s = i ? i.map((d) => d == null ? Number.POSITIVE_INFINITY : t(d.w) - e.edge(d).minlen) : [], a = L(Math.min, s);
    return a === Number.POSITIVE_INFINITY && (a = 0), o.rank = a;
  }
  e.sources().forEach(t);
}
function v(e, n) {
  return e.node(n.w).rank - e.node(n.v).rank - e.edge(n).minlen;
}
var V = Kn;
function Kn(e) {
  let n = new p({ directed: false }), t = e.nodes();
  if (t.length === 0)
    throw new Error("Graph must have at least one node");
  let r = t[0], o = e.nodeCount();
  n.setNode(r, {});
  let i, s;
  for (;$n(n, e) < o && (i = Jn(n, e), !!i); )
    s = n.hasNode(i.v) ? v(e, i) : -v(e, i), Qn(n, e, s);
  return n;
}
function $n(e, n) {
  function t(r) {
    let o = n.nodeEdges(r);
    o && o.forEach((i) => {
      let s = i.v, a = r === s ? i.w : s;
      !e.hasNode(a) && !v(n, i) && (e.setNode(a, {}), e.setEdge(r, a, {}), t(a));
    });
  }
  return e.nodes().forEach(t), e.nodeCount();
}
function Jn(e, n) {
  return n.edges().reduce((r, o) => {
    let i = Number.POSITIVE_INFINITY;
    return e.hasNode(o.v) !== e.hasNode(o.w) && (i = v(n, o)), i < r[0] ? [i, o] : r;
  }, [Number.POSITIVE_INFINITY, null])[1];
}
function Qn(e, n, t) {
  e.nodes().forEach((r) => n.node(r).rank += t);
}
var { preorder: Zn, postorder: et } = R;
var Ve = x;
x.initLowLimValues = ee;
x.initCutValues = Z;
x.calcCutValue = We;
x.leaveEdge = Ye;
x.enterEdge = ze;
x.exchangeEdges = He;
function x(e) {
  e = xe(e), S(e);
  let n = V(e);
  ee(n), Z(n, e);
  let t, r;
  for (;t = Ye(n); )
    r = ze(n, e, t), He(n, e, t, r);
}
function Z(e, n) {
  let t = et(e, e.nodes());
  t = t.slice(0, t.length - 1), t.forEach((r) => nt(e, n, r));
}
function nt(e, n, t) {
  let o = e.node(t).parent, i = e.edge(t, o);
  i.cutvalue = We(e, n, t);
}
function We(e, n, t) {
  let o = e.node(t).parent, i = true, s = n.edge(t, o), a = 0;
  s || (i = false, s = n.edge(o, t)), a = s.weight;
  let d = n.nodeEdges(t);
  return d && d.forEach((l) => {
    let u = l.v === t, c = u ? l.w : l.v;
    if (c !== o) {
      let h = u === i, f = n.edge(l).weight;
      if (a += h ? f : -f, rt(e, t, c)) {
        let b = e.edge(t, c).cutvalue;
        a += h ? -b : b;
      }
    }
  }), a;
}
function ee(e, n) {
  arguments.length < 2 && (n = e.nodes()[0]), Be(e, {}, 1, n);
}
function Be(e, n, t, r, o) {
  let i = t, s = e.node(r);
  n[r] = true;
  let a = e.neighbors(r);
  return a && a.forEach((d) => {
    Object.hasOwn(n, d) || (t = Be(e, n, t, d, r));
  }), s.low = i, s.lim = t++, o ? s.parent = o : delete s.parent, t;
}
function Ye(e) {
  return e.edges().find((n) => e.edge(n).cutvalue < 0);
}
function ze(e, n, t) {
  let { v: r, w: o } = t;
  n.hasEdge(r, o) || (r = t.w, o = t.v);
  let i = e.node(r), s = e.node(o), a = i, d = false;
  return i.lim > s.lim && (a = s, d = true), n.edges().filter((u) => d === Ae(e, e.node(u.v), a) && d !== Ae(e, e.node(u.w), a)).reduce((u, c) => v(n, c) < v(n, u) ? c : u);
}
function He(e, n, t, r) {
  let { v: o, w: i } = t;
  e.removeEdge(o, i), e.setEdge(r.v, r.w, {}), ee(e), Z(e, n), tt(e, n);
}
function tt(e, n) {
  let t = e.nodes().find((o) => !e.node(o).parent);
  if (!t)
    return;
  let r = Zn(e, [t]);
  r = r.slice(1), r.forEach((o) => {
    let s = e.node(o).parent, a = n.edge(o, s), d = false;
    a || (a = n.edge(s, o), d = true), n.node(o).rank = n.node(s).rank + (d ? a.minlen : -a.minlen);
  });
}
function rt(e, n, t) {
  return e.hasEdge(n, t);
}
function Ae(e, n, t) {
  return t.low <= n.lim && n.lim <= t.lim;
}
var Xe = ot;
function ot(e) {
  let n = e.graph().ranker;
  if (typeof n == "function")
    return n(e);
  switch (n) {
    case "network-simplex":
      qe(e);
      break;
    case "tight-tree":
      st(e);
      break;
    case "longest-path":
      it(e);
      break;
    case "none":
      break;
    default:
      qe(e);
  }
}
var it = S;
function st(e) {
  S(e), V(e);
}
function qe(e) {
  Ve(e);
}
var Ue = at;
function at(e) {
  let n = lt(e);
  e.graph().dummyChains.forEach((t) => {
    let r = e.node(t), o = r.edgeObj, i = dt(e, n, o.v, o.w), { path: s, lca: a } = i, d = 0, l = s[d], u = true;
    for (;t !== o.w; ) {
      if (r = e.node(t), u) {
        for (;(l = s[d]) !== a && e.node(l).maxRank < r.rank; )
          d++;
        l === a && (u = false);
      }
      if (!u) {
        for (;d < s.length - 1 && e.node(s[d + 1]).minRank <= r.rank; )
          d++;
        l = s[d];
      }
      l !== undefined && e.setParent(t, l), t = e.successors(t)[0];
    }
  });
}
function dt(e, n, t, r) {
  let o = [], i = [], s = Math.min(n[t].low, n[r].low), a = Math.max(n[t].lim, n[r].lim), d;
  d = t;
  do
    d = e.parent(d), o.push(d);
  while (d && (n[d].low > s || a > n[d].lim));
  let l = d, u = r;
  for (;(u = e.parent(u)) !== l; )
    i.push(u);
  return { path: o.concat(i.reverse()), lca: l };
}
function lt(e) {
  let n = {}, t = 0;
  function r(o) {
    let i = t;
    e.children(o).forEach(r), n[o] = { low: i, lim: t++ };
  }
  return e.children(_).forEach(r), n;
}
function Ke(e) {
  let n = w(e, "root", {}, "_root"), t = ut(e), r = Object.values(t), o = L(Math.max, r) - 1, i = 2 * o + 1;
  e.graph().nestingRoot = n, e.edges().forEach((a) => e.edge(a).minlen *= i);
  let s = ct(e) + 1;
  e.children(_).forEach((a) => $e(e, n, i, s, o, t, a)), e.graph().nodeRankFactor = i;
}
function $e(e, n, t, r, o, i, s) {
  var c;
  let a = e.children(s);
  if (!a.length) {
    s !== n && e.setEdge(n, s, { weight: 0, minlen: t });
    return;
  }
  let d = q(e, "_bt"), l = q(e, "_bb"), u = e.node(s);
  e.setParent(d, s), u.borderTop = d, e.setParent(l, s), u.borderBottom = l, a.forEach((h) => {
    var y;
    $e(e, n, t, r, o, i, h);
    let f = e.node(h), g = f.borderTop ? f.borderTop : h, b = f.borderBottom ? f.borderBottom : h, m = f.borderTop ? r : 2 * r, E = g !== b ? 1 : o - ((y = i[s]) != null ? y : 0) + 1;
    e.setEdge(d, g, { weight: m, minlen: E, nestingEdge: true }), e.setEdge(b, l, { weight: m, minlen: E, nestingEdge: true });
  }), e.parent(s) || e.setEdge(n, d, { weight: 0, minlen: o + ((c = i[s]) != null ? c : 0) });
}
function ut(e) {
  let n = {};
  function t(r, o) {
    let i = e.children(r);
    i && i.length && i.forEach((s) => t(s, o + 1)), n[r] = o;
  }
  return e.children(_).forEach((r) => t(r, 1)), n;
}
function ct(e) {
  return e.edges().reduce((n, t) => n + e.edge(t).weight, 0);
}
function Je(e) {
  let n = e.graph();
  e.removeNode(n.nestingRoot), delete n.nestingRoot, e.edges().forEach((t) => {
    e.edge(t).nestingEdge && e.removeEdge(t);
  });
}
var Ze = ft;
function ft(e) {
  function n(t) {
    let r = e.children(t), o = e.node(t);
    if (r.length && r.forEach(n), Object.hasOwn(o, "minRank")) {
      o.borderLeft = [], o.borderRight = [];
      for (let i = o.minRank, s = o.maxRank + 1;i < s; ++i)
        Qe(e, "borderLeft", "_bl", t, o, i), Qe(e, "borderRight", "_br", t, o, i);
    }
  }
  e.children(_).forEach(n);
}
function Qe(e, n, t, r, o, i) {
  let s = { width: 0, height: 0, rank: i, borderType: n }, a = o[n][i - 1], d = w(e, "border", s, t);
  o[n][i] = d, e.setParent(d, r), a && e.setEdge(a, d, { weight: 1 });
}
function nn(e) {
  var t;
  let n = (t = e.graph().rankdir) == null ? undefined : t.toLowerCase();
  (n === "lr" || n === "rl") && rn(e);
}
function tn(e) {
  var t;
  let n = (t = e.graph().rankdir) == null ? undefined : t.toLowerCase();
  (n === "bt" || n === "rl") && bt(e), (n === "lr" || n === "rl") && (gt(e), rn(e));
}
function rn(e) {
  e.nodes().forEach((n) => en(e.node(n))), e.edges().forEach((n) => en(e.edge(n)));
}
function en(e) {
  let n = e.width;
  e.width = e.height, e.height = n;
}
function bt(e) {
  e.nodes().forEach((n) => ne(e.node(n))), e.edges().forEach((n) => {
    var r;
    let t = e.edge(n);
    (r = t.points) == null || r.forEach(ne), Object.hasOwn(t, "y") && ne(t);
  });
}
function ne(e) {
  e.y = -e.y;
}
function gt(e) {
  e.nodes().forEach((n) => te(e.node(n))), e.edges().forEach((n) => {
    var r;
    let t = e.edge(n);
    (r = t.points) == null || r.forEach(te), Object.hasOwn(t, "x") && te(t);
  });
}
function te(e) {
  let n = e.x;
  e.x = e.y, e.y = n;
}
function re(e) {
  let n = {}, t = e.nodes().filter((d) => !e.children(d).length), r = t.map((d) => e.node(d).rank), o = L(Math.max, r), i = k(o + 1).map(() => []);
  function s(d) {
    if (n[d])
      return;
    n[d] = true;
    let l = e.node(d);
    i[l.rank].push(d);
    let u = e.successors(d);
    u && u.forEach(s);
  }
  return t.sort((d, l) => e.node(d).rank - e.node(l).rank).forEach(s), i;
}
function oe(e, n) {
  let t = 0;
  for (let r = 1;r < n.length; ++r)
    t += mt(e, n[r - 1], n[r]);
  return t;
}
function mt(e, n, t) {
  let r = Re(t, t.map((l, u) => u)), o = n.flatMap((l) => {
    let u = e.outEdges(l);
    return u ? u.map((c) => ({ pos: r[c.w], weight: e.edge(c).weight })).sort((c, h) => c.pos - h.pos) : [];
  }), i = 1;
  for (;i < t.length; )
    i <<= 1;
  let s = 2 * i - 1;
  i -= 1;
  let a = new Array(s).fill(0), d = 0;
  return o.forEach((l) => {
    let u = l.pos + i;
    a[u] += l.weight;
    let c = 0;
    for (;u > 0; )
      u % 2 && (c += a[u + 1]), u = u - 1 >> 1, a[u] += l.weight;
    d += l.weight * c;
  }), d;
}
function ie(e, n = []) {
  return n.map((t) => {
    let r = e.inEdges(t);
    if (!r || !r.length)
      return { v: t };
    {
      let o = r.reduce((i, s) => {
        let a = e.edge(s), d = e.node(s.v);
        return { sum: i.sum + a.weight * d.order, weight: i.weight + a.weight };
      }, { sum: 0, weight: 0 });
      return { v: t, barycenter: o.sum / o.weight, weight: o.weight };
    }
  });
}
function se(e, n) {
  let t = {};
  e.forEach((o, i) => {
    let s = { indegree: 0, in: [], out: [], vs: [o.v], i };
    o.barycenter !== undefined && (s.barycenter = o.barycenter, s.weight = o.weight), t[o.v] = s;
  }), n.edges().forEach((o) => {
    let i = t[o.v], s = t[o.w];
    i !== undefined && s !== undefined && (s.indegree++, i.out.push(s));
  });
  let r = Object.values(t).filter((o) => !o.indegree);
  return Et(r);
}
function Et(e) {
  let n = [];
  function t(o) {
    return (i) => {
      i.merged || (i.barycenter === undefined || o.barycenter === undefined || i.barycenter >= o.barycenter) && Lt(o, i);
    };
  }
  function r(o) {
    return (i) => {
      i.in.push(o), --i.indegree === 0 && e.push(i);
    };
  }
  for (;e.length; ) {
    let o = e.pop();
    n.push(o), o.in.reverse().forEach(t(o)), o.out.forEach(r(o));
  }
  return n.filter((o) => !o.merged).map((o) => T(o, ["vs", "i", "barycenter", "weight"]));
}
function Lt(e, n) {
  let t = 0, r = 0;
  e.weight && (t += e.barycenter * e.weight, r += e.weight), n.weight && (t += n.barycenter * n.weight, r += n.weight), e.vs = n.vs.concat(e.vs), e.barycenter = t / r, e.weight = r, e.i = Math.min(n.i, e.i), n.merged = true;
}
function ae(e, n) {
  let t = Ce(e, (u) => Object.hasOwn(u, "barycenter")), r = t.lhs, o = t.rhs.sort((u, c) => c.i - u.i), i = [], s = 0, a = 0, d = 0;
  r.sort(yt(!!n)), d = on(i, o, d), r.forEach((u) => {
    d += u.vs.length, i.push(u.vs), s += u.barycenter * u.weight, a += u.weight, d = on(i, o, d);
  });
  let l = { vs: i.flat(1) };
  return a && (l.barycenter = s / a, l.weight = a), l;
}
function on(e, n, t) {
  let r;
  for (;n.length && (r = n[n.length - 1]).i <= t; )
    n.pop(), e.push(r.vs), t++;
  return t;
}
function yt(e) {
  return (n, t) => n.barycenter < t.barycenter ? -1 : n.barycenter > t.barycenter ? 1 : e ? t.i - n.i : n.i - t.i;
}
function W(e, n, t, r) {
  let o = e.children(n), i = e.node(n), s = i ? i.borderLeft : undefined, a = i ? i.borderRight : undefined, d = {};
  s && (o = o.filter((h) => h !== s && h !== a));
  let l = ie(e, o);
  l.forEach((h) => {
    if (e.children(h.v).length) {
      let f = W(e, h.v, t, r);
      d[h.v] = f, Object.hasOwn(f, "barycenter") && Nt(h, f);
    }
  });
  let u = se(l, t);
  wt(u, d);
  let c = ae(u, r);
  if (s && a) {
    c.vs = [s, c.vs, a].flat(1);
    let h = e.predecessors(s);
    if (h && h.length) {
      let f = e.node(h[0]), g = e.predecessors(a), b = e.node(g[0]);
      Object.hasOwn(c, "barycenter") || (c.barycenter = 0, c.weight = 0), c.barycenter = (c.barycenter * c.weight + f.order + b.order) / (c.weight + 2), c.weight += 2;
    }
  }
  return c;
}
function wt(e, n) {
  e.forEach((t) => {
    t.vs = t.vs.flatMap((r) => n[r] ? n[r].vs : r);
  });
}
function Nt(e, n) {
  e.barycenter !== undefined ? (e.barycenter = (e.barycenter * e.weight + n.barycenter * n.weight) / (e.weight + n.weight), e.weight += n.weight) : (e.barycenter = n.barycenter, e.weight = n.weight);
}
function de(e, n, t, r) {
  r || (r = e.nodes());
  let o = Gt(e), i = new p({ compound: true }).setGraph({ root: o }).setDefaultNodeLabel((s) => e.node(s));
  return r.forEach((s) => {
    let a = e.node(s), d = e.parent(s);
    if (a.rank === n || a.minRank <= n && n <= a.maxRank) {
      i.setNode(s), i.setParent(s, d || o);
      let l = e[t](s);
      l && l.forEach((u) => {
        let c = u.v === s ? u.w : u.v, h = i.edge(c, s), f = h !== undefined ? h.weight : 0;
        i.setEdge(c, s, { weight: e.edge(u).weight + f });
      }), Object.hasOwn(a, "minRank") && i.setNode(s, { borderLeft: a.borderLeft[n], borderRight: a.borderRight[n] });
    }
  }), i;
}
function Gt(e) {
  let n;
  for (;e.hasNode(n = j("_root")); )
    ;
  return n;
}
function le(e, n, t) {
  let r = {}, o;
  t.forEach((i) => {
    let s = e.parent(i), a, d;
    for (;s; ) {
      if (a = e.parent(s), a ? (d = r[a], r[a] = s) : (d = o, o = s), d && d !== s) {
        n.setEdge(d, s);
        return;
      }
      s = a;
    }
  });
}
function B(e, n = {}) {
  if (typeof n.customOrder == "function") {
    n.customOrder(e, B);
    return;
  }
  let t = X(e), r = sn(e, k(1, t + 1), "inEdges"), o = sn(e, k(t - 1, -1, -1), "outEdges"), i = re(e);
  if (an(e, i), n.disableOptimalOrderHeuristic)
    return;
  let s = Number.POSITIVE_INFINITY, a, d = n.constraints || [];
  for (let l = 0, u = 0;u < 4; ++l, ++u) {
    kt(l % 2 ? r : o, l % 4 >= 2, d), i = N(e);
    let c = oe(e, i);
    c < s ? (u = 0, a = Object.assign({}, i), s = c) : c === s && (a = structuredClone(i));
  }
  an(e, a);
}
function sn(e, n, t) {
  let r = new Map, o = (i, s) => {
    r.has(i) || r.set(i, []), r.get(i).push(s);
  };
  for (let i of e.nodes()) {
    let s = e.node(i);
    if (typeof s.rank == "number" && o(s.rank, i), typeof s.minRank == "number" && typeof s.maxRank == "number")
      for (let a = s.minRank;a <= s.maxRank; a++)
        a !== s.rank && o(a, i);
  }
  return n.map(function(i) {
    return de(e, i, t, r.get(i) || []);
  });
}
function kt(e, n, t) {
  let r = new p;
  e.forEach(function(o) {
    t.forEach((a) => r.setEdge(a.left, a.right));
    let i = o.graph().root, s = W(o, i, r, n);
    s.vs.forEach((a, d) => o.node(a).order = d), le(o, r, s.vs);
  });
}
function an(e, n) {
  Object.values(n).forEach((t) => t.forEach((r, o) => e.node(r).order = o));
}
function vt(e, n) {
  let t = {};
  function r(o, i) {
    let s = 0, a = 0, d = o.length, l = i[i.length - 1];
    return i.forEach((u, c) => {
      let h = xt(e, u), f = h ? e.node(h).order : d;
      (h || u === l) && (i.slice(a, c + 1).forEach((g) => {
        let b = e.predecessors(g);
        b && b.forEach((m) => {
          let E = e.node(m), y = E.order;
          (y < s || f < y) && !(E.dummy && e.node(g).dummy) && dn(t, m, g);
        });
      }), a = c + 1, s = f);
    }), i;
  }
  return n.length && n.reduce(r), t;
}
function _t(e, n) {
  let t = {};
  function r(i, s, a, d, l) {
    k(s, a).forEach((u) => {
      let c = i[u];
      if (c !== undefined && e.node(c).dummy) {
        let h = e.predecessors(c);
        h && h.forEach((f) => {
          if (f === undefined)
            return;
          let g = e.node(f);
          g.dummy && (g.order < d || g.order > l) && dn(t, f, c);
        });
      }
    });
  }
  function o(i, s) {
    let a = -1, d = -1, l = 0;
    return s.forEach((u, c) => {
      if (e.node(u).dummy === "border") {
        let h = e.predecessors(u);
        if (h && h.length) {
          let f = h[0];
          if (f === undefined)
            return;
          d = e.node(f).order, r(s, l, c, a, d), l = c, a = d;
        }
      }
      r(s, l, s.length, d, i.length);
    }), s;
  }
  return n.length && n.reduce(o), t;
}
function xt(e, n) {
  if (e.node(n).dummy) {
    let t = e.predecessors(n);
    if (t)
      return t.find((r) => e.node(r).dummy);
  }
}
function dn(e, n, t) {
  if (n > t) {
    let o = n;
    n = t, t = o;
  }
  let r = e[n];
  r || (e[n] = r = {}), r[t] = true;
}
function Tt(e, n, t) {
  if (n > t) {
    let o = n;
    n = t, t = o;
  }
  let r = e[n];
  return r !== undefined && Object.hasOwn(r, t);
}
function Ot(e, n, t, r) {
  let o = {}, i = {}, s = {};
  return n.forEach((a) => {
    a.forEach((d, l) => {
      o[d] = d, i[d] = d, s[d] = l;
    });
  }), n.forEach((a) => {
    let d = -1;
    a.forEach((l) => {
      let u = r(l);
      if (u && u.length) {
        let c = u.sort((f, g) => {
          let b = s[f], m = s[g];
          return (b !== undefined ? b : 0) - (m !== undefined ? m : 0);
        }), h = (c.length - 1) / 2;
        for (let f = Math.floor(h), g = Math.ceil(h);f <= g; ++f) {
          let b = c[f];
          if (b === undefined)
            continue;
          let m = s[b];
          if (m !== undefined && i[l] === l && d < m && !Tt(t, l, b)) {
            let E = o[b];
            E !== undefined && (i[b] = l, i[l] = o[l] = E, d = m);
          }
        }
      }
    });
  }), { root: o, align: i };
}
function It(e, n, t, r, o = false) {
  let i = {}, s = Ct(e, n, t, o), a = o ? "borderLeft" : "borderRight";
  function d(f, g) {
    let b = s.nodes().slice(), m = {}, E = b.pop();
    for (;E; ) {
      if (m[E])
        f(E);
      else {
        m[E] = true, b.push(E);
        for (let y of g(E))
          b.push(y);
      }
      E = b.pop();
    }
  }
  function l(f) {
    let g = s.inEdges(f);
    g ? i[f] = g.reduce((b, m) => {
      var I;
      let E = (I = i[m.v]) != null ? I : 0, y = s.edge(m);
      return Math.max(b, E + (y !== undefined ? y : 0));
    }, 0) : i[f] = 0;
  }
  function u(f) {
    let g = s.outEdges(f), b = Number.POSITIVE_INFINITY;
    g && (b = g.reduce((E, y) => {
      let I = i[y.w], be = s.edge(y);
      return Math.min(E, (I !== undefined ? I : 0) - (be !== undefined ? be : 0));
    }, Number.POSITIVE_INFINITY));
    let m = e.node(f);
    b !== Number.POSITIVE_INFINITY && m.borderType !== a && (i[f] = Math.max(i[f] !== undefined ? i[f] : 0, b));
  }
  function c(f) {
    return s.predecessors(f) || [];
  }
  function h(f) {
    return s.successors(f) || [];
  }
  return d(l, c), d(u, h), Object.keys(r).forEach((f) => {
    var b;
    let g = t[f];
    g !== undefined && (i[f] = (b = i[g]) != null ? b : 0);
  }), i;
}
function Ct(e, n, t, r) {
  let o = new p, i = e.graph(), s = jt(i.nodesep, i.edgesep, r);
  return n.forEach((a) => {
    let d;
    a.forEach((l) => {
      let u = t[l];
      if (u !== undefined) {
        if (o.setNode(u), d !== undefined) {
          let c = t[d];
          if (c !== undefined) {
            let h = o.edge(c, u);
            o.setEdge(c, u, Math.max(s(e, l, d), h || 0));
          }
        }
        d = l;
      }
    });
  }), o;
}
function Rt(e, n) {
  return Object.values(n).reduce((t, r) => {
    let { NEGATIVE_INFINITY: o, POSITIVE_INFINITY: i } = Number;
    Object.entries(r).forEach(([a, d]) => {
      let l = St(e, a) / 2;
      o = Math.max(d + l, o), i = Math.min(d - l, i);
    });
    let s = o - i;
    return s < t[0] && (t = [s, r]), t;
  }, [Number.POSITIVE_INFINITY, null])[1];
}
function Pt(e, n) {
  let t = Object.values(n), r = L(Math.min, t), o = L(Math.max, t);
  ["u", "d"].forEach((i) => {
    ["l", "r"].forEach((s) => {
      let a = i + s, d = e[a];
      if (!d || d === n)
        return;
      let l = Object.values(d), u = r - L(Math.min, l);
      s !== "l" && (u = o - L(Math.max, l)), u && (e[a] = O(d, (c) => c + u));
    });
  });
}
function Mt(e, n = undefined) {
  let t = e.ul;
  return t ? O(t, (r, o) => {
    var s, a;
    if (n) {
      let d = n.toLowerCase(), l = e[d];
      if (l && l[o] !== undefined)
        return l[o];
    }
    let i = Object.values(e).map((d) => {
      let l = d[o];
      return l !== undefined ? l : 0;
    }).sort((d, l) => d - l);
    return (((s = i[1]) != null ? s : 0) + ((a = i[2]) != null ? a : 0)) / 2;
  }) : {};
}
function ln(e) {
  let n = N(e), t = Object.assign(vt(e, n), _t(e, n)), r = {}, o;
  ["u", "d"].forEach((s) => {
    o = s === "u" ? n : Object.values(n).reverse(), ["l", "r"].forEach((a) => {
      a === "r" && (o = o.map((c) => Object.values(c).reverse()));
      let l = Ot(e, o, t, (c) => (s === "u" ? e.predecessors(c) : e.successors(c)) || []), u = It(e, o, l.root, l.align, a === "r");
      a === "r" && (u = O(u, (c) => -c)), r[s + a] = u;
    });
  });
  let i = Rt(e, r);
  return Pt(r, i), Mt(r, e.graph().align);
}
function jt(e, n, t) {
  return (r, o, i) => {
    let s = r.node(o), a = r.node(i), d = 0, l;
    if (d += s.width / 2, Object.hasOwn(s, "labelpos"))
      switch (s.labelpos.toLowerCase()) {
        case "l":
          l = -s.width / 2;
          break;
        case "r":
          l = s.width / 2;
          break;
      }
    if (l && (d += t ? l : -l), l = undefined, d += (s.dummy ? n : e) / 2, d += (a.dummy ? n : e) / 2, d += a.width / 2, Object.hasOwn(a, "labelpos"))
      switch (a.labelpos.toLowerCase()) {
        case "l":
          l = a.width / 2;
          break;
        case "r":
          l = -a.width / 2;
          break;
      }
    return l && (d += t ? l : -l), d;
  };
}
function St(e, n) {
  return e.node(n).width;
}
function un(e) {
  e = A(e), Ft(e), Object.entries(ln(e)).forEach(([n, t]) => e.node(n).x = t);
}
function Ft(e) {
  let n = N(e), t = e.graph(), { ranksep: r, rankalign: o } = t, i = 0;
  n.forEach((s) => {
    let a = s.reduce((d, l) => {
      var c;
      let u = (c = e.node(l).height) != null ? c : 0;
      return d > u ? d : u;
    }, 0);
    s.forEach((d) => {
      let l = e.node(d);
      o === "top" ? l.y = i + l.height / 2 : o === "bottom" ? l.y = i + a - l.height / 2 : l.y = i + a / 2;
    }), i += a + r;
  });
}
function he(e, n = {}) {
  let t = n.debugTiming ? P : M;
  return t("layout", () => {
    let r = t("  buildLayoutGraph", () => Xt(e));
    return t("  runLayout", () => Dt(r, t, n)), t("  updateInputGraph", () => At(e, r)), r;
  });
}
function Dt(e, n, t) {
  n("    makeSpaceForEdgeLabels", () => Ut(e)), n("    removeSelfEdges", () => rr(e)), n("    acyclic", () => je(e)), n("    nestingGraph.run", () => Ke(e)), n("    rank", () => Xe(A(e))), n("    injectEdgeLabelProxies", () => Kt(e)), n("    removeEmptyRanks", () => Oe(e)), n("    nestingGraph.cleanup", () => Je(e)), n("    normalizeRanks", () => Te(e)), n("    assignRankMinMax", () => $t(e)), n("    removeEdgeLabelProxies", () => Jt(e)), n("    normalize.run", () => Fe(e)), n("    parentDummyChains", () => Ue(e)), n("    addBorderSegments", () => Ze(e)), n("    order", () => B(e, t)), n("    insertSelfEdges", () => or(e)), n("    adjustCoordinateSystem", () => nn(e)), n("    position", () => un(e)), n("    positionSelfEdges", () => ir(e)), n("    removeBorderNodes", () => tr(e)), n("    normalize.undo", () => De(e)), n("    fixupEdgeLabelCoords", () => er(e)), n("    undoCoordinateSystem", () => tn(e)), n("    translateGraph", () => Qt(e)), n("    assignNodeIntersects", () => Zt(e)), n("    reversePoints", () => nr(e)), n("    acyclic.undo", () => Se(e));
}
function At(e, n) {
  e.nodes().forEach((t) => {
    let r = e.node(t), o = n.node(t);
    r && (r.x = o.x, r.y = o.y, r.order = o.order, r.rank = o.rank, n.children(t).length && (r.width = o.width, r.height = o.height));
  }), e.edges().forEach((t) => {
    let r = e.edge(t), o = n.edge(t);
    r.points = o.points, Object.hasOwn(o, "x") && (r.x = o.x, r.y = o.y);
  }), e.graph().width = n.graph().width, e.graph().height = n.graph().height;
}
var Vt = ["nodesep", "edgesep", "ranksep", "marginx", "marginy"];
var Wt = { ranksep: 50, edgesep: 20, nodesep: 50, rankdir: "TB", rankalign: "center" };
var Bt = ["acyclicer", "ranker", "rankdir", "align", "rankalign"];
var Yt = ["width", "height", "rank"];
var cn = { width: 0, height: 0 };
var zt = ["minlen", "weight", "width", "height", "labeloffset"];
var Ht = { minlen: 1, weight: 1, width: 0, height: 0, labeloffset: 10, labelpos: "r" };
var qt = ["labelpos"];
function Xt(e) {
  let n = new p({ multigraph: true, compound: true }), t = ce(e.graph());
  return n.setGraph(Object.assign({}, Wt, ue(t, Vt), T(t, Bt))), e.nodes().forEach((r) => {
    let o = ce(e.node(r)), i = ue(o, Yt);
    Object.keys(cn).forEach((a) => {
      i[a] === undefined && (i[a] = cn[a]);
    }), n.setNode(r, i);
    let s = e.parent(r);
    s !== undefined && n.setParent(r, s);
  }), e.edges().forEach((r) => {
    let o = ce(e.edge(r));
    n.setEdge(r, Object.assign({}, Ht, ue(o, zt), T(o, qt)));
  }), n;
}
function Ut(e) {
  let n = e.graph();
  n.ranksep /= 2, e.edges().forEach((t) => {
    let r = e.edge(t);
    r.minlen *= 2, r.labelpos.toLowerCase() !== "c" && (n.rankdir === "TB" || n.rankdir === "BT" ? r.width += r.labeloffset : r.height += r.labeloffset);
  });
}
function Kt(e) {
  e.edges().forEach((n) => {
    let t = e.edge(n);
    if (t.width && t.height) {
      let r = e.node(n.v), i = { rank: (e.node(n.w).rank - r.rank) / 2 + r.rank, e: n };
      w(e, "edge-proxy", i, "_ep");
    }
  });
}
function $t(e) {
  let n = 0;
  e.nodes().forEach((t) => {
    let r = e.node(t);
    r.borderTop && (r.minRank = e.node(r.borderTop).rank, r.maxRank = e.node(r.borderBottom).rank, n = Math.max(n, r.maxRank));
  }), e.graph().maxRank = n;
}
function Jt(e) {
  e.nodes().forEach((n) => {
    let t = e.node(n);
    if (t.dummy === "edge-proxy") {
      let r = t;
      e.edge(r.e).labelRank = t.rank, e.removeNode(n);
    }
  });
}
function Qt(e) {
  let n = Number.POSITIVE_INFINITY, t = 0, r = Number.POSITIVE_INFINITY, o = 0, i = e.graph(), s = i.marginx || 0, a = i.marginy || 0;
  function d(l) {
    let { x: u, y: c, width: h, height: f } = l;
    n = Math.min(n, u - h / 2), t = Math.max(t, u + h / 2), r = Math.min(r, c - f / 2), o = Math.max(o, c + f / 2);
  }
  e.nodes().forEach((l) => d(e.node(l))), e.edges().forEach((l) => {
    let u = e.edge(l);
    Object.hasOwn(u, "x") && d(u);
  }), n -= s, r -= a, e.nodes().forEach((l) => {
    let u = e.node(l);
    u.x -= n, u.y -= r;
  }), e.edges().forEach((l) => {
    let u = e.edge(l);
    u.points.forEach((c) => {
      c.x -= n, c.y -= r;
    }), Object.hasOwn(u, "x") && (u.x -= n), Object.hasOwn(u, "y") && (u.y -= r);
  }), i.width = t - n + s, i.height = o - r + a;
}
function Zt(e) {
  e.edges().forEach((n) => {
    let t = e.edge(n), r = e.node(n.v), o = e.node(n.w), i, s;
    t.points ? (i = t.points[0], s = t.points[t.points.length - 1]) : (t.points = [], i = o, s = r), t.points.unshift(H(r, i)), t.points.push(H(o, s));
  });
}
function er(e) {
  e.edges().forEach((n) => {
    let t = e.edge(n);
    if (Object.hasOwn(t, "x"))
      switch ((t.labelpos === "l" || t.labelpos === "r") && (t.width -= t.labeloffset), t.labelpos) {
        case "l":
          t.x -= t.width / 2 + t.labeloffset;
          break;
        case "r":
          t.x += t.width / 2 + t.labeloffset;
          break;
      }
  });
}
function nr(e) {
  e.edges().forEach((n) => {
    let t = e.edge(n);
    t.reversed && t.points.reverse();
  });
}
function tr(e) {
  e.nodes().forEach((n) => {
    if (e.children(n).length) {
      let t = e.node(n), r = e.node(t.borderTop), o = e.node(t.borderBottom), i = e.node(t.borderLeft[t.borderLeft.length - 1]), s = e.node(t.borderRight[t.borderRight.length - 1]);
      t.width = Math.abs(s.x - i.x), t.height = Math.abs(o.y - r.y), t.x = i.x + t.width / 2, t.y = r.y + t.height / 2;
    }
  }), e.nodes().forEach((n) => {
    e.node(n).dummy === "border" && e.removeNode(n);
  });
}
function rr(e) {
  e.edges().forEach((n) => {
    if (n.v === n.w) {
      let t = e.node(n.v);
      t.selfEdges || (t.selfEdges = []), t.selfEdges.push({ e: n, label: e.edge(n) }), e.removeEdge(n);
    }
  });
}
function or(e) {
  N(e).forEach((t) => {
    let r = 0;
    t.forEach((o, i) => {
      let s = e.node(o);
      s.order = i + r, (s.selfEdges || []).forEach((a) => {
        w(e, "selfedge", { width: a.label.width, height: a.label.height, rank: s.rank, order: i + ++r, e: a.e, label: a.label }, "_se");
      }), delete s.selfEdges;
    });
  });
}
function ir(e) {
  e.nodes().forEach((n) => {
    let t = e.node(n);
    if (t.dummy === "selfedge") {
      let r = t, o = e.node(r.e.v), i = o.x + o.width / 2, s = o.y, a = t.x - i, d = o.height / 2;
      e.setEdge(r.e, r.label), e.removeNode(n), r.label.points = [{ x: i + 2 * a / 3, y: s - d }, { x: i + 5 * a / 6, y: s - d }, { x: i + a, y: s }, { x: i + 5 * a / 6, y: s + d }, { x: i + 2 * a / 3, y: s + d }], r.label.x = t.x, r.label.y = t.y;
    }
  });
}
function ue(e, n) {
  return O(T(e, n), Number);
}
function ce(e) {
  let n = {};
  return e && Object.entries(e).forEach(([t, r]) => {
    typeof t == "string" && (t = t.toLowerCase()), n[t] = r;
  }), n;
}
function fe(e) {
  let n = N(e), t = new p({ compound: true, multigraph: true }).setGraph({});
  return e.nodes().forEach((r) => {
    t.setNode(r, { label: r }), t.setParent(r, "layer" + e.node(r).rank);
  }), e.edges().forEach((r) => t.setEdge(r.v, r.w, {}, r.name)), n.forEach((r, o) => {
    let i = "layer" + o;
    t.setNode(i, { rank: "same" }), r.reduce((s, a) => (t.setEdge(s, a, { style: "invis" }), a));
  }), t;
}
var xo = { time: P, notime: M };
var sr = { graphlib: z, version: U, layout: he, debug: fe, util: { time: P, notime: M } };
var To = sr;
/*! For license information please see dagre.esm.js.LEGAL.txt */

// src/layout/text-wrap.ts
var CONNECTORS = new Set([
  "a",
  "an",
  "the",
  "to",
  "of",
  "or",
  "and",
  "for",
  "in",
  "on",
  "at",
  "by",
  "with",
  "if"
]);
var GLUE_LEFT = new Set(["&", "/", "-", "–", "—"]);
var DANGLE_PENALTY = 3;
function tokenize2(label) {
  const words = label.split(/\s+/).filter(Boolean);
  const tokens = [];
  for (const w of words) {
    if (GLUE_LEFT.has(w) && tokens.length > 0) {
      tokens[tokens.length - 1].text += " " + w;
      continue;
    }
    const parts = w.split(/(?<=\/)(?=[^/])/);
    parts.forEach((p, i) => tokens.push({ text: p, joinBefore: i === 0 ? " " : "" }));
  }
  return tokens;
}
function lineText(tokens, from, to) {
  let s = "";
  for (let i = from;i < to; i++)
    s += (i === from ? "" : tokens[i].joinBefore) + tokens[i].text;
  return s;
}
function endsOnConnector(line) {
  const last = line.split(" ").pop().toLowerCase();
  return CONNECTORS.has(last);
}
function wrapLabelBalanced(label, maxChars) {
  const text = label.trim();
  if (text.length <= maxChars)
    return [text];
  const tokens = tokenize2(text);
  const n = tokens.length;
  if (n <= 1)
    return [text];
  const limit = Math.max(maxChars, ...tokens.map((t) => t.text.length));
  const INF = Number.POSITIVE_INFINITY;
  for (let lines = 2;lines <= n; lines++) {
    const cost = Array.from({ length: lines + 1 }, () => new Array(n + 1).fill(INF));
    const prev = Array.from({ length: lines + 1 }, () => new Array(n + 1).fill(-1));
    cost[0][0] = 0;
    for (let k = 1;k <= lines; k++) {
      for (let i = k;i <= n; i++) {
        for (let j = k - 1;j < i; j++) {
          if (cost[k - 1][j] === INF)
            continue;
          const line = lineText(tokens, j, i);
          if (line.length > limit)
            continue;
          const pen = i < n && endsOnConnector(line) ? DANGLE_PENALTY : 0;
          const c = Math.max(cost[k - 1][j], line.length + pen);
          if (c < cost[k][i]) {
            cost[k][i] = c;
            prev[k][i] = j;
          }
        }
      }
    }
    if (cost[lines][n] === INF)
      continue;
    const out = [];
    let i = n;
    for (let k = lines;k > 0; k--) {
      const j = prev[k][i];
      out.unshift(lineText(tokens, j, i));
      i = j;
    }
    return out;
  }
  return [text];
}

// src/parser/ast.ts
function getDirective(doc, key, fallback) {
  const d = doc.directives.find((d) => d.key === key);
  return d ? d.value : fallback;
}
function getDirection(doc) {
  const val = getDirective(doc, "direction", "TB").toUpperCase();
  if (val === "TB" || val === "BT" || val === "LR" || val === "RL")
    return val;
  return "TB";
}
function getRouting(doc) {
  const val = getDirective(doc, "routing", "orthogonal").toLowerCase();
  if (val === "orthogonal" || val === "bezier" || val === "polyline")
    return val;
  return "orthogonal";
}

// src/layout/grid-layout.ts
var DEFAULT_NODE_WIDTH = 200;
var DEFAULT_NODE_HEIGHT = 56;
var DECISION_WIDTH = 200;
var DECISION_HEIGHT = 110;
var CIRCLE_DIAM = 64;
var ROW_GAP = 60;
var COLUMN_GAP = 80;
var SIDE_CHANNEL = 40;
var TEXT_PAD_X = 24;
var FONT_SIZE = 13;
var CHAR_WIDTH = FONT_SIZE * 0.58;
var LINE_HEIGHT = FONT_SIZE * 1.3;
function shouldUseGridLayout(doc) {
  const directive = getDirective(doc, "layout", "").toLowerCase();
  if (directive === "grid")
    return true;
  if (directive === "dagre")
    return false;
  if (getDirection(doc) !== "TB")
    return false;
  if (doc.lanes.length > 0)
    return false;
  if (doc.groups.length > 0)
    return false;
  return true;
}
function gridLayout(doc) {
  for (const [, node] of doc.nodes) {
    sizeNodeFootprint(node);
  }
  const out = new Map;
  for (const edge of doc.edges) {
    const arr = out.get(edge.from) ?? [];
    arr.push(edge);
    out.set(edge.from, arr);
  }
  const placed = new Map;
  const rows = [];
  const columns = new Map;
  columns.set("main", { id: "main", x: 0, width: 0, side: 0, level: 0 });
  const incoming = new Map;
  for (const e of doc.edges) {
    incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
  }
  const orderedIds = [...doc.nodes.keys()];
  const startId = orderedIds.find((id) => doc.nodes.get(id).shape === "start") ?? orderedIds.find((id) => (incoming.get(id) ?? 0) === 0) ?? orderedIds[0];
  const queue = [
    { id: startId, column: "main", rowHint: 0 }
  ];
  const visiting = new Set([startId]);
  while (queue.length > 0) {
    const { id, column, rowHint } = queue.shift();
    const node = doc.nodes.get(id);
    if (!node)
      continue;
    if (placed.has(id))
      continue;
    const row = nextFreeRow(rows, column, rowHint);
    placeNode(rows, columns, node, row, column);
    placed.set(id, { row, column });
    const outs = out.get(id) ?? [];
    if (node.shape === "decision" && outs.length >= 2) {
      enqueueDecisionBranches(outs, id, row, column, queue, visiting, doc, columns, rows);
    } else {
      for (const e of outs) {
        if (visiting.has(e.to))
          continue;
        visiting.add(e.to);
        queue.push({ id: e.to, column, rowHint: row + 1 });
      }
    }
  }
  for (const id of orderedIds) {
    if (placed.has(id))
      continue;
    const node = doc.nodes.get(id);
    const row = nextFreeRow(rows, "main");
    placeNode(rows, columns, node, row, "main");
    placed.set(id, { row, column: "main" });
  }
  finalizeColumns(columns, rows);
  finalizeRowYs(rows);
  for (const [id, where] of placed) {
    const node = doc.nodes.get(id);
    if (!node)
      continue;
    const col = columns.get(where.column);
    const r = rows[where.row];
    node.x = col.x;
    node.y = r.y;
  }
  const skip = classifySkipEdges(doc, placed, rows);
  const nodeColumn = new Map;
  const nodeRow = new Map;
  for (const [id, where] of placed) {
    nodeColumn.set(id, where.column);
    nodeRow.set(id, where.row);
  }
  return {
    rows,
    columns,
    nodeColumn,
    nodeRow,
    skipEdges: skip,
    bounds: computeBounds(doc)
  };
}
function sizeNodeFootprint(node) {
  const baseDim = baseDimsFor(node.shape);
  const lines = wrapLabel(node.label, baseDim.width);
  const height = Math.max(baseDim.height, Math.round(lines.length * LINE_HEIGHT + 24));
  node.width = baseDim.width;
  node.height = height;
}
function baseDimsFor(shape) {
  switch (shape) {
    case "decision":
      return { width: DECISION_WIDTH, height: DECISION_HEIGHT };
    case "circle":
      return { width: CIRCLE_DIAM, height: CIRCLE_DIAM };
    case "data":
      return { width: DEFAULT_NODE_WIDTH, height: 60 };
    case "note":
      return { width: DEFAULT_NODE_WIDTH, height: 60 };
    default:
      return { width: DEFAULT_NODE_WIDTH, height: DEFAULT_NODE_HEIGHT };
  }
}
function wrapLabel(label, nodeWidth) {
  const inner = nodeWidth - TEXT_PAD_X * 2;
  const maxChars = Math.max(8, Math.floor(inner / CHAR_WIDTH));
  const words = label.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w;
      continue;
    }
    if ((cur + " " + w).length > maxChars) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur + " " + w;
    }
  }
  if (cur)
    lines.push(cur);
  if (lines.length === 0)
    lines.push("");
  return lines;
}
function placeNode(rows, columns, node, row, columnId) {
  while (rows.length <= row) {
    rows.push({ y: 0, height: 0, nodes: new Map });
  }
  rows[row].nodes.set(columnId, node);
  rows[row].height = Math.max(rows[row].height, node.height ?? DEFAULT_NODE_HEIGHT);
  const col = columns.get(columnId);
  if (col) {
    col.width = Math.max(col.width, node.width ?? DEFAULT_NODE_WIDTH);
  }
}
function nextFreeRow(rows, column, rowHint = 0) {
  let candidate = rowHint;
  while (candidate < rows.length && rows[candidate]?.nodes.has(column)) {
    candidate++;
  }
  return candidate;
}
function sideLoad(rows, side) {
  let n = 0;
  for (const row of rows) {
    for (const colId of row.nodes.keys()) {
      if (side === "E" ? colId.startsWith("E") : colId.startsWith("W"))
        n++;
    }
  }
  return n;
}
function adaptiveSide(preferred, rows) {
  const alt = preferred === "W" ? "E" : "W";
  const prefLoad = sideLoad(rows, preferred);
  const altLoad = sideLoad(rows, alt);
  return prefLoad > altLoad * 2 + 2 ? alt : preferred;
}
function enqueueDecisionBranches(outs, sourceId, sourceRow, sourceColumn, queue, visiting, doc, columns, rows) {
  const buckets = [];
  let mainAssigned = false;
  for (const e of outs) {
    const cond = (e.condition ?? "").toLowerCase();
    if (!mainAssigned && (cond === "yes" || cond === "true" || cond === "")) {
      buckets.push({ edge: e, main: true, side: null });
      mainAssigned = true;
    } else {
      buckets.push({ edge: e, main: false, side: null });
    }
  }
  if (!mainAssigned && buckets.length > 0) {
    buckets[0].main = true;
  }
  let nextSideIdx = 0;
  for (const b of buckets) {
    if (b.main)
      continue;
    const cond = (b.edge.condition ?? "").toLowerCase();
    if (cond === "no" || cond === "false") {
      b.side = adaptiveSide("W", rows);
    } else {
      const preferred = nextSideIdx % 2 === 0 ? "W" : "E";
      b.side = adaptiveSide(preferred, rows);
      nextSideIdx++;
    }
  }
  const eUsed = buckets.filter((b) => b.side === "E").length;
  const wUsed = buckets.filter((b) => b.side === "W").length;
  if (wUsed > 1 && eUsed === 0) {
    let flipped = false;
    for (const b of buckets) {
      const c = (b.edge.condition ?? "").toLowerCase();
      if (b.side === "W" && !flipped && c !== "no" && c !== "false") {
        b.side = "E";
        flipped = true;
      }
    }
  }
  if (eUsed > 1 && wUsed === 0) {
    let flipped = false;
    for (const b of buckets) {
      if (b.side === "E" && !flipped && (b.edge.condition ?? "").toLowerCase() !== "no") {
        b.side = "W";
        flipped = true;
      }
    }
  }
  const mainBucket = buckets.find((b) => b.main);
  const mainIsBackEdge = !!mainBucket && visiting.has(mainBucket.edge.to);
  const newSideBranches = buckets.filter((b) => !b.main && !visiting.has(b.edge.to));
  const continueInSameCol = mainIsBackEdge && newSideBranches.length === 1;
  for (const b of buckets) {
    if (visiting.has(b.edge.to)) {
      continue;
    }
    visiting.add(b.edge.to);
    if (b.main || continueInSameCol) {
      queue.push({ id: b.edge.to, column: sourceColumn, rowHint: sourceRow + 1 });
    } else {
      const sideCol = ensureSideColumn(columns, sourceColumn, b.side ?? "W");
      queue.push({ id: b.edge.to, column: sideCol, rowHint: sourceRow + 1 });
    }
  }
}
function ensureSideColumn(columns, baseColumn, side) {
  const base = columns.get(baseColumn);
  const baseLevel = base?.level ?? 0;
  const baseSide = base?.side ?? 0;
  const newSide = side === "E" ? 1 : -1;
  const newLevel = baseSide === newSide ? baseLevel + 1 : Math.max(1, baseLevel + 1);
  const id = (newSide === 1 ? "E" : "W") + newLevel;
  if (!columns.has(id)) {
    columns.set(id, { id, x: 0, width: 0, side: newSide, level: newLevel });
  }
  return id;
}
function finalizeColumns(columns, _rows) {
  const sorted = [...columns.values()].sort((a, b) => {
    if (a.side !== b.side)
      return a.side - b.side;
    return a.level - b.level;
  });
  const main = sorted.find((c) => c.id === "main");
  if (!main)
    return;
  for (const c of sorted) {
    if (c.width === 0)
      c.width = DEFAULT_NODE_WIDTH;
  }
  main.x = 0;
  let cursorE = main.width / 2;
  let cursorW = -main.width / 2;
  for (const c of sorted) {
    if (c.id === "main")
      continue;
    if (c.side === 1) {
      cursorE += SIDE_CHANNEL + COLUMN_GAP;
      c.x = cursorE + c.width / 2;
      cursorE = c.x + c.width / 2;
    } else if (c.side === -1) {
      cursorW -= SIDE_CHANNEL + COLUMN_GAP;
      c.x = cursorW - c.width / 2;
      cursorW = c.x - c.width / 2;
    }
  }
}
function finalizeRowYs(rows) {
  let y = 0;
  for (const r of rows) {
    y += r.height / 2;
    r.y = y;
    y += r.height / 2 + ROW_GAP;
  }
}
function classifySkipEdges(doc, placed, rows) {
  const skip = new Set;
  for (let i = 0;i < doc.edges.length; i++) {
    const e = doc.edges[i];
    const a = placed.get(e.from);
    const b = placed.get(e.to);
    if (!a || !b)
      continue;
    if (e.from === e.to)
      continue;
    if (b.row < a.row) {
      skip.add(`${i}:${e.from}->${e.to}`);
      continue;
    }
    const sameColumn = a.column === b.column;
    const rowGap = Math.abs(a.row - b.row);
    if (sameColumn && rowGap >= 2) {
      const lo = Math.min(a.row, b.row);
      const hi = Math.max(a.row, b.row);
      for (let r = lo + 1;r < hi; r++) {
        if (rows[r]?.nodes.has(a.column)) {
          skip.add(`${i}:${e.from}->${e.to}`);
          break;
        }
      }
    }
    if (!sameColumn) {
      const fromIsSide = a.column !== "main";
      const toIsMain = b.column === "main";
      if (fromIsSide && toIsMain) {
        const lo = a.row;
        const hi = b.row;
        if (Math.abs(hi - lo) >= 2) {
          skip.add(`${i}:${e.from}->${e.to}`);
        }
      }
      if (b.row > a.row && rows[a.row]?.nodes.has(b.column)) {
        skip.add(`${i}:${e.from}->${e.to}`);
      }
    }
  }
  return skip;
}
function computeBounds(doc) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [, node] of doc.nodes) {
    if (node.x === undefined || node.y === undefined)
      continue;
    const hw = (node.width ?? DEFAULT_NODE_WIDTH) / 2;
    const hh = (node.height ?? DEFAULT_NODE_HEIGHT) / 2;
    minX = Math.min(minX, node.x - hw);
    minY = Math.min(minY, node.y - hh);
    maxX = Math.max(maxX, node.x + hw);
    maxY = Math.max(maxY, node.y + hh);
  }
  if (minX === Infinity) {
    minX = 0;
    minY = 0;
    maxX = 400;
    maxY = 300;
  }
  return { minX, minY, maxX, maxY };
}

// src/render/shapes/geometry.ts
var IO_SKEW = 15;
var MANUAL_INSET = 12;
function ioVertices(cx, cy, w, h) {
  const hw = w / 2;
  const hh = h / 2;
  const skew = IO_SKEW;
  return [
    { x: cx - hw + skew, y: cy - hh },
    { x: cx + hw + skew, y: cy - hh },
    { x: cx + hw - skew, y: cy + hh },
    { x: cx - hw - skew, y: cy + hh }
  ];
}
function manualVertices(cx, cy, w, h) {
  const hw = w / 2;
  const hh = h / 2;
  const inset = MANUAL_INSET;
  return [
    { x: cx - hw, y: cy - hh },
    { x: cx + hw, y: cy - hh },
    { x: cx + hw - inset, y: cy + hh },
    { x: cx - hw + inset, y: cy + hh }
  ];
}
function polygonPointsAttr(vertices) {
  return vertices.map((p) => `${p.x},${p.y}`).join(" ");
}
function cardinalPortOnPolygon(vertices, dir, axisValue) {
  const hits = [];
  for (let i = 0;i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const hit = dir === "N" || dir === "S" ? intersectVertical(axisValue, a, b) : intersectHorizontal(axisValue, a, b);
    if (hit)
      hits.push(hit);
  }
  if (hits.length > 0) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const v of vertices) {
      if (v.x < minX)
        minX = v.x;
      if (v.x > maxX)
        maxX = v.x;
      if (v.y < minY)
        minY = v.y;
      if (v.y > maxY)
        maxY = v.y;
    }
    const eps = 0.000001;
    switch (dir) {
      case "N": {
        const best = hits.reduce((b, p) => p.y < b.y ? p : b);
        if (Math.abs(best.y - minY) <= eps)
          return best;
        break;
      }
      case "S": {
        const best = hits.reduce((b, p) => p.y > b.y ? p : b);
        if (Math.abs(best.y - maxY) <= eps)
          return best;
        break;
      }
      case "E":
        return hits.reduce((best, p) => p.x > best.x ? p : best);
      case "W":
        return hits.reduce((best, p) => p.x < best.x ? p : best);
    }
  }
  return clampToSide(vertices, dir, axisValue);
}
function almostEqual(a, b) {
  return Math.abs(a - b) < 0.000000001;
}
function intersectVertical(x, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (almostEqual(dx, 0)) {
    if (!almostEqual(a.x, x))
      return null;
    return { x, y: (a.y + b.y) / 2 };
  }
  const t = (x - a.x) / dx;
  if (t < -0.000000001 || t > 1 + 0.000000001)
    return null;
  const tt = Math.max(0, Math.min(1, t));
  return { x, y: a.y + tt * dy };
}
function intersectHorizontal(y, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (almostEqual(dy, 0)) {
    if (!almostEqual(a.y, y))
      return null;
    return { x: (a.x + b.x) / 2, y };
  }
  const t = (y - a.y) / dy;
  if (t < -0.000000001 || t > 1 + 0.000000001)
    return null;
  const tt = Math.max(0, Math.min(1, t));
  return { x: a.x + tt * dx, y };
}
function clampToSide(vertices, dir, axisValue) {
  let bestA = null;
  let bestB = null;
  let bestScore = -Infinity;
  for (let i = 0;i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const score = dir === "N" ? -my : dir === "S" ? my : dir === "E" ? mx : -mx;
    if (score > bestScore) {
      bestScore = score;
      bestA = a;
      bestB = b;
    }
  }
  if (!bestA || !bestB)
    return { x: axisValue, y: axisValue };
  const q = queryPoint(vertices, dir, axisValue);
  return closestPointOnSegment(q, bestA, bestB);
}
function queryPoint(vertices, dir, axisValue) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const v of vertices) {
    if (v.x < minX)
      minX = v.x;
    if (v.x > maxX)
      maxX = v.x;
    if (v.y < minY)
      minY = v.y;
    if (v.y > maxY)
      maxY = v.y;
  }
  switch (dir) {
    case "N":
      return { x: axisValue, y: minY };
    case "S":
      return { x: axisValue, y: maxY };
    case "E":
      return { x: maxX, y: axisValue };
    case "W":
      return { x: minX, y: axisValue };
  }
}
function closestPointOnSegment(point, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * abx + (point.y - a.y) * aby) / len2));
  return { x: a.x + t * abx, y: a.y + t * aby };
}

// src/layout/shape-ports.ts
function getPortForNodeShape(node, dir, offset = 0) {
  const cx = node.x ?? 0;
  const cy = node.y ?? 0;
  const w = node.width ?? 180;
  const h = node.height ?? 44;
  const hw = w / 2;
  const hh = h / 2;
  switch (node.shape) {
    case "circle":
      return circlePort(cx, cy, w, h, dir, offset);
    case "decision":
      return decisionPort(cx, cy, hw, hh, dir);
    case "io":
      return ioPort(cx, cy, w, h, dir, offset);
    case "manual":
      return manualPort(cx, cy, w, h, dir, offset);
    default:
      return rectPort(cx, cy, hw, hh, dir, offset);
  }
}
function rectPort(cx, cy, hw, hh, dir, offset) {
  switch (dir) {
    case "N":
      return { x: cx + offset, y: cy - hh };
    case "S":
      return { x: cx + offset, y: cy + hh };
    case "E":
      return { x: cx + hw, y: cy + offset };
    case "W":
      return { x: cx - hw, y: cy + offset };
  }
}
function decisionPort(cx, cy, hw, hh, dir) {
  switch (dir) {
    case "N":
      return { x: cx, y: cy - hh };
    case "S":
      return { x: cx, y: cy + hh };
    case "E":
      return { x: cx + hw * 0.9, y: cy };
    case "W":
      return { x: cx - hw * 0.9, y: cy };
  }
}
function circlePort(cx, cy, w, h, dir, offset) {
  const r = Math.min(w, h) / 2;
  if (r <= 0) {
    return { x: cx, y: cy };
  }
  const sweep = Math.max(-1, Math.min(1, offset / r));
  const a = Math.asin(sweep);
  switch (dir) {
    case "N":
      return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
    case "S":
      return { x: cx + r * Math.sin(a), y: cy + r * Math.cos(a) };
    case "E":
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    case "W":
      return { x: cx - r * Math.cos(a), y: cy + r * Math.sin(a) };
  }
}
function ioPort(cx, cy, w, h, dir, offset) {
  const axis = dir === "N" || dir === "S" ? cx + offset : cy + offset;
  return cardinalPortOnPolygon(ioVertices(cx, cy, w, h), dir, axis);
}
function manualPort(cx, cy, w, h, dir, offset) {
  const axis = dir === "N" || dir === "S" ? cx + offset : cy + offset;
  return cardinalPortOnPolygon(manualVertices(cx, cy, w, h), dir, axis);
}
var NON_RECT_SHAPES = new Set([
  "circle",
  "decision",
  "io",
  "manual"
]);

// src/layout/port-reservation.ts
function reservePorts(_doc, prefs) {
  const used = new Map;
  const result = new Map;
  const partial = new Map;
  const predictedEntry = new Map;
  for (const p of prefs) {
    const dir = p.entryPin ? p.entryPin : p.entryPrefs[0] ?? "N";
    predictedEntry.set(p.edgeKey, dir);
    bumpUsed(used, p.toNode.id, dir, "entry");
  }
  const exitChoice = new Map;
  for (const p of prefs) {
    const exit = p.exitPin ? { dir: p.exitPin, semi: false } : pickCardinal(used, p.fromNode.id, p.exitPrefs, "exit");
    exitChoice.set(p.edgeKey, exit);
    bumpUsed(used, p.fromNode.id, exit.dir, "exit");
  }
  for (const p of prefs) {
    const dir = predictedEntry.get(p.edgeKey);
    decUsed(used, p.toNode.id, dir, "entry");
  }
  for (const p of prefs) {
    const exit = exitChoice.get(p.edgeKey);
    const entry = p.entryPin ? { dir: p.entryPin, semi: false } : pickCardinal(used, p.toNode.id, p.entryPrefs, "entry");
    partial.set(p.edgeKey, {
      exitDir: exit.dir,
      entryDir: entry.dir,
      exitIsSemi: exit.semi,
      entryIsSemi: entry.semi
    });
    bumpUsed(used, p.toNode.id, entry.dir, "entry");
  }
  const cursor = new Map;
  for (const p of prefs) {
    const part = partial.get(p.edgeKey);
    if (!part)
      continue;
    const { fromNode, toNode } = p;
    const exitKey = bucketKey(fromNode.id, part.exitDir, "exit");
    const entryKey = bucketKey(toNode.id, part.entryDir, "entry");
    const ei = cursor.get(exitKey) ?? 0;
    const ni = cursor.get(entryKey) ?? 0;
    cursor.set(exitKey, ei + 1);
    cursor.set(entryKey, ni + 1);
    result.set(p.edgeKey, {
      exitDir: part.exitDir,
      entryDir: part.entryDir,
      exitIsSemi: part.exitIsSemi,
      entryIsSemi: part.entryIsSemi,
      exitIndex: ei,
      entryIndex: ni,
      exitTotal: used.get(exitKey) ?? 1,
      entryTotal: used.get(entryKey) ?? 1
    });
  }
  return { byEdgeKey: result };
}
function pickCardinal(used, nodeId, prefs, role) {
  const allCardinals = ["N", "E", "S", "W"];
  const ordered = orderByPreference(allCardinals, prefs);
  const opposite = role === "exit" ? "entry" : "exit";
  for (const d of ordered) {
    const sameRole = used.get(bucketKey(nodeId, d, role)) ?? 0;
    const oppRole = used.get(bucketKey(nodeId, d, opposite)) ?? 0;
    if (sameRole === 0 && oppRole === 0)
      return { dir: d, semi: false };
  }
  for (const d of ordered) {
    const sameRole = used.get(bucketKey(nodeId, d, role)) ?? 0;
    if (sameRole === 0)
      return { dir: d, semi: false };
  }
  const semi = pickSemiCardinal(ordered);
  return { dir: semi, semi: true };
}
function orderByPreference(all, prefs) {
  const seen = new Set;
  const out = [];
  for (const d of prefs) {
    if (!seen.has(d)) {
      out.push(d);
      seen.add(d);
    }
  }
  for (const d of all) {
    if (!seen.has(d)) {
      out.push(d);
      seen.add(d);
    }
  }
  return out;
}
function pickSemiCardinal(orderedCardinals) {
  const preferred = orderedCardinals[0] ?? "N";
  const second = orderedCardinals.find((d) => isAdjacentCardinal(preferred, d));
  return cornerOf(preferred, second ?? defaultAdjacent(preferred));
}
function isAdjacentCardinal(a, b) {
  if (a === b)
    return false;
  if ((a === "N" || a === "S") && (b === "E" || b === "W"))
    return true;
  if ((a === "E" || a === "W") && (b === "N" || b === "S"))
    return true;
  return false;
}
function defaultAdjacent(d) {
  return d === "N" || d === "S" ? "E" : "N";
}
function cornerOf(a, b) {
  const set = new Set([a, b]);
  if (set.has("N") && set.has("E"))
    return "NE";
  if (set.has("N") && set.has("W"))
    return "NW";
  if (set.has("S") && set.has("E"))
    return "SE";
  if (set.has("S") && set.has("W"))
    return "SW";
  return "NE";
}
function bumpUsed(used, nodeId, dir, role) {
  const key = bucketKey(nodeId, dir, role);
  used.set(key, (used.get(key) ?? 0) + 1);
}
function decUsed(used, nodeId, dir, role) {
  const key = bucketKey(nodeId, dir, role);
  const next = (used.get(key) ?? 0) - 1;
  if (next <= 0)
    used.delete(key);
  else
    used.set(key, next);
}
function bucketKey(nodeId, dir, role) {
  return `${nodeId}:${dir}:${role}`;
}
function semiCardinalToCardinal(dir, preferAxis, width, height) {
  if (dir === "N" || dir === "S" || dir === "E" || dir === "W") {
    return { cardinal: dir, offset: 0 };
  }
  const wOff = width * 0.3;
  const hOff = height * 0.3;
  if (preferAxis === "V") {
    if (dir === "NE")
      return { cardinal: "N", offset: wOff };
    if (dir === "NW")
      return { cardinal: "N", offset: -wOff };
    if (dir === "SE")
      return { cardinal: "S", offset: wOff };
    return { cardinal: "S", offset: -wOff };
  }
  if (dir === "NE")
    return { cardinal: "E", offset: -hOff };
  if (dir === "SE")
    return { cardinal: "E", offset: hOff };
  if (dir === "NW")
    return { cardinal: "W", offset: -hOff };
  return { cardinal: "W", offset: hOff };
}

// src/layout/dagre-router.ts
var MARGIN = 8;
var LANE_GAP = 6;
var STUB = 16;
var PORT_PITCH = 16;
var BEND_COST = 30;
var DETOUR_REACH = 400;
var DETOUR_LANES = 16;
var CROSS_COST = 25;
var DIRS = ["N", "S", "E", "W"];
var VEC = {
  N: { x: 0, y: -1 },
  S: { x: 0, y: 1 },
  E: { x: 1, y: 0 },
  W: { x: -1, y: 0 }
};
function nodeBox(n, grow = 0) {
  const hw = (n.width ?? 180) / 2 + grow;
  const hh = (n.height ?? 44) / 2 + grow;
  return { x0: (n.x ?? 0) - hw, y0: (n.y ?? 0) - hh, x1: (n.x ?? 0) + hw, y1: (n.y ?? 0) + hh };
}
function uniqSorted(vals) {
  const s = [...new Set(vals.map((v) => Math.round(v)))].sort((a, b) => a - b);
  return s;
}
function createDagreRouteContext(doc) {
  const boxes = new Map;
  const xs = [];
  const ys = [];
  for (const [id, n] of doc.nodes) {
    const b = nodeBox(n);
    boxes.set(id, b);
    xs.push(b.x0 - MARGIN - LANE_GAP, b.x1 + MARGIN + LANE_GAP);
    ys.push(b.y0 - MARGIN - LANE_GAP, b.y1 + MARGIN + LANE_GAP);
  }
  const edgesX = uniqSorted([...boxes.values()].flatMap((b) => [b.x0, b.x1]));
  const edgesY = uniqSorted([...boxes.values()].flatMap((b) => [b.y0, b.y1]));
  for (let i = 0;i < edgesX.length - 1; i++)
    xs.push((edgesX[i] + edgesX[i + 1]) / 2);
  for (let i = 0;i < edgesY.length - 1; i++)
    ys.push((edgesY[i] + edgesY[i + 1]) / 2);
  for (const e of doc.edges) {
    const pts = e.points ?? [];
    for (let i = 1;i < pts.length - 1; i++) {
      xs.push(pts[i].x);
      ys.push(pts[i].y);
    }
  }
  return {
    doc,
    boxes,
    lanesX: uniqSorted(xs),
    lanesY: uniqSorted(ys),
    ports: new Map,
    routed: []
  };
}
function adjustDecisionExitsForDagre(doc, exits, keyOf) {
  const out = new Map(exits);
  const byDecision = new Map;
  doc.edges.forEach((edge, i) => {
    const key = keyOf(i, edge);
    if (!out.has(key))
      return;
    const list = byDecision.get(edge.from) ?? [];
    list.push({ key, edge });
    byDecision.set(edge.from, list);
  });
  for (const [decId, branches] of byDecision) {
    const dec = doc.nodes.get(decId);
    if (!dec)
      continue;
    const cx = dec.x ?? 0;
    const below = branches.map((b) => ({ ...b, to: doc.nodes.get(b.edge.to) })).filter((b) => {
      if (!b.to || (b.to.y ?? 0) <= (dec.y ?? 0))
        return false;
      const tb = nodeBox(b.to);
      return cx > tb.x0 && cx < tb.x1;
    }).sort((a, b) => Math.abs((a.to.x ?? 0) - cx) - Math.abs((b.to.x ?? 0) - cx));
    const best = below[0];
    if (!best || out.get(best.key) === "S")
      continue;
    const onS = branches.find((b) => out.get(b.key) === "S");
    if (!onS) {
      out.set(best.key, "S");
      continue;
    }
    const sTarget = doc.nodes.get(onS.edge.to);
    const side = (sTarget?.x ?? 0) - cx >= 0 ? "E" : "W";
    const taken = branches.some((b) => b.key !== best.key && out.get(b.key) === side);
    if (taken)
      continue;
    out.set(best.key, "S");
    out.set(onS.key, side);
  }
  return out;
}
function segHitsBox(a, b, r) {
  const sx0 = Math.min(a.x, b.x), sx1 = Math.max(a.x, b.x);
  const sy0 = Math.min(a.y, b.y), sy1 = Math.max(a.y, b.y);
  return sx1 > r.x0 && sx0 < r.x1 && sy1 > r.y0 && sy0 < r.y1;
}
function simplify(points) {
  const pts = [];
  for (const p of points) {
    const q = pts[pts.length - 1];
    if (q && Math.abs(q.x - p.x) < 0.5 && Math.abs(q.y - p.y) < 0.5)
      continue;
    pts.push({ x: p.x, y: p.y });
  }
  const out = [pts[0]];
  for (let i = 1;i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const d1x = Math.sign(Math.round(b.x - a.x)), d1y = Math.sign(Math.round(b.y - a.y));
    const d2x = Math.sign(Math.round(c.x - b.x)), d2y = Math.sign(Math.round(c.y - b.y));
    if (d1x === d2x && d1y === d2y)
      continue;
    if (d1x === -d2x && d1y === -d2y)
      return null;
    out.push(b);
  }
  out.push(pts[pts.length - 1]);
  for (let i = 0;i < out.length - 1; i++) {
    const a = out[i], b = out[i + 1];
    if (Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5)
      return null;
  }
  return out;
}
function pathLength(wp) {
  let l = 0;
  for (let i = 0;i < wp.length - 1; i++)
    l += Math.abs(wp[i + 1].x - wp[i].x) + Math.abs(wp[i + 1].y - wp[i].y);
  return l;
}
function insetToBox(p, b, dir) {
  switch (dir) {
    case "N":
      return Math.max(0, p.y - b.y0);
    case "S":
      return Math.max(0, b.y1 - p.y);
    case "E":
      return Math.max(0, b.x1 - p.x);
    case "W":
      return Math.max(0, p.x - b.x0);
  }
}
function faceLimit(n, dir, radius) {
  const half = (dir === "N" || dir === "S" ? n.width ?? 180 : n.height ?? 44) / 2;
  return Math.max(0, half - Math.max(radius, 8) - 4);
}
function faceOffsets(n, dir, align, radius, spread) {
  if (n.shape === "decision")
    return [0];
  const limit = faceLimit(n, dir, radius);
  const raw = spread ? [0, PORT_PITCH, -PORT_PITCH, 2 * PORT_PITCH, -2 * PORT_PITCH] : [0];
  if (align !== null) {
    const centre = dir === "N" || dir === "S" ? n.x ?? 0 : n.y ?? 0;
    raw.push(align - centre);
  }
  return [...new Set(raw.filter((o) => Math.abs(o) <= limit))];
}
function portAt(n, dir, offset) {
  return getPortForNodeShape(n, dir, offset);
}
function portFree(ctx, nodeId, p, role) {
  const used = ctx.ports.get(nodeId);
  if (!used)
    return true;
  const isDiamond = ctx.doc.nodes.get(nodeId)?.shape === "decision";
  for (const u of used) {
    if (isDiamond && role === "entry" && u.role === "entry")
      continue;
    if (Math.hypot(u.p.x - p.x, u.p.y - p.y) < PORT_PITCH - 0.5)
      return false;
  }
  return true;
}
function isValid(ctx, edge, wp) {
  const last = wp.length - 2;
  if (last < 0)
    return false;
  for (const [id, b] of ctx.boxes) {
    if (id === edge.from || id === edge.to)
      continue;
    const r = { x0: b.x0 - MARGIN, y0: b.y0 - MARGIN, x1: b.x1 + MARGIN, y1: b.y1 + MARGIN };
    for (let i = 0;i <= last; i++)
      if (segHitsBox(wp[i], wp[i + 1], r))
        return false;
  }
  const sb = ctx.boxes.get(edge.from);
  const tb = ctx.boxes.get(edge.to);
  const shrink = (b) => ({ x0: b.x0 + 1, y0: b.y0 + 1, x1: b.x1 - 1, y1: b.y1 - 1 });
  const s = shrink(sb), t = shrink(tb);
  for (let i = 1;i <= last; i++)
    if (segHitsBox(wp[i], wp[i + 1], s))
      return false;
  for (let i = 0;i < last; i++)
    if (segHitsBox(wp[i], wp[i + 1], t))
      return false;
  const p = wp[wp.length - 2], q = wp[wp.length - 1];
  const finalLen = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
  const lastDir = Math.abs(q.x - p.x) > 0.5 ? q.x < p.x ? "E" : "W" : q.y < p.y ? "S" : "N";
  if (finalLen - insetToBox(q, tb, lastDir) < STUB - 0.5)
    return false;
  if (!portFree(ctx, edge.from, wp[0], "exit"))
    return false;
  if (!portFree(ctx, edge.to, wp[wp.length - 1], "entry"))
    return false;
  if (sharesTrunk(ctx, wp))
    return false;
  return true;
}
function segsOf(wp) {
  const out = [];
  for (let i = 0;i < wp.length - 1; i++) {
    const a = wp[i], b = wp[i + 1];
    if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5)
      continue;
    out.push({ a, b, h: Math.abs(a.y - b.y) < 0.5 });
  }
  return out;
}
function collinearOverlap(s, t) {
  if (s.h !== t.h)
    return 0;
  const c1 = s.h ? s.a.y : s.a.x, c2 = t.h ? t.a.y : t.a.x;
  if (Math.abs(c1 - c2) > 4)
    return 0;
  const r = (g) => g.h ? [Math.min(g.a.x, g.b.x), Math.max(g.a.x, g.b.x)] : [Math.min(g.a.y, g.b.y), Math.max(g.a.y, g.b.y)];
  const [s0, s1] = r(s), [t0, t1] = r(t);
  return Math.min(s1, t1) - Math.max(s0, t0);
}
function sharesTrunk(ctx, wp) {
  const mine = segsOf(wp);
  for (const other of ctx.routed) {
    for (const t of segsOf(other.wp)) {
      for (const s of mine)
        if (collinearOverlap(s, t) > 8)
          return true;
    }
  }
  return false;
}
function crossingCount(ctx, wp) {
  let n = 0;
  const mine = segsOf(wp);
  for (const other of ctx.routed) {
    for (const t of segsOf(other.wp)) {
      for (const s of mine) {
        if (s.h === t.h)
          continue;
        const h = s.h ? s : t, v = s.h ? t : s;
        const x = v.a.x, y = h.a.y;
        if (x > Math.min(h.a.x, h.b.x) + 0.5 && x < Math.max(h.a.x, h.b.x) - 0.5 && y > Math.min(v.a.y, v.b.y) + 0.5 && y < Math.max(v.a.y, v.b.y) - 0.5)
          n++;
      }
    }
  }
  return n;
}
function baseCost(wp, offsetCost) {
  return pathLength(wp) + BEND_COST * (wp.length - 2) + offsetCost;
}
function extraCost(ctx, from, to, wp, exitDir, entryDir) {
  let c = CROSS_COST * crossingCount(ctx, wp);
  const dy = (to.y ?? 0) - (from.y ?? 0);
  if (dy > 20 && entryDir === "S")
    c += 500;
  if (dy < -20 && entryDir === "N")
    c += 300;
  if (from.shape === "decision" && exitDir === "N")
    c += 1000;
  if (from.shape === "io" && (exitDir === "E" || exitDir === "W"))
    c += 60;
  if (to.shape === "io" && (entryDir === "E" || entryDir === "W"))
    c += 60;
  return c;
}
function connectors(p1, q1, ctx, stage) {
  const out = [];
  if (stage === 0) {
    if (Math.abs(p1.x - q1.x) < 0.5 || Math.abs(p1.y - q1.y) < 0.5)
      out.push([]);
    out.push([{ x: q1.x, y: p1.y }], [{ x: p1.x, y: q1.y }]);
    const mx = (p1.x + q1.x) / 2, my = (p1.y + q1.y) / 2;
    out.push([{ x: mx, y: p1.y }, { x: mx, y: q1.y }], [{ x: p1.x, y: my }, { x: q1.x, y: my }]);
    return out;
  }
  const near = (v, a, b) => v >= Math.min(a, b) - DETOUR_REACH && v <= Math.max(a, b) + DETOUR_REACH;
  if (stage === 1) {
    for (const x of ctx.lanesX)
      if (near(x, p1.x, q1.x))
        out.push([{ x, y: p1.y }, { x, y: q1.y }]);
    for (const y of ctx.lanesY)
      if (near(y, p1.y, q1.y))
        out.push([{ x: p1.x, y }, { x: q1.x, y }]);
  } else {
    const closest = (lanes, a, b) => lanes.filter((v) => near(v, a, b)).sort((u, v) => Math.min(Math.abs(u - a), Math.abs(u - b)) - Math.min(Math.abs(v - a), Math.abs(v - b))).slice(0, DETOUR_LANES);
    const lx = closest(ctx.lanesX, p1.x, q1.x);
    const ly = closest(ctx.lanesY, p1.y, q1.y);
    for (const x of lx) {
      for (const y of ly) {
        out.push([{ x, y: p1.y }, { x, y }, { x: q1.x, y }]);
        out.push([{ x: p1.x, y }, { x, y }, { x, y: q1.y }]);
      }
    }
  }
  return out;
}
function candidates(ctx, from, to, exitDirs, radius, stage, alignedOnly = false) {
  const out = [];
  const sb = ctx.boxes.get(from.id);
  const tb = ctx.boxes.get(to.id);
  for (const exitDir of exitDirs) {
    for (const entryDir of DIRS) {
      const ev = VEC[exitDir], nv = VEC[entryDir];
      for (const eo of faceOffsets(from, exitDir, null, radius, ctx.ports.has(from.id))) {
        const P = portAt(from, exitDir, eo);
        const p1 = { x: P.x + ev.x * (insetToBox(P, sb, exitDir) + STUB), y: P.y + ev.y * (insetToBox(P, sb, exitDir) + STUB) };
        const align = entryDir === "N" || entryDir === "S" ? p1.x : p1.y;
        for (const no of faceOffsets(to, entryDir, align, radius, ctx.ports.has(to.id))) {
          const Q = portAt(to, entryDir, no);
          const qIn = insetToBox(Q, tb, entryDir) + STUB;
          const q1 = { x: Q.x + nv.x * qIn, y: Q.y + nv.y * qIn };
          const offCost = Math.abs(eo) * 0.5 + Math.abs(no) * 0.5;
          if (alignedOnly && stage === 1)
            continue;
          for (const mid of connectors(p1, q1, ctx, stage)) {
            const wp = simplify([P, p1, ...mid, q1, Q]);
            if (!wp)
              continue;
            out.push({ wp, base: baseCost(wp, offCost), exitDir, entryDir });
          }
        }
        if (stage === 1 && to.shape !== "decision") {
          const vertical = entryDir === "N" || entryDir === "S";
          const centre = vertical ? to.x ?? 0 : to.y ?? 0;
          const lanes = vertical ? ctx.lanesX : ctx.lanesY;
          const limit = faceLimit(to, entryDir, radius);
          for (const lane of lanes) {
            const no = lane - centre;
            if (Math.abs(no) > limit)
              continue;
            const Q = portAt(to, entryDir, no);
            const turn = vertical ? { x: lane, y: p1.y } : { x: p1.x, y: lane };
            const wp = simplify([P, p1, turn, Q]);
            if (!wp)
              continue;
            out.push({ wp, base: baseCost(wp, Math.abs(eo) * 0.5 + Math.abs(no) * 0.5), exitDir, entryDir });
          }
        }
      }
    }
  }
  return out.sort((a, b) => a.base - b.base);
}
function best(ctx, edge, from, to, list, bound = Infinity) {
  let bestWp = null;
  let bestCost = bound;
  for (const c of list) {
    if (c.base >= bestCost)
      break;
    if (!isValid(ctx, edge, c.wp))
      continue;
    const cost = c.base + extraCost(ctx, from, to, c.wp, c.exitDir, c.entryDir);
    if (cost < bestCost) {
      bestCost = cost;
      bestWp = c.wp;
    }
  }
  return bestWp;
}
function leaveDir(wp) {
  const a = wp[0], b = wp[1];
  if (Math.abs(b.x - a.x) > Math.abs(b.y - a.y))
    return b.x > a.x ? "E" : "W";
  return b.y > a.y ? "S" : "N";
}
function arriveDir(wp) {
  const a = wp[wp.length - 2], b = wp[wp.length - 1];
  if (Math.abs(b.x - a.x) > Math.abs(b.y - a.y))
    return b.x > a.x ? "W" : "E";
  return b.y > a.y ? "N" : "S";
}
function routeDagreEdge(ctx, edge, from, to, plain, radius, decisionExit) {
  const fromN = { ...from, id: edge.from };
  const toN = { ...to, id: edge.to };
  const exitDirs = from.shape === "decision" ? decisionExit ? [decisionExit] : ["S", "E", "W"] : DIRS;
  const simple = (dirs, alignedOnly = false) => [
    ...candidates(ctx, fromN, toN, dirs, radius, 0),
    ...candidates(ctx, fromN, toN, dirs, radius, 1, alignedOnly)
  ].sort((a, b) => a.base - b.base);
  let wp = null;
  if (isValid(ctx, edge, plain)) {
    if (plain.length > 2) {
      const plainCost = baseCost(plain, 0) + extraCost(ctx, fromN, toN, plain, leaveDir(plain), arriveDir(plain));
      wp = best(ctx, edge, fromN, toN, simple(exitDirs, true), plainCost - 1);
    }
    wp = wp ?? plain;
  } else {
    const search = (dirs) => best(ctx, edge, fromN, toN, simple(dirs)) ?? best(ctx, edge, fromN, toN, candidates(ctx, fromN, toN, dirs, radius, 2));
    wp = search(exitDirs);
    if (!wp && exitDirs.length < DIRS.length)
      wp = search(DIRS);
  }
  const chosen = wp ?? plain;
  const list = ctx.ports.get(edge.from) ?? [];
  list.push({ p: chosen[0], role: "exit" });
  ctx.ports.set(edge.from, list);
  const list2 = ctx.ports.get(edge.to) ?? [];
  list2.push({ p: chosen[chosen.length - 1], role: "entry" });
  ctx.ports.set(edge.to, list2);
  ctx.routed.push({ from: edge.from, to: edge.to, wp: chosen });
  return chosen;
}
function pointAt(wp, dist) {
  let d = dist;
  for (let i = 0;i < wp.length - 1; i++) {
    const a = wp[i], b = wp[i + 1];
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (d <= len) {
      const t = len > 0 ? d / len : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    d -= len;
  }
  return wp[wp.length - 1];
}
function placeDagreLabel(ctx, edge, wp, text) {
  const from = ctx.doc.nodes.get(edge.from);
  const sb = ctx.boxes.get(edge.from);
  const total = pathLength(wp);
  let start;
  if (from.shape === "decision") {
    let d = 0;
    for (let s = 0;s <= total; s += 2) {
      const p = pointAt(wp, s);
      if (p.x < sb.x0 || p.x > sb.x1 || p.y < sb.y0 || p.y > sb.y1) {
        d = s;
        break;
      }
    }
    start = Math.min(d + 14, total / 2);
  } else {
    let bestLen = -1, acc = 0;
    start = total / 2;
    for (let i = 0;i < wp.length - 1; i++) {
      const len = Math.abs(wp[i + 1].x - wp[i].x) + Math.abs(wp[i + 1].y - wp[i].y);
      if (len > bestLen) {
        bestLen = len;
        start = acc + len / 2;
      }
      acc += len;
    }
  }
  const halfW = text.length * 3.75 + 6;
  const halfH = 10;
  const xs = crossingPoints(ctx);
  const clear = (p) => {
    for (const c of xs)
      if (Math.abs(c.x - p.x) < halfW + 2 && Math.abs(c.y - p.y) < halfH + 2)
        return false;
    for (const b of ctx.boxes.values()) {
      if (p.x + halfW > b.x0 && p.x - halfW < b.x1 && p.y + halfH > b.y0 && p.y - halfH < b.y1)
        return false;
    }
    return true;
  };
  for (let k = 0;k <= total / 6; k++) {
    for (const s of k === 0 ? [start] : [start + 6 * k, start - 6 * k]) {
      if (s < 0 || s > total)
        continue;
      const p = pointAt(wp, s);
      if (clear(p))
        return { x: Math.round(p.x), y: Math.round(p.y) };
    }
  }
  const p = pointAt(wp, start);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}
var crossingCache = null;
function crossingPoints(ctx) {
  if (crossingCache && crossingCache.ctx === ctx && crossingCache.n === ctx.routed.length)
    return crossingCache.pts;
  const pts = [];
  const all = ctx.routed.map((r) => segsOf(r.wp));
  for (let i = 0;i < all.length; i++) {
    for (let j = i + 1;j < all.length; j++) {
      for (const s of all[i]) {
        for (const t of all[j]) {
          if (s.h === t.h)
            continue;
          const h = s.h ? s : t, v = s.h ? t : s;
          const x = v.a.x, y = h.a.y;
          if (x > Math.min(h.a.x, h.b.x) + 0.5 && x < Math.max(h.a.x, h.b.x) - 0.5 && y > Math.min(v.a.y, v.b.y) + 0.5 && y < Math.max(v.a.y, v.b.y) - 0.5)
            pts.push({ x, y });
        }
      }
    }
  }
  crossingCache = { ctx, n: ctx.routed.length, pts };
  return pts;
}

// src/layout/router.ts
function routeEdges(doc) {
  const v2 = isV2(doc) ? getV2Routes(doc) : undefined;
  if (v2)
    return v2;
  const style = getRouting(doc);
  const cornerRadius = parseInt(getDirective(doc, "corner-radius", "8"), 10);
  const routes = new Map;
  const hasLanes = doc.lanes.length > 0;
  const decisionExitDir = assignDecisionExits(doc);
  const portUsage = new Map;
  const portIndex = new Map;
  if (hasLanes) {
    for (let i = 0;i < doc.edges.length; i++) {
      const edge = doc.edges[i];
      const fromNode = doc.nodes.get(edge.from);
      const toNode = doc.nodes.get(edge.to);
      if (!fromNode || !toNode)
        continue;
      const { exitDir, entryDir } = chooseCardinalDirs(fromNode, toNode, edge, decisionExitDir.get(edgeId(i, edge)));
      const exitKey = `${edge.from}:${exitDir}:exit`;
      const entryKey = `${edge.to}:${entryDir}:entry`;
      portUsage.set(exitKey, (portUsage.get(exitKey) ?? 0) + 1);
      portUsage.set(entryKey, (portUsage.get(entryKey) ?? 0) + 1);
    }
    const portCursor = new Map;
    for (let i = 0;i < doc.edges.length; i++) {
      const edge = doc.edges[i];
      const fromNode = doc.nodes.get(edge.from);
      const toNode = doc.nodes.get(edge.to);
      if (!fromNode || !toNode)
        continue;
      const { exitDir, entryDir } = chooseCardinalDirs(fromNode, toNode, edge, decisionExitDir.get(edgeId(i, edge)));
      const exitKey = `${edge.from}:${exitDir}:exit`;
      const entryKey = `${edge.to}:${entryDir}:entry`;
      const edgeKey = edgeId(i, edge);
      const ei = portCursor.get(exitKey) ?? 0;
      const ni = portCursor.get(entryKey) ?? 0;
      portIndex.set(`exit:${edgeKey}`, ei);
      portIndex.set(`entry:${edgeKey}`, ni);
      portCursor.set(exitKey, ei + 1);
      portCursor.set(entryKey, ni + 1);
    }
  }
  const gridMeta = getGridMeta(doc);
  const gridChannels = gridMeta ? buildGridChannels(doc, gridMeta) : null;
  const gridReservation = gridMeta && gridChannels ? buildGridReservation(doc, gridMeta, gridChannels, decisionExitDir) : null;
  const dagreCtx = !gridMeta && !hasLanes && style === "orthogonal" ? createDagreRouteContext(doc) : null;
  const dagreExits = dagreCtx ? adjustDecisionExitsForDagre(doc, decisionExitDir, edgeId) : decisionExitDir;
  for (let i = 0;i < doc.edges.length; i++) {
    const edge = doc.edges[i];
    const fromNode = doc.nodes.get(edge.from);
    const toNode = doc.nodes.get(edge.to);
    if (!fromNode || !toNode)
      continue;
    const key = edgeId(i, edge);
    const overrideExit = dagreExits.get(key);
    let result;
    const isSkip = gridMeta?.skipEdges.has(edgeId(i, edge));
    if (edge.from === edge.to) {
      result = routeSelfLoop(edge, fromNode, cornerRadius, overrideExit);
    } else if (gridMeta && gridChannels && isSkip) {
      result = routeGridSkip(edge, fromNode, toNode, cornerRadius, gridMeta, gridChannels, doc, i, gridReservation);
    } else if (gridMeta && gridChannels) {
      result = routeGridLocal(edge, fromNode, toNode, cornerRadius, gridMeta, gridChannels, overrideExit, gridReservation, i, edge);
    } else if (hasLanes) {
      result = routeCardinal(edge, fromNode, toNode, cornerRadius, portUsage, portIndex, i, overrideExit);
    } else if (dagreCtx) {
      const plain = routeOrthogonal(edge, fromNode, toNode, cornerRadius, overrideExit);
      const waypoints = routeDagreEdge(dagreCtx, edge, fromNode, toNode, plain.waypoints, cornerRadius, fromNode.shape === "decision" ? overrideExit : undefined);
      result = {
        pathData: waypointsToRoundedPath(waypoints, cornerRadius),
        labelPosition: getPathMidpoint(waypoints),
        waypoints: waypoints.map((p) => ({ x: p.x, y: p.y })),
        yieldOnCross: edge.retry === true
      };
    } else {
      result = routeEdge(edge, fromNode, toNode, style, cornerRadius, overrideExit);
    }
    routes.set(key, result);
  }
  if (dagreCtx) {
    for (let i = 0;i < doc.edges.length; i++) {
      const edge = doc.edges[i];
      const text = edge.label ?? edge.condition;
      const route = routes.get(edgeId(i, edge));
      if (!text || edge.from === edge.to || !route?.waypoints)
        continue;
      route.labelPosition = placeDagreLabel(dagreCtx, edge, route.waypoints, text);
    }
  }
  const enableJumps = getDirective(doc, "line-jumps", "on").toLowerCase() !== "off";
  if (enableJumps) {
    applyLineJumps(doc, routes, cornerRadius);
  }
  return routes;
}
function routeEdge(edge, from, to, style, cornerRadius, overrideExit) {
  if (edge.from === edge.to) {
    return routeSelfLoop(edge, from, cornerRadius, overrideExit);
  }
  switch (style) {
    case "orthogonal":
      return routeOrthogonal(edge, from, to, cornerRadius, overrideExit);
    case "bezier":
      return routeBezier(from, to);
    case "polyline":
      return routePolyline(from, to);
  }
}
function routeSelfLoop(edge, node, cornerRadius, overrideExit) {
  const r = Math.max(cornerRadius, 8);
  const margin = 32 + r;
  const exitDir = overrideExit ?? (node.shape === "decision" ? edge.condition === "no" || edge.condition === "false" ? "E" : "E" : "E");
  const ports = getNodePorts(node);
  const exit = portForDir(ports, exitDir);
  const entry = ports.top;
  let waypoints;
  if (exitDir === "E") {
    const x = exit.x + margin;
    const y = exit.y - margin;
    waypoints = [
      exit,
      { x, y: exit.y },
      { x, y },
      { x: entry.x, y },
      entry
    ];
  } else if (exitDir === "W") {
    const x = exit.x - margin;
    const y = exit.y - margin;
    waypoints = [
      exit,
      { x, y: exit.y },
      { x, y },
      { x: entry.x, y },
      entry
    ];
  } else if (exitDir === "S") {
    const y = exit.y + margin;
    const x = exit.x + margin;
    waypoints = [
      exit,
      { x: exit.x, y },
      { x, y },
      { x, y: entry.y - margin },
      { x: entry.x, y: entry.y - margin },
      entry
    ];
  } else {
    const y = exit.y - margin;
    const x = exit.x + margin;
    waypoints = [
      exit,
      { x: exit.x, y },
      { x, y },
      { x, y: entry.y },
      entry
    ];
  }
  const pathData = waypointsToRoundedPath(waypoints, cornerRadius);
  const labelPosition = getPathMidpoint(waypoints);
  return {
    pathData,
    labelPosition,
    waypoints: waypoints.map((p) => ({ x: p.x, y: p.y })),
    yieldOnCross: edge.retry === true
  };
}
function getNodeCenter(node) {
  return { x: node.x ?? 0, y: node.y ?? 0 };
}
function getNodePorts(node) {
  return {
    top: getPortForNodeShape(node, "N"),
    bottom: getPortForNodeShape(node, "S"),
    left: getPortForNodeShape(node, "W"),
    right: getPortForNodeShape(node, "E")
  };
}
function portForDir(ports, dir) {
  switch (dir) {
    case "N":
      return ports.top;
    case "S":
      return ports.bottom;
    case "E":
      return ports.right;
    case "W":
      return ports.left;
  }
}
function chooseScoredDirs(from, to, edge, overrideExit) {
  const fc = getNodeCenter(from);
  const tc = getNodeCenter(to);
  const dx = tc.x - fc.x;
  const dy = tc.y - fc.y;
  if (overrideExit && from.shape === "decision") {
    return { exitDir: overrideExit, entryDir: pickDecisionEntry(to, dx, dy, overrideExit) };
  }
  if (from.shape === "decision") {
    const isNo = edge.condition === "no" || edge.condition === "false";
    const isYes = edge.condition === "yes" || edge.condition === "true";
    if (dy < -20) {
      const exitDir = dx <= 0 ? "W" : "E";
      return { exitDir, entryDir: exitDir === "W" ? "W" : "E" };
    }
    if (isYes || !edge.condition && Math.abs(dy) > Math.abs(dx)) {
      return { exitDir: "S", entryDir: pickDecisionEntry(to, dx, dy, "S") };
    }
    if (isNo) {
      const exitDir = dx >= 0 ? "E" : "W";
      return { exitDir, entryDir: pickDecisionEntry(to, dx, dy, exitDir) };
    }
  }
  if (dy < -20) {
    const exitDir = dx <= 0 ? "W" : "E";
    return { exitDir, entryDir: exitDir === "W" ? "W" : "E" };
  }
  const candidates = [];
  for (const ex of ["N", "S", "E", "W"]) {
    for (const en of ["N", "S", "E", "W"]) {
      candidates.push({ exit: ex, entry: en });
    }
  }
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    const s = scoreDirPair(from, to, edge, c.exit, c.entry, dx, dy);
    if (s > bestScore) {
      bestScore = s;
      best = c;
    }
  }
  return { exitDir: best.exit, entryDir: best.entry };
}
function scoreDirPair(from, to, edge, exit, entry, dx, dy) {
  let score = 0;
  score += alignmentScore(exit, dx, dy);
  if (from.shape === "decision" && exit === "N") {
    score -= 30;
  }
  score += alignmentScore(entry, -dx, -dy);
  if (to.shape === "decision") {
    if (dy > 20 && entry === "N")
      score += 8;
    if (dy < -20 && entry === "S")
      score += 8;
    const sidePenalty = Math.abs(dy) > Math.abs(dx) * 0.6 ? 4 : 0;
    if ((entry === "E" || entry === "W") && sidePenalty)
      score -= sidePenalty;
  }
  const fromHalfW = (from.width ?? 180) / 2;
  const fromHalfH = (from.height ?? 44) / 2;
  const diagonal = Math.abs(dx) > fromHalfW * 0.6 && Math.abs(dy) > fromHalfH * 1.2;
  if (diagonal) {
    if (dx > 0 && exit === "E" || dx < 0 && exit === "W")
      score += 4;
    if ((exit === "S" || exit === "N") && Math.abs(dx) > fromHalfW * 0.9 && (entry === "N" || entry === "S")) {
      score -= 3;
    }
  }
  if (alignmentScore(exit, dx, dy) < 0)
    score -= 6;
  if (alignmentScore(entry, -dx, -dy) < 0)
    score -= 6;
  const exitAxis = exit === "N" || exit === "S" ? "V" : "H";
  const entryAxis = entry === "N" || entry === "S" ? "V" : "H";
  if (exitAxis === entryAxis) {
    if (exit === "N" && entry === "S" || exit === "S" && entry === "N" || exit === "E" && entry === "W" || exit === "W" && entry === "E") {
      score += 2;
    } else {
      score -= 3;
    }
  }
  return score;
}
function alignmentScore(dir, dx, dy) {
  switch (dir) {
    case "N":
      return dy < 0 ? Math.abs(dy) / 30 + 1 : -Math.abs(dy) / 30;
    case "S":
      return dy > 0 ? Math.abs(dy) / 30 + 1 : -Math.abs(dy) / 30;
    case "E":
      return dx > 0 ? Math.abs(dx) / 30 + 1 : -Math.abs(dx) / 30;
    case "W":
      return dx < 0 ? Math.abs(dx) / 30 + 1 : -Math.abs(dx) / 30;
  }
}
function pickDecisionEntry(to, dx, dy, exitDir) {
  if (to.shape !== "decision") {
    if (Math.abs(dy) > Math.abs(dx))
      return dy > 0 ? "N" : "S";
    return dx > 0 ? "W" : "E";
  }
  if (dy > 20)
    return "N";
  if (dy < -20)
    return "S";
  return dx > 0 ? "W" : "E";
}
function buildGridChannels(_doc, meta) {
  const cols = [...meta.columns.values()];
  const east = new Map;
  const west = new Map;
  const sortedByX = [...cols].sort((a, b) => a.x - b.x);
  for (let i = 0;i < sortedByX.length; i++) {
    const c = sortedByX[i];
    const right = sortedByX[i + 1];
    const left = sortedByX[i - 1];
    if (right) {
      east.set(c.id, (c.x + c.width / 2 + (right.x - right.width / 2)) / 2);
    } else {
      east.set(c.id, c.x + c.width / 2 + 48);
    }
    if (left) {
      west.set(c.id, (c.x - c.width / 2 + (left.x + left.width / 2)) / 2);
    } else {
      west.set(c.id, c.x - c.width / 2 - 48);
    }
  }
  const leftmost = sortedByX[0];
  const rightmost = sortedByX[sortedByX.length - 1];
  const outerWest = leftmost.x - leftmost.width / 2 - 48;
  const outerEast = rightmost.x + rightmost.width / 2 + 48;
  return { east, west, outerEast, outerWest };
}
function routeGridLocal(edge, from, to, cornerRadius, meta, _channels, overrideExit, reservation, edgeIdx, _edgeRef) {
  const dirs = predictLocalDirs(edge, from, to, meta, overrideExit);
  const reservedKey = edgeIdx !== undefined ? edgeId(edgeIdx, edge) : "";
  const reserved = reservation && edgeIdx !== undefined ? reservation.byEdgeKey.get(reservedKey) : undefined;
  const exitDir = reserved?.exitDir && !reserved.exitIsSemi ? reserved.exitDir : dirs.exitDir;
  const entryDir = reserved?.entryDir && !reserved.entryIsSemi ? reserved.entryDir : dirs.entryDir;
  const exit = portForReserved(from, exitDir, reserved, "exit", dirs.exitDir);
  const entry = portForReserved(to, entryDir, reserved, "entry", dirs.entryDir);
  const exitFinal = applyReservationSpread(from, exitDir, reserved, "exit");
  const entryFinal = applyReservationSpread(to, entryDir, reserved, "entry");
  const exitPt = exitFinal ?? exit;
  const entryPt = entryFinal ?? entry;
  const fromRow = meta.nodeRow.get(edge.from) ?? 0;
  const exitVertical = exitDir === "N" || exitDir === "S";
  const entryHorizontal = entryDir === "E" || entryDir === "W";
  const horizontalDir = entryPt.x > exitPt.x ? "E" : "W";
  const wouldCornerPierce = exitVertical && entryHorizontal && cornerWouldPierceRow(meta, edge.from, fromRow, exitPt, entryPt, horizontalDir);
  let waypoints;
  if (wouldCornerPierce) {
    const goingUp = entryPt.y < exitPt.y;
    const gapY = goingUp ? (from.y ?? 0) - (from.height ?? 44) / 2 - 30 : (from.y ?? 0) + (from.height ?? 44) / 2 + 30;
    waypoints = [
      exitPt,
      { x: exitPt.x, y: gapY },
      { x: entryPt.x, y: gapY },
      { x: entryPt.x, y: entryPt.y },
      entryPt
    ];
  } else {
    waypoints = buildOrthogonalWaypoints(exitPt, entryPt, exitDir, entryDir);
  }
  const pathData = waypointsToRoundedPath(waypoints, cornerRadius);
  const labelPos = getPathMidpoint(waypoints);
  return {
    pathData,
    labelPosition: labelPos,
    waypoints: waypoints.map((p) => ({ x: p.x, y: p.y })),
    yieldOnCross: edge.retry === true
  };
}
function portForReserved(node, dir, reserved, role, fallbackDir) {
  if (!reserved)
    return getPortForNodeShape(node, dir);
  const isSemi = role === "exit" ? reserved.exitIsSemi : reserved.entryIsSemi;
  if (!isSemi)
    return getPortForNodeShape(node, dir);
  const axis = fallbackDir === "N" || fallbackDir === "S" ? "V" : "H";
  const r = role === "exit" ? reserved.exitDir : reserved.entryDir;
  const { cardinal, offset } = semiCardinalToCardinal(r, axis, node.width ?? 180, node.height ?? 44);
  return getPortForNodeShape(node, cardinal, offset);
}
function applyReservationSpread(node, dir, reserved, role) {
  if (!reserved)
    return;
  if (node.shape === "decision")
    return;
  const total = role === "exit" ? reserved.exitTotal : reserved.entryTotal;
  const idx = role === "exit" ? reserved.exitIndex : reserved.entryIndex;
  const isSemi = role === "exit" ? reserved.exitIsSemi : reserved.entryIsSemi;
  if (isSemi) {
    const w = node.width ?? 180;
    const h = node.height ?? 44;
    const axis = dir === "N" || dir === "S" ? "V" : "H";
    const semiDir = role === "exit" ? reserved.exitDir : reserved.entryDir;
    const { cardinal, offset } = semiCardinalToCardinal(semiDir, axis, w, h);
    if (total <= 1)
      return getPortForNodeShape(node, cardinal, offset);
    const span = cardinal === "N" || cardinal === "S" ? w * 0.2 : h * 0.2;
    const tweak = (idx / Math.max(1, total - 1) - 0.5) * span;
    return getPortForNodeShape(node, cardinal, offset + tweak);
  }
  if (total <= 1)
    return;
  const spreadH = (node.width ?? 180) * 0.6;
  const spreadV = (node.height ?? 44) * 0.6;
  const offsetH = (idx / (total - 1) - 0.5) * spreadH;
  const offsetV = (idx / (total - 1) - 0.5) * spreadV;
  const offset = dir === "N" || dir === "S" ? offsetH : offsetV;
  return getPortForNodeShape(node, dir, offset);
}
function routeGridSkip(edge, from, to, cornerRadius, meta, channels, _doc, edgeIndex, reservation) {
  const fromCol = meta.nodeColumn.get(edge.from) ?? "main";
  const toCol = meta.nodeColumn.get(edge.to) ?? "main";
  const fromColInfo = meta.columns.get(fromCol);
  const toColInfo = meta.columns.get(toCol);
  const condLc = (edge.condition ?? "").toLowerCase();
  const decisionExit = from.shape === "decision" ? condLc === "no" || condLc === "false" ? "W" : null : null;
  let exitDir;
  let channelX;
  const fromSide = fromColInfo.side;
  const toSide = toColInfo.side;
  if (fromSide !== 0 && toSide === 0) {
    exitDir = fromSide > 0 ? "W" : "E";
    if (fromSide > 0) {
      channelX = channels.east.get("main") ?? channels.outerEast;
    } else {
      channelX = channels.west.get("main") ?? channels.outerWest;
    }
  } else if (fromSide === 0 && toSide !== 0) {
    exitDir = toSide > 0 ? "E" : "W";
    if (toSide > 0) {
      channelX = channels.east.get("main") ?? channels.outerEast;
    } else {
      channelX = channels.west.get("main") ?? channels.outerWest;
    }
  } else if (fromSide === 0 && toSide === 0) {
    if (decisionExit === "W") {
      exitDir = "W";
      channelX = channels.outerWest;
    } else {
      exitDir = "E";
      channelX = channels.outerEast;
    }
  } else {
    exitDir = fromSide > 0 ? "E" : "W";
    channelX = fromSide > 0 ? channels.outerEast : channels.outerWest;
  }
  const SPREAD = 14;
  const spreadIdx = edgeIndex % 4;
  channelX = channelX + (exitDir === "E" ? 1 : -1) * spreadIdx * SPREAD;
  const fromRow = meta.nodeRow.get(edge.from) ?? 0;
  const toRow = meta.nodeRow.get(edge.to) ?? 0;
  let entryDir;
  if (channelX > (to.x ?? 0)) {
    entryDir = "E";
  } else if (channelX < (to.x ?? 0)) {
    entryDir = "W";
  } else {
    entryDir = exitDir === "E" ? "W" : "E";
  }
  const goingDown = (to.y ?? 0) > (from.y ?? 0);
  const usingSouthEntry = !goingDown && to.shape !== "decision" && Math.abs((to.x ?? 0) - channelX) < (to.width ?? 180) * 0.25;
  if (usingSouthEntry)
    entryDir = "S";
  const usingTopEntry = !usingSouthEntry && toRow > fromRow && Math.abs((to.x ?? 0) - channelX) > (to.width ?? 180) / 2 + 24;
  const useVerticalExit = from.shape !== "decision" && anyNodeBetweenSourceAndChannel(meta, edge.from, fromRow, exitDir, channelX);
  let exitFinalDir = exitDir;
  if (useVerticalExit) {
    exitFinalDir = goingDown ? "S" : "N";
  }
  const ek = edgeId(edgeIndex, edge);
  const reserved = reservation?.byEdgeKey.get(ek);
  let resolvedExitDir = exitFinalDir;
  let resolvedEntryDir = usingTopEntry ? "N" : entryDir;
  if (reserved && !reserved.exitIsSemi) {
    resolvedExitDir = reserved.exitDir;
  }
  if (reserved && !reserved.entryIsSemi) {
    resolvedEntryDir = reserved.entryDir;
  }
  let exit = portForReserved(from, resolvedExitDir, reserved, "exit", exitFinalDir);
  let entry = portForReserved(to, resolvedEntryDir, reserved, "entry", usingTopEntry ? "N" : entryDir);
  const exitSpread = applyReservationSpread(from, resolvedExitDir, reserved, "exit");
  const entrySpread = applyReservationSpread(to, resolvedEntryDir, reserved, "entry");
  if (exitSpread)
    exit = exitSpread;
  if (entrySpread)
    entry = entrySpread;
  exitFinalDir = resolvedExitDir;
  let finalEntryDir = resolvedEntryDir;
  if (exitFinalDir !== exitDir) {
    if (fromSide === 0 && toSide === 0) {
      if (exitFinalDir === "E") {
        channelX = channels.outerEast + spreadIdx * SPREAD;
      } else if (exitFinalDir === "W") {
        channelX = channels.outerWest - spreadIdx * SPREAD;
      } else {
        channelX = channels.outerEast + spreadIdx * SPREAD;
      }
    } else if ((exitFinalDir === "S" || exitFinalDir === "N") && fromSide === 0) {
      channelX = toSide < 0 ? channels.outerWest - spreadIdx * SPREAD : channels.outerEast + spreadIdx * SPREAD;
    }
    let newEntryDir;
    if (channelX > (to.x ?? 0))
      newEntryDir = "E";
    else if (channelX < (to.x ?? 0))
      newEntryDir = "W";
    else
      newEntryDir = exitFinalDir === "E" ? "W" : "E";
    if (usingSouthEntry)
      newEntryDir = "S";
    if (usingTopEntry)
      newEntryDir = "N";
    if (newEntryDir !== finalEntryDir) {
      finalEntryDir = newEntryDir;
      entry = portForReserved(to, finalEntryDir, undefined, "entry", finalEntryDir);
    } else {
      finalEntryDir = newEntryDir;
    }
  }
  {
    const nodeLeft = (to.x ?? 0) - (to.width ?? 180) / 2;
    const nodeRight = (to.x ?? 0) + (to.width ?? 180) / 2;
    const channelLeftOfNode = channelX < nodeLeft;
    const channelRightOfNode = channelX > nodeRight;
    if (finalEntryDir === "E" && channelLeftOfNode) {
      finalEntryDir = goingDown ? "N" : "S";
      entry = portForReserved(to, finalEntryDir, undefined, "entry", finalEntryDir);
    } else if (finalEntryDir === "W" && channelRightOfNode) {
      finalEntryDir = goingDown ? "N" : "S";
      entry = portForReserved(to, finalEntryDir, undefined, "entry", finalEntryDir);
    }
  }
  const wouldPierceHorizontal = (exitFinalDir === "E" || exitFinalDir === "W") && anyNodeBetweenSourceAndChannel(meta, edge.from, fromRow, exitFinalDir, channelX);
  const waypoints = [exit];
  if ((exitFinalDir === "E" || exitFinalDir === "W") && !wouldPierceHorizontal) {
    waypoints.push({ x: channelX, y: exit.y });
  } else {
    const exitGoesDown = exitFinalDir === "S";
    const gapY = exitGoesDown ? (from.y ?? 0) + (from.height ?? 44) / 2 + 30 : (from.y ?? 0) - (from.height ?? 44) / 2 - 30;
    waypoints.push({ x: exit.x, y: gapY });
    waypoints.push({ x: channelX, y: gapY });
  }
  const APPROACH = 24;
  if (finalEntryDir === "N") {
    const approachY = entry.y - APPROACH;
    waypoints.push({ x: channelX, y: approachY });
    waypoints.push({ x: entry.x, y: approachY });
    waypoints.push(entry);
  } else if (finalEntryDir === "S") {
    const approachY = entry.y + APPROACH;
    waypoints.push({ x: channelX, y: approachY });
    waypoints.push({ x: entry.x, y: approachY });
    waypoints.push(entry);
  } else {
    waypoints.push({ x: channelX, y: entry.y });
    waypoints.push(entry);
  }
  const pathData = waypointsToRoundedPath(waypoints, cornerRadius);
  const labelPosition = getPathMidpoint(waypoints);
  return {
    pathData,
    labelPosition,
    waypoints: waypoints.map((p) => ({ x: p.x, y: p.y })),
    yieldOnCross: edge.retry === true
  };
}
function buildGridReservation(doc, meta, channels, decisionExitDir) {
  const prefs = [];
  for (let i = 0;i < doc.edges.length; i++) {
    const edge = doc.edges[i];
    if (edge.from === edge.to)
      continue;
    const fromNode = doc.nodes.get(edge.from);
    const toNode = doc.nodes.get(edge.to);
    if (!fromNode || !toNode)
      continue;
    const ek = edgeId(i, edge);
    const overrideExit = decisionExitDir.get(ek);
    const isSkip = meta.skipEdges.has(ek);
    const dirs = isSkip ? predictSkipDirs(edge, fromNode, toNode, meta, channels, overrideExit) : predictLocalDirs(edge, fromNode, toNode, meta, overrideExit);
    const dx = (toNode.x ?? 0) - (fromNode.x ?? 0);
    const dy = (toNode.y ?? 0) - (fromNode.y ?? 0);
    const nearExitH = dx >= 0 ? "E" : "W";
    const nearExitV = dy >= 0 ? "S" : "N";
    const nearEntryH = dx >= 0 ? "W" : "E";
    const nearEntryV = dy >= 0 ? "N" : "S";
    const exitNear = dirs.exitDir === "N" || dirs.exitDir === "S" ? nearExitH : nearExitV;
    const entryNear = dirs.entryDir === "N" || dirs.entryDir === "S" ? nearEntryH : nearEntryV;
    let exitPrefs = rankAround(dirs.exitDir, exitNear);
    const entryPrefs = rankAround(dirs.entryDir, entryNear);
    if (isSkip && dy < 0 && (dirs.exitDir === "E" || dirs.exitDir === "W")) {
      const sIdx = exitPrefs.indexOf("S");
      const eIdx = exitPrefs.indexOf("E");
      if (sIdx !== -1 && eIdx !== -1 && sIdx < eIdx) {
        exitPrefs = [
          ...exitPrefs.slice(0, sIdx),
          exitPrefs[eIdx],
          ...exitPrefs.slice(sIdx + 1, eIdx),
          exitPrefs[sIdx],
          ...exitPrefs.slice(eIdx + 1)
        ];
      }
    }
    const exitPin = overrideExit && fromNode.shape === "decision" ? overrideExit : fromNode.shape === "decision" ? dirs.exitDir : undefined;
    const entryPin = toNode.shape === "decision" ? dirs.entryDir : isSkip ? dirs.entryDir : undefined;
    prefs.push({
      edgeKey: ek,
      edge,
      fromNode,
      toNode,
      exitPrefs,
      entryPrefs,
      exitPin,
      entryPin
    });
  }
  return reservePorts(doc, prefs);
}
function rankAround(preferred, nearPerpendicular) {
  const opposite = oppositeCardinal(preferred);
  const perpendiculars = preferred === "N" || preferred === "S" ? ["E", "W"] : ["N", "S"];
  const near = nearPerpendicular && perpendiculars.includes(nearPerpendicular) ? nearPerpendicular : perpendiculars[0];
  const far = near === perpendiculars[0] ? perpendiculars[1] : perpendiculars[0];
  return [preferred, near, far, opposite];
}
function oppositeCardinal(d) {
  switch (d) {
    case "N":
      return "S";
    case "S":
      return "N";
    case "E":
      return "W";
    case "W":
      return "E";
  }
}
function predictLocalDirs(edge, from, to, meta, overrideExit) {
  const fromCol = meta.nodeColumn.get(edge.from) ?? "main";
  const toCol = meta.nodeColumn.get(edge.to) ?? "main";
  const fromRow = meta.nodeRow.get(edge.from) ?? 0;
  const toRow = meta.nodeRow.get(edge.to) ?? 0;
  let exitDir;
  let entryDir;
  if (overrideExit && from.shape === "decision") {
    exitDir = overrideExit;
    if (overrideExit === "S" || overrideExit === "N") {
      entryDir = toRow > fromRow ? "N" : "S";
    } else {
      entryDir = toRow > fromRow ? "N" : overrideExit === "E" ? "W" : "E";
    }
  } else if (fromCol === toCol) {
    if (toRow < fromRow) {
      exitDir = "W";
      entryDir = "W";
    } else {
      exitDir = "S";
      entryDir = "N";
    }
  } else {
    const fromColInfo = meta.columns.get(fromCol);
    const toColInfo = meta.columns.get(toCol);
    const dx = toColInfo.x - fromColInfo.x;
    if (from.shape === "decision") {
      exitDir = dx > 0 ? "E" : "W";
      entryDir = toRow > fromRow ? "N" : "S";
    } else {
      exitDir = "S";
      entryDir = dx > 0 ? "W" : "E";
    }
  }
  return { exitDir, entryDir };
}
function predictSkipDirs(edge, from, to, meta, channels, overrideExit) {
  const fromCol = meta.nodeColumn.get(edge.from) ?? "main";
  const toCol = meta.nodeColumn.get(edge.to) ?? "main";
  const fromColInfo = meta.columns.get(fromCol);
  const toColInfo = meta.columns.get(toCol);
  const fromSide = fromColInfo.side;
  const toSide = toColInfo.side;
  let exitDir;
  let channelX;
  if (fromSide !== 0 && toSide === 0) {
    exitDir = fromSide > 0 ? "W" : "E";
    channelX = fromSide > 0 ? channels.east.get("main") ?? channels.outerEast : channels.west.get("main") ?? channels.outerWest;
  } else if (fromSide === 0 && toSide !== 0) {
    exitDir = toSide > 0 ? "E" : "W";
    channelX = toSide > 0 ? channels.east.get("main") ?? channels.outerEast : channels.west.get("main") ?? channels.outerWest;
  } else if (fromSide === 0 && toSide === 0) {
    const cond = (edge.condition ?? "").toLowerCase();
    if (cond === "no" || cond === "false") {
      exitDir = "W";
      channelX = channels.outerWest;
    } else {
      exitDir = "E";
      channelX = channels.outerEast;
    }
  } else {
    exitDir = fromSide > 0 ? "E" : "W";
    channelX = fromSide > 0 ? channels.outerEast : channels.outerWest;
  }
  const fromRow = meta.nodeRow.get(edge.from) ?? 0;
  const toRow = meta.nodeRow.get(edge.to) ?? 0;
  const goingDown = toRow > fromRow;
  if (toRow < fromRow && fromSide === toSide) {
    exitDir = fromSide > 0 ? "E" : "W";
  } else if (from.shape !== "decision" && anyNodeBetweenSourceAndChannel(meta, edge.from, fromRow, exitDir, channelX)) {
    exitDir = goingDown ? "S" : "N";
  }
  if (from.shape === "decision" && overrideExit && fromSide === 0) {
    exitDir = overrideExit;
    if (exitDir === "S" || exitDir === "N") {
      if (toSide < 0)
        channelX = channels.outerWest;
      else if (toSide > 0)
        channelX = channels.outerEast;
      else
        channelX = channels.outerEast;
    } else if (exitDir === "W") {
      channelX = fromSide === 0 && toSide === 0 ? channels.outerWest : channels.west.get("main") ?? channels.outerWest;
    } else {
      channelX = fromSide === 0 && toSide === 0 ? channels.outerEast : channels.east.get("main") ?? channels.outerEast;
    }
  }
  let entryDir;
  if (channelX > (to.x ?? 0))
    entryDir = "E";
  else if (channelX < (to.x ?? 0))
    entryDir = "W";
  else
    entryDir = exitDir === "E" ? "W" : "E";
  const usingSouthEntry = !goingDown && to.shape !== "decision" && Math.abs((to.x ?? 0) - channelX) < (to.width ?? 180) * 0.25;
  if (usingSouthEntry)
    entryDir = "S";
  const usingTopEntry = !usingSouthEntry && toRow > fromRow && Math.abs((to.x ?? 0) - channelX) > (to.width ?? 180) / 2 + 24;
  if (usingTopEntry)
    entryDir = "N";
  return { exitDir, entryDir };
}
function cornerWouldPierceRow(meta, sourceId, sourceRow, exit, entry, horizontalDir) {
  const r = meta.rows[sourceRow];
  if (!r)
    return false;
  const corners = meta.rows;
  for (const row of corners) {
    if (!row)
      continue;
    for (const [, n] of row.nodes) {
      if (n.id === sourceId)
        continue;
      const hw = (n.width ?? 180) / 2;
      const hh = (n.height ?? 44) / 2;
      const left = (n.x ?? 0) - hw;
      const right = (n.x ?? 0) + hw;
      const top = (n.y ?? 0) - hh;
      const bot = (n.y ?? 0) + hh;
      const vyMin = Math.min(exit.y, entry.y);
      const vyMax = Math.max(exit.y, entry.y);
      const verticalCrosses = exit.x > left && exit.x < right && vyMax > top && vyMin < bot;
      const hxMin = Math.min(exit.x, entry.x);
      const hxMax = Math.max(exit.x, entry.x);
      const horizontalCrosses = entry.y > top && entry.y < bot && hxMax > left && hxMin < right;
      if ((verticalCrosses || horizontalCrosses) && n.id !== sourceId) {
        if (horizontalDir === "E" && right < exit.x)
          continue;
        if (horizontalDir === "W" && left > exit.x)
          continue;
        return true;
      }
    }
  }
  return false;
}
function anyNodeBetweenSourceAndChannel(meta, sourceId, row, direction, channelX) {
  const r = meta.rows[row];
  if (!r)
    return false;
  const sourceCol = meta.nodeColumn.get(sourceId);
  const sourceColInfo = sourceCol ? meta.columns.get(sourceCol) : null;
  if (!sourceColInfo)
    return false;
  for (const [colId, _node] of r.nodes) {
    if (colId === sourceCol)
      continue;
    const col = meta.columns.get(colId);
    if (!col)
      continue;
    if (direction === "E" && col.x > sourceColInfo.x && col.x < channelX)
      return true;
    if (direction === "W" && col.x < sourceColInfo.x && col.x > channelX)
      return true;
  }
  return false;
}
function edgeId(index, edge) {
  return `${index}:${edge.from}->${edge.to}`;
}
function assignDecisionExits(doc) {
  const out = new Map;
  const byDecision = new Map;
  for (let i = 0;i < doc.edges.length; i++) {
    const edge = doc.edges[i];
    const fromNode = doc.nodes.get(edge.from);
    if (!fromNode || fromNode.shape !== "decision")
      continue;
    const list = byDecision.get(edge.from) ?? [];
    list.push({ idx: i, edge });
    byDecision.set(edge.from, list);
  }
  for (const [decisionId, branches] of byDecision) {
    if (branches.length < 2)
      continue;
    const from = doc.nodes.get(decisionId);
    if (!from)
      continue;
    const used = new Set;
    const preferOrder = ["S", "E", "W", "N"];
    for (const { idx, edge } of branches) {
      const lc = (edge.condition ?? "").toLowerCase();
      if (lc !== "yes" && lc !== "true")
        continue;
      const to = doc.nodes.get(edge.to);
      const dx = (to?.x ?? 0) - (from.x ?? 0);
      const dy = (to?.y ?? 0) - (from.y ?? 0);
      const score = (d) => {
        if (d === "S")
          return dy;
        if (d === "N")
          return -dy;
        if (d === "E")
          return dx;
        return -dx;
      };
      const ranked = ["S", "E", "W"].filter((d) => !used.has(d)).sort((a, b) => score(b) - score(a));
      const pick = ranked[0] ?? preferOrder.find((d) => !used.has(d)) ?? "S";
      out.set(edgeId(idx, edge), pick);
      used.add(pick);
    }
    for (const { idx, edge } of branches) {
      if (out.has(edgeId(idx, edge)))
        continue;
      const lc = (edge.condition ?? "").toLowerCase();
      if (lc === "no" || lc === "false") {
        const to = doc.nodes.get(edge.to);
        const dx = (to?.x ?? 0) - (from.x ?? 0);
        let pick = dx >= 0 ? "E" : "W";
        if (used.has(pick)) {
          pick = pick === "E" ? "W" : "E";
        }
        if (used.has(pick)) {
          pick = preferOrder.find((d) => !used.has(d)) ?? pick;
        }
        out.set(edgeId(idx, edge), pick);
        used.add(pick);
      }
    }
    for (const { idx, edge } of branches) {
      const key = edgeId(idx, edge);
      if (out.has(key))
        continue;
      const to = doc.nodes.get(edge.to);
      const dx = (to?.x ?? 0) - (from.x ?? 0);
      const dy = (to?.y ?? 0) - (from.y ?? 0);
      const candidates = used.size >= 4 ? preferOrder : preferOrder.filter((d) => !used.has(d));
      let bestDir = candidates[0] ?? "S";
      let bestScore = -Infinity;
      for (const d of candidates) {
        let s = 0;
        if (d === "S" && dy > 0)
          s += Math.abs(dy);
        if (d === "N" && dy < 0)
          s += Math.abs(dy);
        if (d === "E" && dx > 0)
          s += Math.abs(dx);
        if (d === "W" && dx < 0)
          s += Math.abs(dx);
        if (s > bestScore) {
          bestScore = s;
          bestDir = d;
        }
      }
      out.set(key, bestDir);
      used.add(bestDir);
    }
  }
  return out;
}
function chooseCardinalDirs(from, to, edge, overrideExit) {
  const dx = (to.x ?? 0) - (from.x ?? 0);
  const dy = (to.y ?? 0) - (from.y ?? 0);
  const sameLane = from.lane && from.lane === to.lane;
  if (overrideExit && from.shape === "decision") {
    const entryDir = overrideExit === "S" || overrideExit === "N" ? dy >= 0 ? "N" : "S" : dy > 30 ? "N" : dy < -30 ? "S" : overrideExit === "E" ? "W" : "E";
    return { exitDir: overrideExit, entryDir };
  }
  if (sameLane || Math.abs(dx) < 10) {
    if (from.shape === "decision") {
      if (edge.condition === "no" || edge.condition === "false") {
        return { exitDir: dx >= 0 ? "E" : "W", entryDir: dy >= 0 ? "N" : "S" };
      }
    }
    return dy >= 0 ? { exitDir: "S", entryDir: "N" } : { exitDir: "N", entryDir: "S" };
  }
  if (from.shape === "decision") {
    if (edge.condition === "yes" || edge.condition === "true") {
      return { exitDir: "S", entryDir: "N" };
    }
  }
  const exitDir = dx > 0 ? "E" : "W";
  if (Math.abs(dy) > 30) {
    return { exitDir, entryDir: dy > 0 ? "N" : "S" };
  }
  return { exitDir, entryDir: dx > 0 ? "W" : "E" };
}
function getSpreadPort(node, dir, index, total) {
  const spreadH = (node.width ?? 180) * 0.6;
  const spreadV = (node.height ?? 44) * 0.6;
  const offsetH = total <= 1 ? 0 : (index / (total - 1) - 0.5) * spreadH;
  const offsetV = total <= 1 ? 0 : (index / (total - 1) - 0.5) * spreadV;
  const offset = dir === "N" || dir === "S" ? offsetH : offsetV;
  return getPortForNodeShape(node, dir, offset);
}
function routeCardinal(edge, from, to, cornerRadius, portUsage, portIndex, edgeIndex, overrideExit) {
  const { exitDir, entryDir } = chooseCardinalDirs(from, to, edge, overrideExit);
  const edgeKey = edgeId(edgeIndex, edge);
  const exitTotal = portUsage.get(`${edge.from}:${exitDir}:exit`) ?? 1;
  const exitIdx = portIndex.get(`exit:${edgeKey}`) ?? 0;
  const entryTotal = portUsage.get(`${edge.to}:${entryDir}:entry`) ?? 1;
  const entryIdx = portIndex.get(`entry:${edgeKey}`) ?? 0;
  const exit = getSpreadPort(from, exitDir, exitIdx, exitTotal);
  const entry = getSpreadPort(to, entryDir, entryIdx, entryTotal);
  const r = cornerRadius;
  const waypoints = [exit];
  const dx = entry.x - exit.x;
  const dy = entry.y - exit.y;
  if (exitDir === "S" && entryDir === "N") {
    if (Math.abs(dx) < 2) {} else {
      const midY = exit.y + dy / 2;
      waypoints.push({ x: exit.x, y: midY });
      waypoints.push({ x: entry.x, y: midY });
    }
  } else if (exitDir === "N" && entryDir === "S") {
    if (Math.abs(dx) < 2) {} else {
      const midY = exit.y + dy / 2;
      waypoints.push({ x: exit.x, y: midY });
      waypoints.push({ x: entry.x, y: midY });
    }
  } else if ((exitDir === "E" || exitDir === "W") && entryDir === "N") {
    waypoints.push({ x: entry.x, y: exit.y });
  } else if ((exitDir === "E" || exitDir === "W") && entryDir === "S") {
    waypoints.push({ x: entry.x, y: exit.y });
  } else if ((exitDir === "E" || exitDir === "W") && (entryDir === "E" || entryDir === "W")) {
    const midX = exit.x + dx / 2;
    waypoints.push({ x: midX, y: exit.y });
    waypoints.push({ x: midX, y: entry.y });
  } else if (exitDir === "S" && (entryDir === "E" || entryDir === "W")) {
    waypoints.push({ x: exit.x, y: entry.y });
  } else if (exitDir === "N" && (entryDir === "E" || entryDir === "W")) {
    waypoints.push({ x: exit.x, y: entry.y });
  } else {
    if (Math.abs(dx) > Math.abs(dy)) {
      const midX = exit.x + dx / 2;
      waypoints.push({ x: midX, y: exit.y });
      waypoints.push({ x: midX, y: entry.y });
    } else {
      const midY = exit.y + dy / 2;
      waypoints.push({ x: exit.x, y: midY });
      waypoints.push({ x: entry.x, y: midY });
    }
  }
  waypoints.push(entry);
  const pathData = waypointsToRoundedPath(waypoints, r);
  const labelPos = getPathMidpoint(waypoints);
  return {
    pathData,
    labelPosition: labelPos,
    waypoints: waypoints.map((p) => ({ x: p.x, y: p.y })),
    yieldOnCross: edge.retry === true
  };
}
function routeOrthogonal(edge, from, to, cornerRadius, overrideExit) {
  const { exitDir, entryDir } = chooseScoredDirs(from, to, edge, overrideExit);
  const fromPorts = getNodePorts(from);
  const toPorts = getNodePorts(to);
  const exit = portForDir(fromPorts, exitDir);
  const entry = portForDir(toPorts, entryDir);
  const waypoints = buildOrthogonalWaypoints(exit, entry, exitDir, entryDir);
  const pathData = waypointsToRoundedPath(waypoints, cornerRadius);
  const labelPos = getPathMidpoint(waypoints);
  return {
    pathData,
    labelPosition: labelPos,
    waypoints: waypoints.map((p) => ({ x: p.x, y: p.y })),
    yieldOnCross: edge.retry === true
  };
}
function buildOrthogonalWaypoints(exit, entry, exitDir, entryDir) {
  const dx = entry.x - exit.x;
  const dy = entry.y - exit.y;
  const exitAxis = exitDir === "N" || exitDir === "S" ? "V" : "H";
  const entryAxis = entryDir === "N" || entryDir === "S" ? "V" : "H";
  const points = [exit];
  if (exitAxis === "V" && entryAxis === "V") {
    if (Math.abs(dx) < 2) {} else if (exitDir === "S" && entryDir === "N" || exitDir === "N" && entryDir === "S") {
      const midY = exit.y + dy / 2;
      points.push({ x: exit.x, y: midY });
      points.push({ x: entry.x, y: midY });
    } else {
      const step = exitDir === "N" ? -30 : 30;
      const midY = exitDir === entryDir ? Math.min(exit.y, entry.y) + step : exit.y + dy / 2;
      points.push({ x: exit.x, y: midY });
      points.push({ x: entry.x, y: midY });
    }
    points.push(entry);
    return points;
  }
  if (exitAxis === "H" && entryAxis === "H") {
    if (Math.abs(dy) < 2) {} else if (exitDir === "E" && entryDir === "W" || exitDir === "W" && entryDir === "E") {
      const midX = exit.x + dx / 2;
      points.push({ x: midX, y: exit.y });
      points.push({ x: midX, y: entry.y });
    } else {
      const step = exitDir === "W" ? -30 : 30;
      const midX = exitDir === entryDir ? Math.min(exit.x, entry.x) + step : exit.x + dx / 2;
      points.push({ x: midX, y: exit.y });
      points.push({ x: midX, y: entry.y });
    }
    points.push(entry);
    return points;
  }
  if (exitAxis === "V" && entryAxis === "H") {
    points.push({ x: exit.x, y: entry.y });
  } else {
    points.push({ x: entry.x, y: exit.y });
  }
  points.push(entry);
  return points;
}
function waypointsToRoundedPath(points, radius) {
  if (points.length < 2)
    return "";
  if (points.length === 2) {
    return `M${points[0].x},${points[0].y} L${points[1].x},${points[1].y}`;
  }
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 1;i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const toPrev = { x: prev.x - curr.x, y: prev.y - curr.y };
    const toNext = { x: next.x - curr.x, y: next.y - curr.y };
    const lenPrev = Math.sqrt(toPrev.x ** 2 + toPrev.y ** 2);
    const lenNext = Math.sqrt(toNext.x ** 2 + toNext.y ** 2);
    const r = Math.min(radius, lenPrev / 2, lenNext / 2);
    if (r < 1) {
      d += ` L${curr.x},${curr.y}`;
      continue;
    }
    const startX = curr.x + toPrev.x / lenPrev * r;
    const startY = curr.y + toPrev.y / lenPrev * r;
    const endX = curr.x + toNext.x / lenNext * r;
    const endY = curr.y + toNext.y / lenNext * r;
    d += ` L${startX},${startY}`;
    d += ` Q${curr.x},${curr.y} ${endX},${endY}`;
  }
  const last = points[points.length - 1];
  d += ` L${last.x},${last.y}`;
  return d;
}
function routeBezier(from, to) {
  const fromPorts = getNodePorts(from);
  const toPorts = getNodePorts(to);
  const fc = getNodeCenter(from);
  const tc = getNodeCenter(to);
  const dy = tc.y - fc.y;
  const exit = dy >= 0 ? fromPorts.bottom : fromPorts.top;
  const entry = dy >= 0 ? toPorts.top : toPorts.bottom;
  const cpDist = Math.abs(dy) * 0.4 + 20;
  const cp1 = { x: exit.x, y: exit.y + (dy >= 0 ? cpDist : -cpDist) };
  const cp2 = { x: entry.x, y: entry.y - (dy >= 0 ? cpDist : -cpDist) };
  const pathData = `M${exit.x},${exit.y} C${cp1.x},${cp1.y} ${cp2.x},${cp2.y} ${entry.x},${entry.y}`;
  const labelPos = {
    x: (exit.x + entry.x) / 2,
    y: (exit.y + entry.y) / 2
  };
  return { pathData, labelPosition: labelPos };
}
function routePolyline(from, to) {
  const fromPorts = getNodePorts(from);
  const toPorts = getNodePorts(to);
  const fc = getNodeCenter(from);
  const tc = getNodeCenter(to);
  const dx = tc.x - fc.x;
  const dy = tc.y - fc.y;
  let exit, entry;
  if (Math.abs(dy) > Math.abs(dx)) {
    exit = dy > 0 ? fromPorts.bottom : fromPorts.top;
    entry = dy > 0 ? toPorts.top : toPorts.bottom;
  } else {
    exit = dx > 0 ? fromPorts.right : fromPorts.left;
    entry = dx > 0 ? toPorts.left : toPorts.right;
  }
  const pathData = `M${exit.x},${exit.y} L${entry.x},${entry.y}`;
  const labelPos = {
    x: (exit.x + entry.x) / 2,
    y: (exit.y + entry.y) / 2
  };
  return { pathData, labelPosition: labelPos };
}
function getPathMidpoint(points) {
  if (points.length === 0)
    return { x: 0, y: 0 };
  if (points.length === 1)
    return points[0];
  let totalLen = 0;
  const segLens = [];
  for (let i = 1;i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    const len = Math.sqrt(dx * dx + dy * dy);
    segLens.push(len);
    totalLen += len;
  }
  let targetLen = totalLen / 2;
  for (let i = 0;i < segLens.length; i++) {
    if (targetLen <= segLens[i]) {
      const t = segLens[i] > 0 ? targetLen / segLens[i] : 0;
      return {
        x: Math.round(points[i].x + (points[i + 1].x - points[i].x) * t),
        y: Math.round(points[i].y + (points[i + 1].y - points[i].y) * t)
      };
    }
    targetLen -= segLens[i];
  }
  const mid = Math.floor(points.length / 2);
  return points[mid];
}
var JUMP_RADIUS = 4;
var ARROW_LENGTH = 15;
function applyLineJumps(doc, routes, cornerRadius) {
  const lines = [];
  for (let i = 0;i < doc.edges.length; i++) {
    const route = routes.get(edgeId(i, doc.edges[i]));
    if (!route?.waypoints || route.waypoints.length < 2)
      continue;
    lines.push({
      route,
      points: route.waypoints,
      segs: waypointsToSegments(route.waypoints),
      jumps: [],
      cornerCaps: new Map
    });
  }
  for (const c of collectCrossings(lines)) {
    const rank = (strands) => Math.min(...strands.map((s) => (lines[s.line].route.yieldOnCross ? lines.length : 0) + s.line));
    const [yielder, other] = rank(c.h) > rank(c.v) ? [c.h, c.v] : [c.v, c.h];
    const room = (strands, tight) => Math.min(...strands.map((s) => jumpRoom(lines[s.line], s.seg, c, cornerRadius, tight)));
    let bumped = yielder;
    let r = JUMP_RADIUS;
    if (room(yielder, false) < r) {
      if (room(other, false) >= r)
        bumped = other;
      else {
        if (room(other, true) > room(yielder, true))
          bumped = other;
        r = Math.min(r, room(bumped, true));
      }
    }
    if (r < 1)
      continue;
    const heading = (s) => Math.sign(s.seg.x2 - s.seg.x1 + s.seg.y2 - s.seg.y1);
    for (const s of bumped) {
      lines[s.line].jumps.push({
        segIdx: s.seg.from,
        t: distanceFromStart(s.seg, c),
        r,
        x: s.seg.axis === "V" ? s.seg.x1 : c.x,
        y: s.seg.axis === "H" ? s.seg.y1 : c.y,
        sweep: heading(s) === heading(bumped[0]) ? 1 : 0
      });
    }
    for (const s of [...c.h, ...c.v]) {
      const { cornerCaps } = lines[s.line];
      const taken = bumped.includes(s) ? r : 0;
      const d = distanceFromStart(s.seg, c);
      for (const [corner, dist] of [[s.seg.from, d], [s.seg.from + 1, segmentLength(s.seg) - d]]) {
        cornerCaps.set(corner, Math.min(cornerCaps.get(corner) ?? Infinity, dist - taken));
      }
    }
  }
  for (const { route, points, jumps, cornerCaps } of lines) {
    if (jumps.length === 0 && ![...cornerCaps.values()].some((cap) => cap < cornerRadius))
      continue;
    route.pathData = waypointsToRoundedPathWithJumps(points, cornerRadius, jumps, cornerCaps);
  }
}
function collectCrossings(lines) {
  const out = [];
  const add = (strands, s) => {
    if (!strands.some((o) => o.line === s.line && o.seg === s.seg))
      strands.push(s);
  };
  for (let i = 0;i < lines.length; i++) {
    for (let j = i + 1;j < lines.length; j++) {
      for (const { x, y, aSegIdx, bSegIdx } of findOrthogonalCrossings(lines[i].segs, lines[j].segs)) {
        let c = out.find((o) => Math.abs(o.x - x) <= 1 && Math.abs(o.y - y) <= 1);
        if (!c)
          out.push(c = { x, y, h: [], v: [] });
        const a = { line: i, seg: lines[i].segs[aSegIdx] };
        const b = { line: j, seg: lines[j].segs[bSegIdx] };
        add(a.seg.axis === "H" ? c.h : c.v, a);
        add(b.seg.axis === "H" ? c.h : c.v, b);
      }
    }
  }
  return out;
}
function segmentLength(seg) {
  return Math.abs(seg.x2 - seg.x1) + Math.abs(seg.y2 - seg.y1);
}
function distanceFromStart(seg, p) {
  return seg.axis === "H" ? Math.abs(p.x - seg.x1) : Math.abs(p.y - seg.y1);
}
function jumpRoom(line, seg, c, cornerRadius, tight) {
  const { points, route, jumps } = line;
  const at = distanceFromStart(seg, c);
  const last = points.length - 1;
  const atCorner = (corner, dist) => {
    if (corner === 0)
      return dist;
    if (corner === last)
      return dist - (route.noArrow ? 0 : ARROW_LENGTH);
    return tight ? dist / 2 : dist - cornerRadiusAt(points, corner, cornerRadius);
  };
  let room = Math.min(atCorner(seg.from, at), atCorner(seg.from + 1, segmentLength(seg) - at));
  for (const j of jumps) {
    if (j.segIdx === seg.from)
      room = Math.min(room, Math.abs(j.t - at) - j.r);
  }
  return room;
}
function cornerRadiusAt(points, i, radius) {
  const leg = (j) => Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y);
  return Math.min(radius, leg(i - 1) / 2, leg(i + 1) / 2);
}
function waypointsToSegments(points) {
  const segs = [];
  for (let i = 0;i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)
      continue;
    const axis = Math.abs(dx) > Math.abs(dy) ? "H" : "V";
    segs.push({
      from: i,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      axis,
      endpoints: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]
    });
  }
  return segs;
}
function findOrthogonalCrossings(aSegs, bSegs) {
  const out = [];
  for (let ai = 0;ai < aSegs.length; ai++) {
    const a = aSegs[ai];
    for (let bi = 0;bi < bSegs.length; bi++) {
      const b = bSegs[bi];
      if (a.axis === b.axis)
        continue;
      const h = a.axis === "H" ? a : b;
      const v = a.axis === "V" ? a : b;
      const y = h.y1;
      const x = v.x1;
      const hMinX = Math.min(h.x1, h.x2);
      const hMaxX = Math.max(h.x1, h.x2);
      const vMinY = Math.min(v.y1, v.y2);
      const vMaxY = Math.max(v.y1, v.y2);
      const eps = 0.5;
      if (x <= hMinX + eps || x >= hMaxX - eps)
        continue;
      if (y <= vMinY + eps || y >= vMaxY - eps)
        continue;
      if (sharesEndpoint(a, b, x, y))
        continue;
      out.push({ x, y, aSegIdx: ai, bSegIdx: bi });
    }
  }
  return out;
}
function sharesEndpoint(a, b, x, y) {
  for (const ea of a.endpoints) {
    for (const eb of b.endpoints) {
      if (Math.abs(ea.x - eb.x) < 1 && Math.abs(ea.y - eb.y) < 1) {
        if (Math.abs(x - ea.x) < 2 && Math.abs(y - ea.y) < 2)
          return true;
        return true;
      }
    }
  }
  return false;
}
function waypointsToRoundedPathWithJumps(points, radius, jumps, cornerCaps) {
  let d = `M${points[0].x},${points[0].y}`;
  for (let i = 0;i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = len > 0 ? (b.x - a.x) / len : 0;
    const uy = len > 0 ? (b.y - a.y) / len : 0;
    for (const { x, y, r, sweep } of jumps.filter((j) => j.segIdx === i).sort((p, q) => p.t - q.t)) {
      d += ` L${x - ux * r},${y - uy * r}`;
      d += ` A${r},${r} 0 0 ${sweep} ${x + ux * r},${y + uy * r}`;
    }
    const next = points[i + 2];
    const r = next ? Math.min(cornerRadiusAt(points, i + 1, radius), cornerCaps.get(i + 1) ?? Infinity) : 0;
    if (r < 1) {
      d += ` L${b.x},${b.y}`;
      continue;
    }
    const lenNext = Math.hypot(next.x - b.x, next.y - b.y);
    d += ` L${b.x - ux * r},${b.y - uy * r}`;
    d += ` Q${b.x},${b.y} ${b.x + (next.x - b.x) / lenNext * r},${b.y + (next.y - b.y) / lenNext * r}`;
  }
  return d;
}

// src/layout/v2/engine.ts
var SIDES = ["N", "S", "E", "W"];
var VEC2 = { N: { x: 0, y: -1 }, S: { x: 0, y: 1 }, E: { x: 1, y: 0 }, W: { x: -1, y: 0 } };
var ROW_GAP2 = 64;
var COL_GAP = 64;
var colGap = COL_GAP;
var groupGap = 0;
var LANE_HEADER = 120;
var TRACK = 14;
var MARGIN2 = 10;
var ENTRY_MIN = 28;
var STUB_HALF = 8;
var PARALLEL_MIN = 10;
var tbRight = false;
var RIGHT_BIAS_AT = 2 / 3;
function startShare(doc) {
  const nodes = [...doc.nodes.values()];
  if (!nodes.length)
    return 0;
  const start = nodes.find((n) => n.shape === "start") ?? nodes[0];
  const x0 = Math.min(...nodes.map((n) => n.x - n.width / 2));
  const x1 = Math.max(...nodes.map((n) => n.x + n.width / 2));
  return x1 > x0 ? (start.x - x0) / (x1 - x0) : 0;
}
var GROUP_GAP = 32;
var GROUP_PAD = 24;
var GROUP_CLEAR = 16;
var NEAR_GROUP = 250;
var NEAR_BOX = 100;
var routesForDoc = new WeakMap;
function isV2(doc) {
  const engine = getDirective(doc, "engine", "").toLowerCase();
  if (engine)
    return engine !== "classic";
  return getRouting(doc) === "orthogonal";
}
function getV2Routes(doc) {
  return routesForDoc.get(doc);
}
function layoutV2(doc) {
  const g = buildGraph(doc);
  for (const n of doc.nodes.values()) {
    const { width, height } = n.shape === "circle" ? sizeCircle(n) : sizeDagreNode(n);
    n.width = width;
    n.height = height;
  }
  const dir = getDirection(doc);
  const horizontal = dir === "LR" || dir === "RL";
  tbRight = false;
  if (dir === "TB" && doc.lanes.length === 0) {
    placeAndRoute(doc, g, dir, horizontal, new Map);
    tbRight = startShare(doc) > RIGHT_BIAS_AT;
  }
  let routes = new Map;
  for (let attempt = 0;attempt < 4; attempt++) {
    colGap = COL_GAP + attempt * 40;
    const failed = placeAndRoute(doc, g, dir, horizontal, routes = new Map);
    if (failed === 0)
      break;
  }
  const crowded = doc.lanes.length ? 0 : crowdedLines(routes);
  if (crowded > 0) {
    groupGap = GROUP_PAD;
    const failed = placeAndRoute(doc, g, dir, horizontal, routes = new Map);
    if (failed > 0 || crowdedLines(routes) >= crowded) {
      groupGap = 0;
      placeAndRoute(doc, g, dir, horizontal, routes = new Map);
    }
    groupGap = 0;
  }
  colGap = COL_GAP;
  tbRight = false;
  routesForDoc.set(doc, routes);
}
function placeAndRoute(doc, g, dir, horizontal, routes) {
  if (horizontal)
    for (const n of doc.nodes.values())
      [n.width, n.height] = [n.height, n.width];
  const rank = assignRanks(g);
  if (doc.lanes.length === 0)
    bandGroups(doc, g, rank);
  if (doc.lanes.length > 0)
    placeLanes(doc, g, rank);
  else
    placeTree(doc, g, rank, tbRight);
  placeRows(doc, g, rank);
  if (horizontal)
    for (const n of doc.nodes.values()) {
      [n.x, n.y] = [n.y, n.x];
      [n.width, n.height] = [n.height, n.width];
    }
  if (dir === "BT" || dir === "RL") {
    const key = dir === "BT" ? "y" : "x";
    const max = Math.max(...[...doc.nodes.values()].map((n) => n[key]));
    for (const n of doc.nodes.values())
      n[key] = max - n[key];
  }
  normalize(doc);
  layoutLanes(doc, dir);
  layoutGroups(doc);
  return routeAll(doc, g, rank, dir, routes);
}
function sizeCircle(n) {
  const lines = wrapLabelBalanced(n.label, 12);
  n.labelLines = lines.length > 1 ? lines : undefined;
  const tw = Math.max(...lines.map((l) => l.length)) * 13 * 0.58;
  const th = lines.length * 13 * 1.3;
  const d = Math.max(64, Math.round(Math.hypot(tw, th) + 16));
  return { width: d, height: d };
}
function buildGraph(doc) {
  const ids = [...doc.nodes.keys()];
  const edges = [];
  const out = new Map(ids.map((id) => [id, []]));
  const inn = new Map(ids.map((id) => [id, []]));
  doc.edges.forEach((e, i) => {
    if (!doc.nodes.has(e.from) || !doc.nodes.has(e.to))
      return;
    const ge = { i, e, from: e.from, to: e.to, back: false, sidestep: false };
    edges.push(ge);
    if (e.from === e.to)
      return;
    out.get(e.from).push(ge);
    inn.get(e.to).push(ge);
  });
  const state = new Map;
  const visit = (root) => {
    const stack = [{ id: root, k: 0 }];
    state.set(root, 1);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const outs = out.get(top.id);
      if (top.k >= outs.length) {
        state.set(top.id, 2);
        stack.pop();
        continue;
      }
      const ge = outs[top.k++];
      const s = state.get(ge.to);
      if (s === 1)
        ge.back = true;
      else if (!s) {
        state.set(ge.to, 1);
        stack.push({ id: ge.to, k: 0 });
      }
    }
  };
  for (const id of ids)
    if (inn.get(id).length === 0 && !state.has(id))
      visit(id);
  for (const id of ids)
    if (!state.has(id))
      visit(id);
  const sidestepOf = new Map;
  for (const d of ids) {
    if (doc.nodes.get(d).shape !== "decision")
      continue;
    const kids = out.get(d).filter((x) => !x.back).map((x) => x.to);
    for (const b of kids) {
      const bIn = inn.get(b), bOut = out.get(b);
      if (bIn.length !== 1 || bOut.length !== 1 || bOut[0].back)
        continue;
      const t = bOut[0].to;
      if (t === b || !kids.includes(t) || sidestepOf.has(b))
        continue;
      if ([...sidestepOf.values()].includes(t) && [...sidestepOf.entries()].some(([bb, tt]) => tt === t && inn.get(bb)[0].from === d))
        continue;
      sidestepOf.set(b, t);
      bOut[0].sidestep = true;
    }
  }
  return { ids, node: (id) => doc.nodes.get(id), edges, out, inn, sidestepOf };
}
function assignRanks(g) {
  const rank = new Map;
  const indeg = new Map;
  for (const id of g.ids)
    indeg.set(id, g.inn.get(id).filter((e) => !e.back).length);
  const queue = g.ids.filter((id) => indeg.get(id) === 0);
  for (const id of queue)
    rank.set(id, 0);
  while (queue.length) {
    const u = queue.shift();
    for (const e of g.out.get(u)) {
      if (e.back)
        continue;
      const minlen = e.sidestep ? 0 : 1;
      rank.set(e.to, Math.max(rank.get(e.to) ?? 0, rank.get(u) + minlen));
      indeg.set(e.to, indeg.get(e.to) - 1);
      if (indeg.get(e.to) === 0)
        queue.push(e.to);
    }
  }
  for (const id of g.ids)
    if (!rank.has(id))
      rank.set(id, 0);
  const lonely = g.ids.filter((id) => g.inn.get(id).length === 0 && g.out.get(id).length === 0);
  if (lonely.length < g.ids.length) {
    const last = Math.max(...g.ids.filter((id) => !lonely.includes(id)).map((id) => rank.get(id))) + 1;
    for (const id of lonely)
      rank.set(id, last);
  }
  for (const [b, t] of g.sidestepOf)
    rank.set(b, rank.get(t));
  return rank;
}
function groupRows(doc, rank) {
  const out = [];
  for (const grp of doc.groups) {
    const ids = grp.children.filter((id) => rank.has(id));
    if (!ids.length)
      continue;
    const rs = ids.map((id) => rank.get(id));
    out.push({ members: new Set(ids), min: Math.min(...rs), max: Math.max(...rs) });
  }
  return out;
}
function bandGroups(doc, g, rank) {
  if (doc.groups.length < 2)
    return;
  const span = (members) => {
    const rs = members.map((id) => rank.get(id));
    return { min: Math.min(...rs), max: Math.max(...rs) };
  };
  const groups = doc.groups.map((grp) => grp.children.filter((id) => rank.has(id))).filter((m) => m.length > 0).sort((a, b) => span(a).min - span(b).min);
  const placed = new Set;
  for (let i = 0;i < groups.length; i++) {
    const { min } = span(groups[i]);
    let need = 0;
    for (let j = 0;j < i; j++)
      need = Math.max(need, span(groups[j]).max - min + 1);
    if (need > 0) {
      for (const id of g.ids)
        if (!placed.has(id) && rank.get(id) >= min)
          rank.set(id, rank.get(id) + need);
      relaxRanks(g, rank);
    }
    for (const id of groups[i])
      placed.add(id);
  }
}
function relaxRanks(g, rank) {
  for (let pass = 0;pass < g.ids.length; pass++) {
    let changed = false;
    for (const e of g.edges) {
      if (e.back)
        continue;
      const want = rank.get(e.from) + (e.sidestep ? 0 : 1);
      if (rank.get(e.to) < want) {
        rank.set(e.to, want);
        changed = true;
      }
    }
    if (!changed)
      return;
  }
}
function addSpan(c, r, l, rr, gl, gr) {
  const cur = c.get(r);
  c.set(r, cur ? [Math.min(cur[0], l), Math.max(cur[1], rr), l < cur[0] ? gl : cur[2], rr > cur[1] ? gr : cur[3]] : [l, rr, gl, gr]);
}
function mergeContour(into, c, dx) {
  for (const [r, [l, rr, gl, gr]] of c.full)
    addSpan(into.full, r, l + dx, rr + dx, gl, gr);
  for (const [r, [l, rr, gl, gr]] of c.box)
    addSpan(into.box, r, l + dx, rr + dx, gl, gr);
}
function packOffset(base, child, dir) {
  let off = dir < 0 ? Infinity : -Infinity;
  const fit = (b, c) => {
    if (!b)
      return;
    const [gb, gc] = dir < 0 ? [b[2], c[3]] : [b[3], c[2]];
    const gap = colGap + (gb !== undefined && gc !== undefined && gb !== gc ? groupGap : 0);
    off = dir < 0 ? Math.min(off, b[0] - gap - c[1]) : Math.max(off, b[1] + gap - c[0]);
  };
  for (const [r, c] of child.full)
    fit(base.full.get(r), c);
  for (const [r, c] of child.box) {
    fit(base.box.get(r - 1), c);
    fit(base.box.get(r + 1), c);
  }
  if (!Number.isFinite(off)) {
    let edge = dir < 0 ? Infinity : -Infinity;
    for (const [, [l, r]] of base.full)
      edge = dir < 0 ? Math.min(edge, l) : Math.max(edge, r);
    let half = 0;
    for (const [, [l, r]] of child.full)
      half = Math.max(half, dir < 0 ? r : -l);
    off = dir < 0 ? edge - colGap - half : edge + colGap + half;
  }
  return off;
}
function isNo(e) {
  const c = (e.condition ?? "").toLowerCase();
  return c === "no" || c === "false";
}
function isYes(e) {
  const c = (e.condition ?? "").toLowerCase();
  return c === "yes" || c === "true";
}
function treeParents(g, rank) {
  const parent = new Map;
  for (const id of g.ids) {
    const cands = g.inn.get(id).filter((e) => !e.back && !e.sidestep);
    if (cands.length === 0)
      continue;
    let best = cands[0];
    for (const e of cands)
      if (rank.get(e.from) > rank.get(best.from))
        best = e;
    parent.set(id, best);
  }
  return parent;
}
function childSlots(g, id, kids, right) {
  const side = right ? "E" : "W";
  const slots = new Map;
  if (kids.length === 0)
    return slots;
  const isDecision = g.node(id).shape === "decision";
  if (!isDecision) {
    kids.forEach((k, i) => slots.set(k.to, i === 0 ? "down" : "E"));
    return slots;
  }
  for (const k of kids) {
    const t = g.sidestepOf.get(k.to);
    if (t && kids.some((x) => x.to === t)) {
      slots.set(t, "down");
      slots.set(k.to, right ? "E" : isYes(k.e) ? "E" : "W");
    }
  }
  const rest = kids.filter((k) => !slots.has(k.to));
  const downTaken = () => [...slots.values()].includes("down");
  if (kids.length === 1) {
    slots.set(kids[0].to, "down");
    return slots;
  }
  const yes = rest.find((k) => isYes(k.e));
  if (yes && !downTaken())
    slots.set(yes.to, "down");
  for (const k of rest)
    if (!slots.has(k.to) && isNo(k.e))
      slots.set(k.to, side);
  for (const k of rest) {
    if (slots.has(k.to))
      continue;
    if (!downTaken()) {
      slots.set(k.to, "down");
      continue;
    }
    const used = [...slots.values()];
    slots.set(k.to, right ? "E" : !used.includes("W") ? "W" : "E");
  }
  return slots;
}
function placeTree(doc, g, rank, right) {
  const parent = treeParents(g, rank);
  const children = new Map(g.ids.map((id) => [id, []]));
  for (const ge of g.edges)
    if (parent.get(ge.to) === ge)
      children.get(ge.from).push(ge);
  const rel = new Map;
  const groupOf = new Map(doc.groups.flatMap((gr) => gr.children.map((id) => [id, gr.id])));
  const build = (id) => {
    const n = g.node(id);
    const r = rank.get(id);
    const c = { full: new Map, box: new Map };
    const grp = groupOf.get(id) ?? "";
    addSpan(c.full, r, -n.width / 2, n.width / 2, grp, grp);
    addSpan(c.box, r, -n.width / 2, n.width / 2, grp, grp);
    const kids = children.get(id);
    const slots = childSlots(g, id, kids, right);
    const order = ["down", "W", "E"];
    for (const slot of order) {
      for (const k of kids) {
        if (slots.get(k.to) !== slot)
          continue;
        const kc = build(k.to);
        const kr = rank.get(k.to);
        if (slot === "down") {
          for (let rr = r + 1;rr < kr; rr++)
            addSpan(kc.full, rr, -STUB_HALF, STUB_HALF);
          rel.set(k.to, 0);
          mergeContour(c, kc, 0);
        } else {
          for (let rr = r;rr < kr; rr++)
            addSpan(kc.full, rr, -STUB_HALF, STUB_HALF);
          const off = packOffset(c, kc, slot === "W" ? -1 : 1);
          rel.set(k.to, off);
          mergeContour(c, kc, off);
        }
      }
    }
    return c;
  };
  const roots = g.ids.filter((id) => !parent.has(id));
  const forest = { full: new Map, box: new Map };
  const rootX = new Map;
  for (const root of roots) {
    const c = build(root);
    const emptyRow = [...c.full.keys()].every((r) => !forest.full.has(r));
    const off = forest.full.size === 0 || emptyRow ? 0 : packOffset(forest, c, 1);
    rootX.set(root, off);
    mergeContour(forest, c, off);
  }
  const absX = (id) => {
    const p = parent.get(id);
    return p ? absX(p.from) + rel.get(id) : rootX.get(id);
  };
  for (const id of g.ids)
    g.node(id).x = absX(id);
}
function placeLanes(doc, g, rank) {
  const laneOf = (id) => g.node(id).lane ?? "__none__";
  const taken = new Set;
  const order = [...g.ids].sort((a, b) => rank.get(a) - rank.get(b));
  const final = new Map;
  const indeg = new Map(g.ids.map((id) => [id, g.inn.get(id).filter((e) => !e.back).length]));
  const queue = order.filter((id) => indeg.get(id) === 0);
  const seen = new Set;
  while (queue.length) {
    const u = queue.shift();
    if (seen.has(u))
      continue;
    seen.add(u);
    let r = 0;
    for (const e of g.inn.get(u))
      if (!e.back && final.has(e.from))
        r = Math.max(r, final.get(e.from) + 1);
    while (taken.has(`${laneOf(u)}:${r}`))
      r++;
    taken.add(`${laneOf(u)}:${r}`);
    final.set(u, r);
    for (const e of g.out.get(u)) {
      if (e.back)
        continue;
      indeg.set(e.to, indeg.get(e.to) - 1);
      if (indeg.get(e.to) <= 0)
        queue.push(e.to);
    }
  }
  for (const id of g.ids)
    rank.set(id, final.get(id) ?? rank.get(id));
  const lanes = doc.lanes.map((l) => l.id);
  if (g.ids.some((id) => !g.node(id).lane))
    lanes.push("__none__");
  let x = 0;
  const laneX = new Map;
  for (const l of lanes) {
    const w = Math.max(180, ...g.ids.filter((id) => laneOf(id) === l).map((id) => g.node(id).width));
    laneX.set(l, x + LANE_HEADER + w / 2 + 40);
    x += LANE_HEADER + w + 80;
  }
  for (const id of g.ids)
    g.node(id).x = laneX.get(laneOf(id));
}
function placeRows(doc, g, rank) {
  const maxRank = Math.max(0, ...rank.values());
  const rowH = new Array(maxRank + 1).fill(0);
  for (const id of g.ids)
    rowH[rank.get(id)] = Math.max(rowH[rank.get(id)], g.node(id).height);
  const gap = ROW_GAP2 + (parseInt(getDirective(doc, "spacing", "60"), 10) - 60);
  const groupStarts = new Set(doc.lanes.length ? [] : groupRows(doc, rank).map((gr) => gr.min).filter((r) => r > 0));
  let y = 0;
  const rowY = [];
  for (let r = 0;r <= maxRank; r++) {
    if (groupStarts.has(r))
      y += GROUP_GAP;
    if (rowH[r] === 0) {
      rowY.push(y);
      continue;
    }
    rowY.push(y + rowH[r] / 2);
    y += rowH[r] + gap;
  }
  for (const id of g.ids)
    g.node(id).y = rowY[rank.get(id)];
}
function normalize(doc) {
  let minX = Infinity, minY = Infinity;
  for (const n of doc.nodes.values()) {
    minX = Math.min(minX, n.x - n.width / 2);
    minY = Math.min(minY, n.y - n.height / 2);
  }
  const ox = doc.lanes.length ? 40 : 40 - minX;
  const oy = (doc.lanes.length ? 80 : 40) - minY;
  for (const n of doc.nodes.values()) {
    n.x = Math.round(n.x + ox);
    n.y = Math.round(n.y + oy);
  }
}
function layoutLanes(doc, dir) {
  if (!doc.lanes.length)
    return;
  const nodes = [...doc.nodes.values()];
  const minY = Math.min(...nodes.map((n) => n.y - n.height / 2));
  const maxY = Math.max(...nodes.map((n) => n.y + n.height / 2));
  for (const lane of doc.lanes) {
    const kids = lane.children.map((id) => doc.nodes.get(id)).filter(Boolean);
    if (!kids.length)
      continue;
    const w = Math.max(180, ...kids.map((n) => n.width)) + 80;
    lane.x = kids[0].x;
    lane.width = w;
    lane.height = maxY - minY + 80;
    lane.y = minY - 40 + lane.height / 2;
  }
}
function layoutGroups(doc) {
  for (const grp of doc.groups) {
    const kids = grp.children.map((id) => doc.nodes.get(id)).filter(Boolean);
    if (!kids.length)
      continue;
    const x0 = Math.min(...kids.map((n) => n.x - n.width / 2)) - GROUP_PAD;
    const x1 = Math.max(...kids.map((n) => n.x + n.width / 2)) + GROUP_PAD;
    const y0 = Math.min(...kids.map((n) => n.y - n.height / 2)) - 40;
    const y1 = Math.max(...kids.map((n) => n.y + n.height / 2)) + 20;
    grp.x = (x0 + x1) / 2;
    grp.y = (y0 + y1) / 2;
    grp.width = x1 - x0;
    grp.height = y1 - y0;
  }
}
function boxOf(n, grow = 0) {
  return {
    x0: n.x - n.width / 2 - grow,
    x1: n.x + n.width / 2 + grow,
    y0: n.y - n.height / 2 - grow,
    y1: n.y + n.height / 2 + grow
  };
}
function segHitsBox2(a, b, r) {
  const sx0 = Math.min(a.x, b.x), sx1 = Math.max(a.x, b.x);
  const sy0 = Math.min(a.y, b.y), sy1 = Math.max(a.y, b.y);
  return sx1 > r.x0 && sx0 < r.x1 && sy1 > r.y0 && sy0 < r.y1;
}
function simplify2(pts) {
  const out = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5)
      continue;
    out.push({ x: p.x, y: p.y });
  }
  for (let i = 1;i < out.length - 1; ) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    if (Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5 || Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5)
      out.splice(i, 1);
    else
      i++;
  }
  return out;
}
function pathLen(pts) {
  let s = 0;
  for (let i = 1;i < pts.length; i++)
    s += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
  return s;
}
function rawBase(pts) {
  let len = 0, bends = 0, pdx = 0, pdy = 0;
  for (let i = 1;i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)
      continue;
    len += Math.abs(dx) + Math.abs(dy);
    const sx = Math.sign(Math.round(dx)), sy = Math.sign(Math.round(dy));
    if ((pdx || pdy) && (sx !== pdx || sy !== pdy))
      bends++;
    pdx = sx;
    pdy = sy;
  }
  return bends * 1000 + len;
}
function hasReversal(pts) {
  for (let i = 1;i < pts.length - 1; i++) {
    const d1 = { x: Math.sign(pts[i].x - pts[i - 1].x), y: Math.sign(pts[i].y - pts[i - 1].y) };
    const d2 = { x: Math.sign(pts[i + 1].x - pts[i].x), y: Math.sign(pts[i + 1].y - pts[i].y) };
    if (d1.x === -d2.x && d1.y === -d2.y)
      return true;
  }
  return false;
}
function flowVec(dir) {
  return dir === "LR" ? { x: 1, y: 0 } : dir === "RL" ? { x: -1, y: 0 } : dir === "BT" ? { x: 0, y: -1 } : { x: 0, y: 1 };
}
function sideFacing(v) {
  return v.x > 0 ? "E" : v.x < 0 ? "W" : v.y > 0 ? "S" : "N";
}
function routeAll(doc, g, rank, dir, routes) {
  let failed = 0;
  const radius = parseInt(getDirective(doc, "corner-radius", "8"), 10);
  const flow = flowVec(dir);
  const upstream = sideFacing({ x: -flow.x, y: -flow.y });
  const downstream = sideFacing(flow);
  const nodes = [...doc.nodes.values()];
  const boxes = new Map(nodes.map((n) => [n.id, boxOf(n, MARGIN2)]));
  const use = new Map;
  for (const n of nodes)
    use.set(n.id, { N: { out: 0, in: 0 }, S: { out: 0, in: 0 }, E: { out: 0, in: 0 }, W: { out: 0, in: 0 } });
  const segs = [];
  const xs = new Set, ys = new Set;
  const all = nodes.map((n) => boxOf(n));
  const minX = Math.min(...all.map((b) => b.x0)), maxX = Math.max(...all.map((b) => b.x1));
  const minY = Math.min(...all.map((b) => b.y0)), maxY = Math.max(...all.map((b) => b.y1));
  FRAMES = groupFrames(doc).map((f) => f.box);
  for (const f of FRAMES) {
    for (let k = 0;k < 3; k++) {
      const d = GROUP_CLEAR + k * TRACK;
      xs.add(Math.floor(f.x0 - d));
      xs.add(Math.ceil(f.x1 + d));
      ys.add(Math.floor(f.y0 - d));
      ys.add(Math.ceil(f.y1 + d));
    }
  }
  for (const b of all) {
    for (let k = 0;k < 3; k++) {
      xs.add(b.x0 - colGap / 2 + k * TRACK);
      xs.add(b.x0 - colGap / 2 - k * TRACK);
      xs.add(b.x1 + colGap / 2 + k * TRACK);
      xs.add(b.x1 + colGap / 2 - k * TRACK);
      ys.add(b.y0 - ROW_GAP2 / 2 + k * TRACK);
      ys.add(b.y0 - ROW_GAP2 / 2 - k * TRACK);
      ys.add(b.y1 + ROW_GAP2 / 2 + k * TRACK);
      ys.add(b.y1 + ROW_GAP2 / 2 - k * TRACK);
    }
    xs.add((b.x0 + b.x1) / 2);
    ys.add((b.y0 + b.y1) / 2);
  }
  const outX0 = Math.min(minX - 32, ...FRAMES.map((f) => f.x0 - GROUP_CLEAR)), outX1 = Math.max(maxX + 32, ...FRAMES.map((f) => f.x1 + GROUP_CLEAR));
  const outY0 = Math.min(minY - 32, ...FRAMES.map((f) => f.y0 - GROUP_CLEAR)), outY1 = Math.max(maxY + 32, ...FRAMES.map((f) => f.y1 + GROUP_CLEAR));
  OUTER_X = [];
  OUTER_Y = [];
  for (let k = 0;k < 8; k++) {
    OUTER_X.push(Math.round(outX0 - k * TRACK), Math.round(outX1 + k * TRACK));
    OUTER_Y.push(Math.round(outY0 - k * TRACK), Math.round(outY1 + k * TRACK));
  }
  for (const x of OUTER_X)
    xs.add(x);
  for (const y of OUTER_Y)
    ys.add(y);
  const XS = [...new Set([...xs].map(Math.round))], YS = [...new Set([...ys].map(Math.round))];
  XS_ALL = XS;
  const posOf = (id) => {
    const n = g.node(id);
    return dir === "LR" || dir === "RL" ? n.x * flow.x : n.y * flow.y;
  };
  const order = g.edges.filter((e) => e.from !== e.to).slice().sort((a, b) => {
    const cls = (e) => e.back ? 3 : e.sidestep ? 1 : Math.abs(g.node(e.from).x - g.node(e.to).x) < 1 && Math.abs(g.node(e.from).y - g.node(e.to).y) > 0 || Math.abs(g.node(e.from).y - g.node(e.to).y) < 1 ? 0 : 2;
    const d = cls(a) - cls(b);
    if (d)
      return d;
    const span = (e) => Math.abs(rank.get(e.to) - rank.get(e.from));
    return span(a) - span(b) || a.i - b.i;
  });
  const results = new Map;
  const sidesOf = new Map;
  for (const ge of order) {
    const from = g.node(ge.from), to = g.node(ge.to);
    const forward = posOf(ge.to) > posOf(ge.from) + 1;
    let best = null;
    const pairs = [];
    const pf = { x: from.x, y: from.y }, pt = { x: to.x, y: to.y };
    for (const s of SIDES) {
      if (from.shape === "decision" && s === upstream)
        continue;
      const su = use.get(from.id)[s];
      let sideCost = 0;
      if (su.in > 0)
        sideCost += 5000;
      const sharedEast = tbRight && from.shape === "decision" && s === "E" && g.out.get(from.id).filter((x) => !x.back).length >= 3 && segs.some((q) => q.from === from.id && q.fromSide === "E" && !g.edges[q.edge].back);
      if (su.out > 0 && !sharedEast)
        sideCost += 4000;
      if (s === upstream && forward)
        sideCost += 2500;
      if (from.shape === "decision" && isNo(ge.e) && s === downstream && !ge.sidestep)
        sideCost += 300;
      if (from.shape === "decision" && isNo(ge.e) && (tbRight ? s === "W" && to.x >= from.x - 1 : s === "E" && to.x <= from.x + 1))
        sideCost += 150;
      for (const t of SIDES) {
        const tu = use.get(to.id)[t];
        let cost = sideCost;
        if (tu.out > 0)
          cost += 5000;
        if (tu.in > 0)
          cost += 900;
        if (forward && t === downstream)
          cost += 2500;
        if (to.shape === "decision" && t !== upstream)
          cost += 400;
        const faces = (side, a, b) => VEC2[side].x * (b.x - a.x) + VEC2[side].y * (b.y - a.y) > 0;
        const est = cost + (faces(s, pf, pt) ? 0 : 1000) + (faces(t, pt, pf) ? 0 : 1000);
        pairs.push({ s, t, cost, est });
      }
    }
    pairs.sort((a, b) => a.est - b.est);
    for (const { s, t, cost: c0 } of pairs) {
      let cost = c0;
      if (best && cost >= best.cost)
        continue;
      const cand = bestPath(from, to, s, t, ge, XS, YS, boxes, segs, nodes, best ? best.cost - cost : undefined);
      if (!cand)
        continue;
      cost += cand.cost;
      if (!best || cost < best.cost)
        best = { pts: cand.pts, cost, s, t };
    }
    let pts;
    if (best) {
      pts = best.pts;
      use.get(from.id)[best.s].out++;
      use.get(to.id)[best.t].in++;
      sidesOf.set(ge.i, [best.s, best.t]);
    } else {
      failed++;
      const p = getPortForNodeShape(from, downstream), q = getPortForNodeShape(to, upstream);
      const mid = (p.y + q.y) / 2;
      pts = simplify2([p, { x: p.x, y: mid }, { x: q.x, y: mid }, q]);
      sidesOf.set(ge.i, [downstream, upstream]);
    }
    results.set(ge.i, pts);
    const [fs, ts] = sidesOf.get(ge.i);
    if (best)
      for (let k = 1;k < pts.length; k++)
        segs.push({ a: pts[k - 1], b: pts[k], edge: ge.i, to: ge.to, toSide: ts, from: ge.from, fromSide: fs });
  }
  for (const ge of g.edges) {
    if (ge.from !== ge.to)
      continue;
    const n = g.node(ge.from), b = boxOf(n);
    const side = use.get(n.id).E.out + use.get(n.id).E.in === 0 ? "E" : "W";
    const p = getPortForNodeShape(n, side), q = getPortForNodeShape(n, upstream === "N" ? "N" : upstream);
    const ox = side === "E" ? b.x1 + 28 : b.x0 - 28;
    const pts = [p, { x: ox, y: p.y }, { x: ox, y: b.y0 - 28 }, { x: q.x, y: b.y0 - 28 }, q];
    results.set(ge.i, simplify2(pts));
    sidesOf.set(ge.i, [side, "N"]);
  }
  const joined = new Set;
  const groups = new Map;
  for (const ge of g.edges) {
    if (ge.from === ge.to || !results.has(ge.i))
      continue;
    const key = `${ge.to}:${sidesOf.get(ge.i)[1]}`;
    groups.set(key, [...groups.get(key) ?? [], ge.i]);
  }
  const lastRun = (p) => Math.abs(p[p.length - 1].x - p[p.length - 2].x) + Math.abs(p[p.length - 1].y - p[p.length - 2].y);
  for (const members of groups.values()) {
    if (members.length < 2)
      continue;
    const trunkI = members.reduce((a, b) => lastRun(results.get(b)) > lastRun(results.get(a)) ? b : a);
    const trunk = results.get(trunkI);
    for (const i of members) {
      if (i === trunkI)
        continue;
      const cut = joinPoint(results.get(i), trunk);
      if (cut) {
        results.set(i, cut);
        joined.add(i);
      }
    }
  }
  for (const ge of g.edges) {
    const pts = results.get(ge.i);
    if (!pts)
      continue;
    const text = ge.e.label ?? ge.e.condition;
    routes.set(edgeId(ge.i, ge.e), {
      ...joined.has(ge.i) ? { noArrow: true } : {},
      pathData: waypointsToRoundedPath(pts, radius),
      labelPosition: text ? placeLabel(pts, text, !!ge.e.condition, segs, nodes, (minX + maxX) / 2, boxOf(g.node(ge.from)), groupFrames(doc), tbRight && pts.length >= 3 && pts[0].y === pts[1].y && pts[1].x === pts[2].x && g.edges.some((o) => o !== ge && o.from === ge.from && results.has(o.i) && Math.abs(results.get(o.i)[0].x - pts[0].x) < 0.5 && Math.abs(results.get(o.i)[0].y - pts[0].y) < 0.5 && (onPath(pts[1], results.get(o.i)) || onPath(results.get(o.i)[1], pts)))) : pts[0],
      waypoints: pts.map((p) => ({ x: p.x, y: p.y })),
      yieldOnCross: ge.e.retry === true
    });
  }
  if (getDirective(doc, "line-jumps", "on").toLowerCase() !== "off")
    applyLineJumps(doc, routes, radius);
  return failed;
}
function onSeg(p, a, b) {
  const eps = 0.5;
  if (Math.abs(a.x - b.x) < eps)
    return Math.abs(p.x - a.x) < eps && p.y >= Math.min(a.y, b.y) - eps && p.y <= Math.max(a.y, b.y) + eps;
  return Math.abs(p.y - a.y) < eps && p.x >= Math.min(a.x, b.x) - eps && p.x <= Math.max(a.x, b.x) + eps;
}
function onPath(p, path) {
  for (let i = 1;i < path.length; i++)
    if (onSeg(p, path[i - 1], path[i]))
      return true;
  return false;
}
function joinPoint(pts, trunk) {
  let k = pts.length - 1;
  if (!onPath(pts[k], trunk))
    return null;
  while (k > 0 && onPath(pts[k - 1], trunk))
    k--;
  if (k === 0)
    return null;
  const a = pts[k - 1], b = pts[k];
  const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const dx = Math.sign(a.x - b.x), dy = Math.sign(a.y - b.y);
  let t = 0;
  while (t + 1 <= len && onPath({ x: b.x + dx * (t + 1), y: b.y + dy * (t + 1) }, trunk))
    t++;
  const cut = { x: b.x + dx * t, y: b.y + dy * t };
  const out = [...pts.slice(0, k), cut];
  return out.length >= 2 && pathLen(out) < pathLen(pts) ? simplify2(out) : null;
}
function around(vals, a, b) {
  const lo = Math.min(a, b) - 4 * TRACK, hi = Math.max(a, b) + 4 * TRACK;
  const sorted = [...vals].sort((x, y) => x - y);
  return [...sorted.slice(0, 3), ...sorted.filter((v) => v >= lo && v <= hi), ...sorted.slice(-3)];
}
function nearest(vals, base, d, k, min = MARGIN2) {
  const ok = vals.filter((v) => (v - base) * d >= min).sort((a, b) => Math.abs(a - base) - Math.abs(b - base));
  const out = [];
  for (const v of ok) {
    if (out.length >= k)
      break;
    if (out.every((o) => Math.abs(o - v) >= TRACK / 2))
      out.push(v);
  }
  const outer = vals === XS_ALL ? OUTER_X : OUTER_Y;
  for (const v of outer)
    if ((v - base) * d >= min && !out.includes(v))
      out.push(v);
  return out;
}
var XS_ALL = [];
var OUTER_X = [];
var OUTER_Y = [];
var FRAMES = [];
function bestPath(from, to, s, t, ge, XS, YS, boxes, segs, nodes, bound) {
  const P = getPortForNodeShape(from, s), Q = getPortForNodeShape(to, t);
  P.x = Math.round(P.x);
  P.y = Math.round(P.y);
  Q.x = Math.round(Q.x);
  Q.y = Math.round(Q.y);
  const dp = VEC2[s], dq = VEC2[t];
  const beyond = (v, base, d) => (v - base) * d >= MARGIN2;
  const into = (v, base, d) => (v - base) * d >= ENTRY_MIN;
  const cands = [];
  const ph = dp.x !== 0, qh = dq.x !== 0;
  if (ph && qh) {
    if (P.y === Q.y && dp.x === -dq.x && (Q.x - P.x) * dp.x > 0)
      cands.push([P, Q]);
    for (const x of XS)
      if (beyond(x, P.x, dp.x) && into(x, Q.x, dq.x))
        cands.push([P, { x, y: P.y }, { x, y: Q.y }, Q]);
    const X2 = nearest(XS, Q.x, dq.x, 4, ENTRY_MIN), MID = around(YS, P.y, Q.y);
    for (const x1 of nearest(XS, P.x, dp.x, 4)) {
      for (const y of MID)
        for (const x2 of X2) {
          cands.push([P, { x: x1, y: P.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: Q.y }, Q]);
        }
    }
  } else if (!ph && !qh) {
    if (P.x === Q.x && dp.y === -dq.y && (Q.y - P.y) * dp.y > 0)
      cands.push([P, Q]);
    for (const y of YS)
      if (beyond(y, P.y, dp.y) && into(y, Q.y, dq.y))
        cands.push([P, { x: P.x, y }, { x: Q.x, y }, Q]);
    const Y2 = nearest(YS, Q.y, dq.y, 4, ENTRY_MIN), MID = around(XS, P.x, Q.x);
    for (const y1 of nearest(YS, P.y, dp.y, 4)) {
      for (const x of MID)
        for (const y2 of Y2) {
          cands.push([P, { x: P.x, y: y1 }, { x, y: y1 }, { x, y: y2 }, { x: Q.x, y: y2 }, Q]);
        }
    }
  } else if (ph && !qh) {
    if (beyond(Q.x, P.x, dp.x) && into(P.y, Q.y, dq.y))
      cands.push([P, { x: Q.x, y: P.y }, Q]);
    const YQ = nearest(YS, Q.y, dq.y, 8, ENTRY_MIN);
    for (const x of nearest(XS, P.x, dp.x, 8)) {
      for (const y of YQ)
        cands.push([P, { x, y: P.y }, { x, y }, { x: Q.x, y }, Q]);
    }
  } else {
    if (into(P.x, Q.x, dq.x) && beyond(Q.y, P.y, dp.y))
      cands.push([P, { x: P.x, y: Q.y }, Q]);
    const XQ = nearest(XS, Q.x, dq.x, 8, ENTRY_MIN);
    for (const y of nearest(YS, P.y, dp.y, 8)) {
      for (const x of XQ)
        cands.push([P, { x: P.x, y }, { x, y }, { x, y: Q.y }, Q]);
    }
  }
  const scored = cands.map((raw) => ({ raw, base: rawBase(raw) })).sort((a, b) => a.base - b.base);
  let best = null;
  for (const { raw, base } of scored) {
    if (best && base >= best.cost)
      break;
    const pts = simplify2(raw);
    if (bound !== undefined && base >= bound)
      break;
    if (pts.length < 2 || hasReversal(pts))
      continue;
    const c = evaluate(pts, from, to, ge, boxes, segs, nodes);
    if (c === null)
      continue;
    if (!best || base + c < best.cost)
      best = { pts, cost: base + c };
  }
  return best;
}
function evaluate(pts, from, to, ge, boxes, segs, nodes) {
  const last = pts.length - 2;
  for (let i = 0;i <= last; i++) {
    const a = pts[i], b = pts[i + 1];
    for (const n of nodes) {
      if (i === 0 && n.id === from.id)
        continue;
      if (i === last && n.id === to.id)
        continue;
      if (segHitsBox2(a, b, boxes.get(n.id)))
        return null;
    }
    if (i === 0 && last > 0 && segHitsBox2(a, b, boxes.get(to.id)) && to.id !== from.id)
      return null;
  }
  let cost = 0;
  for (let i = 0;i <= last; i++) {
    const a = pts[i], b = pts[i + 1];
    const h = a.y === b.y;
    if (crowdsGroup(a, b))
      cost += NEAR_GROUP;
    if (FRAMES.some((f) => runsBeside(a, b, f, 0, COL_GAP)) && nodes.some((n) => runsBeside(a, b, boxOf(n), 0, TRACK)))
      cost += NEAR_BOX;
    for (const s of segs) {
      const sh = s.a.y === s.b.y;
      if (h === sh) {
        const d = h ? Math.abs(a.y - s.a.y) : Math.abs(a.x - s.a.x);
        if (d >= PARALLEL_MIN)
          continue;
        const lo = h ? Math.max(Math.min(a.x, b.x), Math.min(s.a.x, s.b.x)) : Math.max(Math.min(a.y, b.y), Math.min(s.a.y, s.b.y));
        const hi = h ? Math.min(Math.max(a.x, b.x), Math.max(s.a.x, s.b.x)) : Math.min(Math.max(a.y, b.y), Math.max(s.a.y, s.b.y));
        if (hi - lo <= 0)
          continue;
        if (s.to === ge.to && d < 0.5) {
          cost += 200;
          continue;
        }
        if (s.from === ge.from && d < 0.5) {
          cost += 200;
          continue;
        }
        return null;
      }
      const H = h ? [a, b] : [s.a, s.b], V = h ? [s.a, s.b] : [a, b];
      const y = H[0].y, x = V[0].x;
      if (x > Math.min(H[0].x, H[1].x) + 0.5 && x < Math.max(H[0].x, H[1].x) - 0.5 && y > Math.min(V[0].y, V[1].y) + 0.5 && y < Math.max(V[0].y, V[1].y) - 0.5)
        cost += 600;
    }
  }
  return cost;
}
function runsBeside(a, b, r, from, to) {
  const h = a.y === b.y;
  const gap = h ? Math.max(r.y0 - a.y, a.y - r.y1) : Math.max(r.x0 - a.x, a.x - r.x1);
  if (gap < from || gap >= to)
    return false;
  return h ? Math.max(a.x, b.x) > r.x0 && Math.min(a.x, b.x) < r.x1 : Math.max(a.y, b.y) > r.y0 && Math.min(a.y, b.y) < r.y1;
}
function crowdsGroup(a, b) {
  return FRAMES.some((f) => runsBeside(a, b, f, 0.5 - MARGIN2, GROUP_CLEAR - 0.5));
}
function crowdedLines(routes) {
  return [...routes.values()].filter(({ waypoints: p = [] }) => p.some((b, i) => i > 0 && crowdsGroup(p[i - 1], b))).length;
}
function groupFrames(doc) {
  return doc.groups.filter((gr) => gr.x !== undefined && gr.width).map((gr) => {
    const box = { x0: gr.x - gr.width / 2, x1: gr.x + gr.width / 2, y0: gr.y - gr.height / 2, y1: gr.y + gr.height / 2 };
    return { box, header: { ...box, y1: box.y0 + 32 } };
  });
}
function placeLabel(pts, text, isCondition, segs, nodes, centerX, srcBox, frames = [], onDrop = false) {
  const w = text.length * 7.5 + 12, h = 20;
  const clear = (c) => {
    const r = { x0: c.x - w / 2, x1: c.x + w / 2, y0: c.y - h / 2, y1: c.y + h / 2 };
    if (nodes.some((n) => segHitsBox2({ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y1 }, boxOf(n, 2))))
      return false;
    for (const f of frames) {
      const hits = (b) => r.x1 > b.x0 && r.x0 < b.x1 && r.y1 > b.y0 && r.y0 < b.y1;
      const inside = r.x0 > f.box.x0 + 4 && r.x1 < f.box.x1 - 4 && r.y0 > f.box.y0 + 4 && r.y1 < f.box.y1 - 4;
      if (hits(f.header) || hits(f.box) && !inside)
        return false;
    }
    return !segs.some((s) => segHitsBox2(s.a, s.b, r));
  };
  const along = (a, b, dist) => {
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    const t = Math.min(dist, Math.max(len / 2, Math.min(dist, len - 4)));
    const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
    const p = { x: a.x + dx * t, y: a.y + dy * t };
    if (dy !== 0) {
      const right = { x: p.x + w / 2 + 6, y: p.y }, left = { x: p.x - w / 2 - 6, y: p.y };
      return p.x > centerX ? [left, right] : [right, left];
    }
    return [{ x: p.x, y: p.y - h / 2 - 3 }, { x: p.x, y: p.y + h / 2 + 3 }];
  };
  const tries = [];
  if (onDrop) {
    for (const d of [18, 40, 64])
      tries.push(...along(pts[1], pts[2], d));
  } else if (isCondition) {
    const a = pts[0], b = pts[1];
    const inset = srcBox ? a.x === b.x ? 0 : Math.max(0, b.x > a.x ? srcBox.x1 - a.x : a.x - srcBox.x0) : 0;
    const dist = a.x === b.x ? 18 : inset + w / 2 + 6;
    const len0 = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (a.y === b.y && len0 < inset + w + 6 && pts.length > 2) {
      for (const d of [18, 40, 64])
        tries.push(...along(b, pts[2], d));
    } else {
      for (const d of [dist, dist + 24, dist + 48, ...frames.length ? [dist + 72, dist + 96] : []])
        tries.push(...along(a, b, d));
    }
  } else {
    let li = 0, ll = -1;
    for (let i = 1;i < pts.length; i++) {
      const l = Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
      if (l > ll) {
        ll = l;
        li = i;
      }
    }
    tries.push(...along(pts[li - 1], pts[li], ll / 2));
  }
  for (const c of tries)
    if (clear(c))
      return c;
  const a = pts[0], b = pts[1];
  const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  const t = Math.min(isCondition ? 18 : len / 2, len / 2);
  return { x: a.x + Math.sign(b.x - a.x) * t, y: a.y + Math.sign(b.y - a.y) * t };
}

// src/layout/dagre-layout.ts
var { Graph } = exports_dagre_esm;
var gridMetaForDoc = new WeakMap;
function getGridMeta(doc) {
  return gridMetaForDoc.get(doc);
}
var SHAPE_SIZES = {
  start: { width: 180, height: 44 },
  end: { width: 180, height: 44 },
  decision: { width: 160, height: 100 },
  process: { width: 180, height: 44 },
  subprocess: { width: 180, height: 44 },
  io: { width: 180, height: 44 },
  data: { width: 160, height: 50 },
  circle: { width: 60, height: 60 },
  note: { width: 180, height: 60 },
  manual: { width: 180, height: 44 },
  delay: { width: 180, height: 44 }
};
function estimateTextWidth(text, fontSize = 13) {
  const avgCharWidth = fontSize * 0.58;
  return text.length * avgCharWidth + 32;
}
var FONT_SIZE2 = 13;
var CHAR_WIDTH2 = FONT_SIZE2 * 0.58;
var LINE_HEIGHT2 = FONT_SIZE2 * 1.3;
var MAX_LINE_CHARS = 32;
var MAX_DECISION_LINE_CHARS = 20;
function sizeDagreNode(node) {
  const defaults = SHAPE_SIZES[node.shape] ?? SHAPE_SIZES.process;
  if (node.shape === "circle") {
    node.labelLines = undefined;
    return { width: Math.max(defaults.width, estimateTextWidth(node.label)), height: defaults.height };
  }
  const isDecision = node.shape === "decision";
  const lines = wrapLabelBalanced(node.label, isDecision ? MAX_DECISION_LINE_CHARS : MAX_LINE_CHARS);
  node.labelLines = lines.length > 1 ? lines : undefined;
  const longest = Math.max(...lines.map((l) => l.length));
  const textW = longest * CHAR_WIDTH2;
  const textH = lines.length * LINE_HEIGHT2;
  if (lines.length === 1) {
    return { width: Math.max(defaults.width, estimateTextWidth(node.label)), height: defaults.height };
  }
  if (isDecision) {
    const height = Math.max(defaults.height, Math.round(textH * 2 + 20));
    const shrink = 1 - textH / 2 / (height / 2);
    const width = Math.max(defaults.width, Math.round((textW + 20) / shrink));
    return { width, height };
  }
  const slant = node.shape === "io" ? 30 : 0;
  return {
    width: Math.max(defaults.width, Math.round(textW + 32 + slant)),
    height: Math.max(defaults.height, Math.round(textH + 24))
  };
}
function layoutDocument(doc) {
  if (isV2(doc)) {
    gridMetaForDoc.delete(doc);
    layoutV2(doc);
    return;
  }
  if (shouldUseGridLayout(doc)) {
    const meta = gridLayout(doc);
    const hasColumnExplosion = getDirective(doc, "layout", "") !== "grid" && [...meta.columns.values()].some((c) => c.level > 1);
    if (!hasColumnExplosion) {
      gridMetaForDoc.set(doc, meta);
      return;
    }
  }
  gridMetaForDoc.delete(doc);
  const direction = getDirection(doc);
  const spacing = parseInt(getDirective(doc, "spacing", "60"), 10);
  const g = new Graph({ compound: true });
  g.setGraph({
    rankdir: direction,
    nodesep: spacing,
    ranksep: spacing + 20,
    marginx: 40,
    marginy: 40
  });
  g.setDefaultEdgeLabel(() => ({}));
  for (const group of doc.groups) {
    g.setNode(group.id, {
      label: group.label,
      clusterLabelPos: "top"
    });
  }
  for (const [id, node] of doc.nodes) {
    const { width, height } = sizeDagreNode(node);
    node.width = width;
    node.height = height;
    g.setNode(id, { width, height, label: node.label });
    if (node.group) {
      g.setParent(id, node.group);
    }
  }
  for (const edge of doc.edges) {
    g.setEdge(edge.from, edge.to, {
      label: edge.label ?? "",
      minlen: 1,
      weight: edge.condition ? 1 : 2
    });
  }
  he(g);
  for (const [id, node] of doc.nodes) {
    const layoutNode = g.node(id);
    if (layoutNode) {
      node.x = layoutNode.x;
      node.y = layoutNode.y;
      node.width = layoutNode.width;
      node.height = layoutNode.height;
    }
  }
  for (const group of doc.groups) {
    const layoutNode = g.node(group.id);
    if (layoutNode) {
      group.x = layoutNode.x;
      group.y = layoutNode.y;
      group.width = layoutNode.width;
      group.height = layoutNode.height;
    }
  }
  for (const edge of doc.edges) {
    const dagreEdge = g.edge(edge.from, edge.to);
    if (dagreEdge?.points) {
      edge.points = dagreEdge.points.map((p) => ({
        x: Math.round(p.x),
        y: Math.round(p.y)
      }));
    }
  }
  if (doc.lanes.length > 0) {
    applySwimlaneLayout(doc, spacing);
  }
}
function applySwimlaneLayout(doc, spacing) {
  const LANE_PAD = 40;
  const LANE_GAP = 8;
  const HEADER_WIDTH = 120;
  const laneNodeWidths = new Map;
  for (const lane of doc.lanes) {
    let maxW = 180;
    for (const nid of lane.children) {
      const node = doc.nodes.get(nid);
      if (node)
        maxW = Math.max(maxW, node.width ?? 180);
    }
    laneNodeWidths.set(lane.id, maxW);
  }
  const laneX = new Map;
  let xCursor = HEADER_WIDTH;
  for (const lane of doc.lanes) {
    const nodeW = laneNodeWidths.get(lane.id) ?? 180;
    const colWidth = nodeW + LANE_PAD * 2;
    laneX.set(lane.id, {
      left: xCursor,
      center: xCursor + colWidth / 2,
      width: colWidth
    });
    xCursor += colWidth + LANE_GAP;
  }
  const yValues = new Set;
  for (const [_, node] of doc.nodes) {
    if (node.y !== undefined)
      yValues.add(Math.round(node.y));
  }
  for (const [_, node] of doc.nodes) {
    if (node.lane) {
      const col = laneX.get(node.lane);
      if (col) {
        node.x = col.center;
      }
    }
  }
  const rankBuckets = new Map;
  for (const [_, node] of doc.nodes) {
    if (!node.lane)
      continue;
    const key = `${node.lane}::${Math.round(node.y ?? 0)}`;
    if (!rankBuckets.has(key))
      rankBuckets.set(key, []);
    rankBuckets.get(key).push(node);
  }
  for (const [_, bucket] of rankBuckets) {
    if (bucket.length <= 1)
      continue;
    const totalH = bucket.reduce((sum, n) => sum + (n.height ?? 44), 0) + (bucket.length - 1) * 20;
    let yOff = (bucket[0].y ?? 0) - totalH / 2 + (bucket[0].height ?? 44) / 2;
    for (const n of bucket) {
      n.y = yOff + (n.height ?? 44) / 2;
      yOff += (n.height ?? 44) + 20;
    }
  }
  let minY = Infinity, maxY = -Infinity;
  for (const [_, node] of doc.nodes) {
    if (node.y === undefined)
      continue;
    const hh = (node.height ?? 44) / 2;
    minY = Math.min(minY, node.y - hh);
    maxY = Math.max(maxY, node.y + hh);
  }
  if (minY === Infinity) {
    minY = 0;
    maxY = 400;
  }
  const topPad = 40;
  const bottomPad = 40;
  for (const lane of doc.lanes) {
    const col = laneX.get(lane.id);
    if (!col)
      continue;
    lane.width = col.width;
    lane.height = maxY - minY + topPad + bottomPad;
    lane.x = col.left + col.width / 2;
    lane.y = minY - topPad + lane.height / 2;
  }
}
// src/render/svg-tree.ts
function el(tag, attrs = {}, ...children) {
  return { tag, attrs, children };
}
function serializeToSVG(root, indent = 0) {
  const pad = "  ".repeat(indent);
  const attrs = Object.entries(root.attrs).map(([k, v]) => `${k}="${escapeAttr(String(v))}"`).join(" ");
  const openTag = attrs ? `<${root.tag} ${attrs}` : `<${root.tag}`;
  if (root.children.length === 0) {
    return `${pad}${openTag}/>`;
  }
  const allText = root.children.every((c) => typeof c === "string");
  if (allText) {
    const textContent = root.children.map((c) => escapeXml(String(c))).join("");
    return `${pad}${openTag}>${textContent}</${root.tag}>`;
  }
  const childLines = root.children.map((child) => {
    if (typeof child === "string") {
      return `${"  ".repeat(indent + 1)}${escapeXml(child)}`;
    }
    return serializeToSVG(child, indent + 1);
  });
  return `${pad}${openTag}>
${childLines.join(`
`)}
${pad}</${root.tag}>`;
}
function escapeAttr(s) {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// src/render/shapes/index.ts
function renderNode(node, theme) {
  const shapeStyle = theme.shapes[node.shape] ?? theme.shapes.process;
  const fill = node.style?.fill ?? shapeStyle.fill;
  const stroke = node.style?.stroke ?? shapeStyle.stroke;
  const textColor = node.style?.text ?? shapeStyle.textColor ?? theme.node.font.color;
  const cx = node.x ?? 0;
  const cy = node.y ?? 0;
  const w = node.width ?? 180;
  const h = node.height ?? 44;
  const shapeEl = renderShapeBackground(node.shape, cx, cy, w, h, fill, stroke, theme);
  const textEl = renderLabel(node.label, cx, cy, w, textColor, theme, node.labelLines);
  return el("g", {
    class: "fs-node",
    "data-node-id": node.id,
    "data-shape": node.shape,
    ...node.line !== undefined ? { "data-line": node.line } : {}
  }, ...theme.node.shadow ? [wrapWithShadow(shapeEl)] : [shapeEl], textEl);
}
function renderShapeBackground(shape, cx, cy, w, h, fill, stroke, theme) {
  const sw = theme.node.strokeWidth;
  const r = theme.node.borderRadius;
  switch (shape) {
    case "start":
    case "end":
      return el("rect", {
        x: cx - w / 2,
        y: cy - h / 2,
        width: w,
        height: h,
        rx: h / 2,
        fill,
        stroke,
        "stroke-width": sw
      });
    case "decision":
      return el("polygon", {
        points: `${cx},${cy - h / 2} ${cx + w / 2},${cy} ${cx},${cy + h / 2} ${cx - w / 2},${cy}`,
        fill,
        stroke,
        "stroke-width": sw
      });
    case "io":
      return el("polygon", {
        points: polygonPointsAttr(ioVertices(cx, cy, w, h)),
        fill,
        stroke,
        "stroke-width": sw
      });
    case "data":
      return el("rect", {
        x: cx - w / 2,
        y: cy - h / 2,
        width: w,
        height: h,
        rx: 4,
        fill,
        stroke,
        "stroke-width": sw
      });
    case "circle": {
      const radius = Math.min(w, h) / 2;
      return el("circle", {
        cx,
        cy,
        r: radius,
        fill,
        stroke,
        "stroke-width": sw
      });
    }
    case "subprocess":
      return el("g", {}, el("rect", {
        x: cx - w / 2,
        y: cy - h / 2,
        width: w,
        height: h,
        rx: r,
        fill,
        stroke,
        "stroke-width": sw
      }), el("line", {
        x1: cx - w / 2 + 8,
        y1: cy - h / 2,
        x2: cx - w / 2 + 8,
        y2: cy + h / 2,
        stroke,
        "stroke-width": 0.8
      }), el("line", {
        x1: cx + w / 2 - 8,
        y1: cy - h / 2,
        x2: cx + w / 2 - 8,
        y2: cy + h / 2,
        stroke,
        "stroke-width": 0.8
      }));
    case "manual":
      return el("polygon", {
        points: polygonPointsAttr(manualVertices(cx, cy, w, h)),
        fill,
        stroke,
        "stroke-width": sw
      });
    case "delay": {
      const x = cx - w / 2;
      const y = cy - h / 2;
      const rr = h / 2;
      const d = `M${x},${y} L${x + w - rr},${y} A${rr},${rr} 0 0 1 ${x + w - rr},${y + h} L${x},${y + h} Z`;
      return el("path", { d, fill, stroke, "stroke-width": sw });
    }
    case "note": {
      const x = cx - w / 2;
      const y = cy - h / 2;
      const fold = 12;
      const d = `M${x},${y} L${x + w - fold},${y} L${x + w},${y + fold} L${x + w},${y + h} L${x},${y + h} Z`;
      return el("g", {}, el("path", { d, fill, stroke, "stroke-width": sw }), el("path", {
        d: `M${x + w - fold},${y} L${x + w - fold},${y + fold} L${x + w},${y + fold}`,
        fill: "none",
        stroke,
        "stroke-width": 0.8
      }));
    }
    case "process":
    default:
      return el("rect", {
        x: cx - w / 2,
        y: cy - h / 2,
        width: w,
        height: h,
        rx: r,
        fill,
        stroke,
        "stroke-width": sw
      });
  }
}
function renderLabel(label, cx, cy, maxWidth, color, theme, presetLines) {
  const font = theme.node.font;
  const charWidth = font.size * 0.58;
  const maxChars = Math.floor((maxWidth - 20) / charWidth);
  if (!presetLines && label.length <= maxChars) {
    return el("text", {
      x: cx,
      y: cy,
      "text-anchor": "middle",
      "dominant-baseline": "central",
      "font-family": font.family,
      "font-size": font.size,
      "font-weight": font.weight,
      fill: color,
      class: "fs-label"
    }, label);
  }
  const lines = presetLines ? [...presetLines] : [];
  if (!presetLines) {
    const words = label.split(" ");
    let current = "";
    for (const word of words) {
      if (current && (current + " " + word).length > maxChars) {
        lines.push(current);
        current = word;
      } else {
        current = current ? current + " " + word : word;
      }
    }
    if (current)
      lines.push(current);
  }
  const lineHeight = font.size * 1.3;
  const totalHeight = lines.length * lineHeight;
  const startY = cy - totalHeight / 2 + lineHeight / 2;
  const tspans = lines.map((line, i) => el("tspan", {
    x: cx,
    dy: i === 0 ? 0 : lineHeight
  }, line));
  return el("text", {
    x: cx,
    y: startY,
    "text-anchor": "middle",
    "dominant-baseline": "central",
    "font-family": font.family,
    "font-size": font.size,
    "font-weight": font.weight,
    fill: color,
    class: "fs-label"
  }, ...tspans);
}
function wrapWithShadow(child) {
  return el("g", { filter: "url(#fs-shadow)" }, child);
}

// src/render/svg.ts
var TITLE_POSITIONS = ["top-left", "top-center", "top-right", "bottom-left", "bottom-right", "none"];
var WATERMARK_LINE_HEIGHT = 16;
var WATERMARK_FONT_SIZE = 11;
var WATERMARK_GAP = 12;
function renderSVG(doc, routes, options) {
  const { theme, padding = 40, watermark } = options;
  const bounds = calculateBounds(doc, routes, padding);
  const title = renderTitle(doc, theme, bounds, padding, resolveTitlePosition(doc, options.titlePosition));
  const wmHeight = watermark ? WATERMARK_GAP + watermark.lines.length * WATERMARK_LINE_HEIGHT : 0;
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY + wmHeight;
  const bgRect = theme.background && theme.background !== "#ffffff" && theme.background !== "transparent" ? el("rect", { x: bounds.minX, y: bounds.minY, width, height, fill: theme.background }) : el("g", {});
  const root = el("svg", {
    xmlns: "http://www.w3.org/2000/svg",
    viewBox: `${bounds.minX} ${bounds.minY} ${width} ${height}`,
    width,
    height,
    class: "fs-diagram"
  }, renderDefs(theme), bgRect, renderLanes(doc, theme), renderGroups(doc, theme, routes), renderEdges(doc, routes, theme), renderNodes(doc, theme), ...title ? [title] : [], watermark ? renderWatermark(watermark, bounds) : el("g", {}));
  return serializeToSVG(root);
}
var TITLE_SIZE = 20;
var SUBTITLE_SIZE = 13;
var META_SIZE = 11;
var TITLE_GAP = 6;
var TITLE_MARGIN = 24;
function resolveTitlePosition(doc, option) {
  const value = (option ?? getDirective(doc, "title-position", "top-left")).toLowerCase().trim();
  return TITLE_POSITIONS.includes(value) ? value : "top-left";
}
function spineX(doc) {
  const dir = getDirective(doc, "direction", "TB").toUpperCase();
  if (doc.lanes.length > 0 || dir !== "TB" && dir !== "BT")
    return;
  const nodes = [...doc.nodes.values()];
  const start = nodes.find((n) => n.shape === "start") ?? nodes[0];
  return start?.x;
}
function textWidth(text, size, weight) {
  let em = 0;
  for (const ch of text) {
    if (" ilI.,:;|!'`".includes(ch))
      em += 0.3;
    else if ("mwMW@".includes(ch))
      em += 0.9;
    else if (ch >= "A" && ch <= "Z")
      em += 0.7;
    else if (ch >= "0" && ch <= "9")
      em += 0.6;
    else
      em += 0.56;
  }
  return em * size * (weight >= 600 ? 1.05 : 1) * 1.04;
}
function renderTitle(doc, theme, bounds, padding, position) {
  const meta = doc.meta ?? {};
  const lines = [];
  const family = theme.node.font.family;
  if (meta.title?.trim()) {
    lines.push({ text: meta.title.trim(), size: TITLE_SIZE, weight: 700, color: theme.node.font.color, cls: "fs-title" });
  }
  if (meta.subtitle?.trim()) {
    lines.push({ text: meta.subtitle.trim(), size: SUBTITLE_SIZE, weight: 500, color: theme.edge.labelFont.color, cls: "fs-subtitle" });
  }
  if (meta.author?.trim()) {
    lines.push({ text: meta.author.trim(), size: META_SIZE, weight: 400, color: theme.edge.labelFont.color, cls: "fs-author" });
  }
  if (position === "none" || lines.length === 0)
    return null;
  const blockHeight = lines.reduce((h, l) => h + l.size, 0) + TITLE_GAP * (lines.length - 1);
  const blockWidth = Math.max(...lines.map((l) => textWidth(l.text, l.size, l.weight)));
  const [vert, horiz] = position === "top-center" ? ["top", "center"] : position.split("-");
  const inner = bounds.maxX - bounds.minX - 2 * padding;
  const extra = Math.max(0, blockWidth - inner);
  if (horiz === "left")
    bounds.maxX += extra;
  else if (horiz === "right")
    bounds.minX -= extra;
  let y;
  if (vert === "top") {
    bounds.minY -= blockHeight + TITLE_MARGIN;
    y = bounds.minY + padding;
  } else {
    y = bounds.maxY - padding + TITLE_MARGIN;
    bounds.maxY += blockHeight + TITLE_MARGIN;
  }
  let x = horiz === "left" ? bounds.minX + padding : horiz === "right" ? bounds.maxX - padding : spineX(doc) ?? (bounds.minX + bounds.maxX) / 2;
  if (horiz === "center") {
    bounds.minX = Math.min(bounds.minX, x - blockWidth / 2 - padding);
    bounds.maxX = Math.max(bounds.maxX, x + blockWidth / 2 + padding);
  }
  const anchor = horiz === "left" ? "start" : horiz === "right" ? "end" : "middle";
  const texts = [];
  for (const l of lines) {
    texts.push(el("text", {
      x,
      y,
      "text-anchor": anchor,
      "dominant-baseline": "hanging",
      "font-family": family,
      "font-size": l.size,
      "font-weight": l.weight,
      fill: l.color,
      class: l.cls
    }, l.text));
    y += l.size + TITLE_GAP;
  }
  return el("g", { class: "fs-title-block", "data-position": position }, ...texts);
}
function renderWatermark(wm, bounds) {
  const opacity = wm.opacity ?? 0.35;
  const cx = (bounds.minX + bounds.maxX) / 2;
  const baseY = bounds.maxY + WATERMARK_GAP;
  const textEls = wm.lines.map((line, i) => el("text", {
    x: cx,
    y: baseY + i * WATERMARK_LINE_HEIGHT,
    "text-anchor": "middle",
    "dominant-baseline": "hanging",
    "font-family": "system-ui, sans-serif",
    "font-size": WATERMARK_FONT_SIZE,
    fill: "#888"
  }, line));
  const group = el("g", {
    class: "fs-watermark",
    opacity,
    ...wm.url ? { cursor: "pointer" } : {}
  }, ...textEls);
  if (wm.url) {
    return el("a", {
      href: wm.url,
      target: "_blank",
      rel: "noopener noreferrer"
    }, group);
  }
  return group;
}
function renderDefs(theme) {
  const arrowSize = theme.edge.arrowSize;
  const markerPath = `M0,0 L${arrowSize},${arrowSize * 0.4} L0,${arrowSize * 0.8} Z`;
  const markers = [];
  const seenColors = new Set;
  function pushMarker(id, color) {
    if (seenColors.has(`${id}|${color}`))
      return;
    seenColors.add(`${id}|${color}`);
    markers.push(el("marker", {
      id,
      markerWidth: arrowSize,
      markerHeight: arrowSize * 0.8,
      refX: arrowSize - 1,
      refY: arrowSize * 0.4,
      orient: "auto"
    }, el("path", { d: markerPath, fill: color, class: "fs-arrow-head" })));
  }
  pushMarker("fs-arrow", theme.edge.stroke);
  const semStrokes = theme.edge.semanticStrokes ?? {};
  for (const cls of ["fs-edge-yes", "fs-edge-no", "fs-edge-retry"]) {
    const color = semStrokes[cls] ?? theme.edge.stroke;
    pushMarker(`fs-arrow-${classSuffix(cls)}`, color);
  }
  return el("defs", {}, ...markers, el("filter", {
    id: "fs-shadow",
    x: "-4%",
    y: "-4%",
    width: "108%",
    height: "112%"
  }, el("feDropShadow", {
    dx: 0,
    dy: 2,
    stdDeviation: 3,
    "flood-color": "#00000018"
  })));
}
function classSuffix(cls) {
  return cls.replace("fs-edge-", "");
}
function renderLanes(doc, theme) {
  if (doc.lanes.length === 0)
    return el("g", {});
  const laneEls = [];
  const headerWidth = theme.lane.headerWidth;
  const font = theme.lane.labelFont;
  const labelColors = theme.lane.labelColors ?? ["#334155", "#854d0e", "#166534", "#5b21b6", "#9f1239"];
  let topY = Infinity, bottomY = -Infinity;
  for (const lane of doc.lanes) {
    if (lane.y === undefined || lane.height === undefined)
      continue;
    const lTop = lane.y - lane.height / 2;
    const lBot = lane.y + lane.height / 2;
    if (lTop < topY)
      topY = lTop;
    if (lBot > bottomY)
      bottomY = lBot;
  }
  if (topY === Infinity)
    return el("g", {});
  const totalHeight = bottomY - topY;
  for (let i = 0;i < doc.lanes.length; i++) {
    const lane = doc.lanes[i];
    if (lane.x === undefined || lane.y === undefined)
      continue;
    const lw = lane.width ?? 260;
    const lh = totalHeight;
    const lx = lane.x - lw / 2;
    const ly = topY;
    const colorIdx = i % theme.lane.fills.length;
    const fill = lane.style?.fill ?? theme.lane.fills[colorIdx];
    const stroke = lane.style?.stroke ?? theme.lane.strokes[colorIdx];
    const headerFill = theme.lane.headerFills[colorIdx];
    const labelColor = labelColors[colorIdx % labelColors.length];
    laneEls.push(el("rect", {
      x: lx - headerWidth,
      y: ly,
      width: lw + headerWidth,
      height: lh,
      rx: 6,
      fill,
      stroke,
      "stroke-width": 1,
      class: "fs-lane-bg"
    }));
    laneEls.push(el("rect", {
      x: lx - headerWidth,
      y: ly,
      width: headerWidth,
      height: lh,
      rx: 6,
      fill: headerFill,
      stroke: "none",
      class: "fs-lane-header"
    }));
    laneEls.push(el("rect", {
      x: lx - headerWidth + headerWidth - 6,
      y: ly,
      width: 6,
      height: lh,
      fill: headerFill,
      stroke: "none"
    }));
    const labelCx = lx - headerWidth / 2;
    const labelCy = ly + lh / 2;
    laneEls.push(el("text", {
      x: labelCx,
      y: labelCy,
      "text-anchor": "middle",
      "dominant-baseline": "central",
      "font-family": font.family,
      "font-size": font.size,
      "font-weight": font.weight,
      "letter-spacing": "1",
      fill: labelColor,
      transform: `rotate(-90, ${labelCx}, ${labelCy})`,
      class: "fs-lane-label"
    }, lane.label));
    if (i < doc.lanes.length - 1) {
      const divX = lx + lw + 4;
      laneEls.push(el("line", {
        x1: divX,
        y1: ly + 4,
        x2: divX,
        y2: ly + lh - 4,
        stroke: theme.lane.dividerStroke,
        "stroke-width": 1,
        "stroke-dasharray": theme.lane.dividerDash,
        class: "fs-lane-divider"
      }));
    }
  }
  return el("g", { class: "fs-lanes", "data-lane-count": doc.lanes.length }, ...laneEls);
}
function groupLabelSpot(label, size, gx, gy, gw, headerHeight, routes) {
  const w = label.length * (size * 0.62 + 1);
  const crossings = [];
  for (const [, r] of routes) {
    const pts = r.waypoints ?? [];
    for (let i = 1;i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (a.x !== b.x)
        continue;
      const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
      if (y1 > gy && y0 < gy + headerHeight && a.x > gx && a.x < gx + gw)
        crossings.push(a.x);
    }
  }
  const pad = 14, gap = 10;
  const clearOf = (x0, x1) => crossings.every((cx) => cx < x0 - gap || cx > x1 + gap);
  const mid = gx + gw / 2;
  if (clearOf(mid - w / 2, mid + w / 2))
    return { x: mid, anchor: "middle", growLeft: 0, growRight: 0 };
  if (clearOf(gx + pad, gx + pad + w))
    return { x: gx + pad, anchor: "start", growLeft: 0, growRight: 0 };
  if (clearOf(gx + gw - pad - w, gx + gw - pad))
    return { x: gx + gw - pad, anchor: "end", growLeft: 0, growRight: 0 };
  const lo = Math.min(...crossings), hi = Math.max(...crossings);
  const roomLeft = lo - gx, roomRight = gx + gw - hi;
  if (roomLeft >= roomRight) {
    const x = lo - gap;
    return { x, anchor: "end", growLeft: Math.max(0, gx + pad - (x - w)), growRight: 0 };
  }
  const x = hi + gap;
  return { x, anchor: "start", growLeft: 0, growRight: Math.max(0, x + w - (gx + gw - pad)) };
}
function renderGroups(doc, theme, routes) {
  if (doc.groups.length === 0)
    return el("g", {});
  const groupEls = doc.groups.map((group, index) => {
    if (group.x === undefined || group.y === undefined)
      return el("g", {});
    let gx = group.x - (group.width ?? 200) / 2;
    const gy = group.y - (group.height ?? 300) / 2;
    let gw = group.width ?? 200;
    const gh = group.height ?? 300;
    const headerHeight = 32;
    const spot = groupLabelSpot(group.label, theme.group.labelFont.size, gx, gy, gw, headerHeight, routes);
    gx -= spot.growLeft;
    gw += spot.growLeft + spot.growRight;
    const colorIdx = index % theme.group.fills.length;
    const fill = group.style?.fill ?? theme.group.fills[colorIdx];
    const stroke = group.style?.stroke ?? theme.group.strokes[colorIdx];
    const headerFill = theme.group.headerFills[colorIdx];
    const font = theme.group.labelFont;
    const labelColors = theme.group.labelColors ?? ["#1e40af", "#166534", "#5b21b6", "#92400e"];
    const labelColor = labelColors[colorIdx % labelColors.length];
    return el("g", {
      class: "fs-group",
      "data-group-id": group.id
    }, el("rect", {
      x: gx,
      y: gy,
      width: gw,
      height: gh,
      rx: 8,
      fill,
      stroke,
      "stroke-width": 1.2
    }), el("rect", {
      x: gx,
      y: gy,
      width: gw,
      height: headerHeight,
      rx: 8,
      fill: headerFill,
      stroke: "none"
    }), el("rect", {
      x: gx,
      y: gy + headerHeight - 8,
      width: gw,
      height: 8,
      fill: headerFill,
      stroke: "none"
    }), el("text", {
      x: spot.x,
      "text-anchor": spot.anchor,
      y: gy + headerHeight / 2 + 2,
      "dominant-baseline": "central",
      "font-family": font.family,
      "font-size": font.size,
      "font-weight": font.weight,
      "text-transform": "uppercase",
      "letter-spacing": "1",
      fill: labelColor,
      class: "fs-group-label"
    }, group.label));
  });
  return el("g", { class: "fs-groups" }, ...groupEls);
}
function renderEdges(doc, routes, theme) {
  const edgeEls = doc.edges.map((edge, i) => {
    const key = edgeId(i, edge);
    const route = routes.get(key);
    if (!route)
      return el("g", {});
    const isDashed = edge.retry === true || edge.label === "try again" || edge.label === "resend";
    const cond = (edge.condition ?? "").toLowerCase();
    const semanticClass = cond === "no" || cond === "false" ? "fs-edge-no" : cond === "yes" || cond === "true" ? "fs-edge-yes" : isDashed ? "fs-edge-retry" : "";
    const semanticStroke = edge.style?.stroke ?? theme.edge.semanticStrokes?.[semanticClass] ?? theme.edge.stroke;
    const edgeGroup = [];
    const markerId = edge.style?.stroke ? "fs-arrow" : semanticClass === "fs-edge-yes" ? "fs-arrow-yes" : semanticClass === "fs-edge-no" ? "fs-arrow-no" : semanticClass === "fs-edge-retry" ? "fs-arrow-retry" : "fs-arrow";
    edgeGroup.push(el("path", {
      d: route.pathData,
      fill: "none",
      stroke: semanticStroke,
      "stroke-width": theme.edge.strokeWidth,
      ...route.noArrow ? {} : { "marker-end": `url(#${markerId})` },
      class: ["fs-edge-path", semanticClass].filter(Boolean).join(" "),
      ...isDashed ? { "stroke-dasharray": "6,3" } : {}
    }));
    const labelText = edge.label ?? edge.condition;
    if (labelText) {
      const lx = route.labelPosition.x;
      const ly = route.labelPosition.y;
      const lblWidth = labelText.length * 7.5 + 12;
      edgeGroup.push(el("rect", {
        x: lx - lblWidth / 2,
        y: ly - 10,
        width: lblWidth,
        height: 20,
        rx: 4,
        fill: theme.background,
        stroke: "none",
        opacity: 1
      }));
      edgeGroup.push(el("text", {
        x: lx,
        y: ly,
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-family": theme.edge.labelFont.family,
        "font-size": theme.edge.labelFont.size,
        "font-weight": edge.condition ? 600 : theme.edge.labelFont.weight,
        fill: edge.condition ? theme.shapes.decision.textColor ?? theme.edge.labelFont.color : theme.edge.labelFont.color,
        "font-style": !edge.condition && edge.label ? "italic" : "normal",
        class: "fs-edge-label"
      }, labelText));
    }
    return el("g", {
      class: "fs-edge",
      "data-from": edge.from,
      "data-to": edge.to
    }, ...edgeGroup);
  });
  return el("g", { class: "fs-edges" }, ...edgeEls);
}
function renderNodes(doc, theme) {
  const nodeEls = [];
  for (const [_, node] of doc.nodes) {
    nodeEls.push(renderNode(node, theme));
  }
  return el("g", { class: "fs-nodes" }, ...nodeEls);
}
function calculateBounds(doc, routes, padding) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [, route] of routes) {
    for (const wp of route.waypoints ?? []) {
      minX = Math.min(minX, wp.x);
      minY = Math.min(minY, wp.y);
      maxX = Math.max(maxX, wp.x);
      maxY = Math.max(maxY, wp.y);
    }
  }
  doc.edges.forEach((edge, i) => {
    const text = edge.label ?? edge.condition;
    const pos = routes.get(edgeId(i, edge))?.labelPosition;
    if (!text || !pos)
      return;
    const hw = (text.length * 7.5 + 12) / 2;
    minX = Math.min(minX, pos.x - hw);
    maxX = Math.max(maxX, pos.x + hw);
    minY = Math.min(minY, pos.y - 10);
    maxY = Math.max(maxY, pos.y + 10);
  });
  for (const [_, node] of doc.nodes) {
    if (node.x === undefined || node.y === undefined)
      continue;
    const hw = (node.width ?? 180) / 2;
    const hh = (node.height ?? 44) / 2;
    minX = Math.min(minX, node.x - hw);
    minY = Math.min(minY, node.y - hh);
    maxX = Math.max(maxX, node.x + hw);
    maxY = Math.max(maxY, node.y + hh);
  }
  for (const group of doc.groups) {
    if (group.x === undefined || group.y === undefined)
      continue;
    const gw = (group.width ?? 200) / 2;
    const gh = (group.height ?? 300) / 2;
    minX = Math.min(minX, group.x - gw);
    minY = Math.min(minY, group.y - gh);
    maxX = Math.max(maxX, group.x + gw);
    maxY = Math.max(maxY, group.y + gh);
  }
  for (const lane of doc.lanes) {
    if (lane.x === undefined || lane.y === undefined)
      continue;
    const lw = (lane.width ?? 260) / 2;
    const lh = (lane.height ?? 400) / 2;
    const headerW = 120;
    minX = Math.min(minX, lane.x - lw - headerW);
    minY = Math.min(minY, lane.y - lh);
    maxX = Math.max(maxX, lane.x + lw);
    maxY = Math.max(maxY, lane.y + lh);
  }
  if (minX === Infinity) {
    minX = 0;
    minY = 0;
    maxX = 400;
    maxY = 300;
  }
  return {
    minX: minX - padding,
    minY: minY - padding,
    maxX: maxX + padding,
    maxY: maxY + padding
  };
}
// src/zip.ts
var CRC_TABLE = new Uint32Array(256);
for (let n = 0;n < 256; n++) {
  let c = n;
  for (let k = 0;k < 8; k++)
    c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(data) {
  let c = 4294967295;
  for (let i = 0;i < data.length; i++)
    c = CRC_TABLE[(c ^ data[i]) & 255] ^ c >>> 8;
  return (c ^ 4294967295) >>> 0;
}
function zipStore(files) {
  const encoder = new TextEncoder;
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name.replace(/\\/g, "/"));
    const crc = crc32(file.data);
    const local = new Uint8Array(30 + name.length + file.data.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 67324752, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 2048, true);
    view.setUint16(8, 0, true);
    view.setUint32(14, crc, true);
    view.setUint32(18, file.data.length, true);
    view.setUint32(22, file.data.length, true);
    view.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(file.data, 30 + name.length);
    locals.push(local);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 33639248, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 2048, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, file.data.length, true);
    cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 101010256, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + end.length);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}
// src/compiler/json-to-flow.ts
function jsonToFlow(graph) {
  validate(graph);
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const outById = new Map(graph.nodes.map((n) => [n.id, []]));
  const inById = new Map(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) {
    outById.get(e.from).push(e);
    inById.get(e.to).push(e);
  }
  const inDeg = new Map(graph.nodes.map((n) => [n.id, inById.get(n.id).length]));
  const queue = graph.nodes.filter((n) => inDeg.get(n.id) === 0).map((n) => n.id);
  const topo = [];
  while (queue.length > 0) {
    const id = queue.shift();
    topo.push(id);
    for (const e of outById.get(id) ?? []) {
      const d = (inDeg.get(e.to) ?? 1) - 1;
      inDeg.set(e.to, d);
      if (d === 0)
        queue.push(e.to);
    }
  }
  const inTopo = new Set(topo);
  for (const n of graph.nodes) {
    if (!inTopo.has(n.id))
      topo.push(n.id);
  }
  const topoIdx = new Map(topo.map((id, i) => [id, i]));
  const isBack = (e) => (topoIdx.get(e.to) ?? 0) <= (topoIdx.get(e.from) ?? 0);
  const fwdEdges = graph.edges.filter((e) => !isBack(e));
  const backEdges = graph.edges.filter((e) => isBack(e));
  const lbl = (id) => sanitizeLabel(nodeById.get(id).label);
  const kw = (shape) => {
    switch (shape) {
      case "start":
        return "#start";
      case "end":
        return "#end";
      case "decision":
        return "#decision";
      case "subprocess":
        return "#subprocess";
      case "io":
        return "#io";
      case "data":
        return "#data";
      case "circle":
        return "#circle";
      case "note":
        return "#note";
      case "manual":
        return "#manual";
      case "delay":
        return "#delay";
      default:
        return "";
    }
  };
  const sanitizeLabel = (label) => label.replace(/\r?\n/g, " ").trim();
  const decl = (id) => {
    const n = nodeById.get(id);
    const k = kw(n.shape);
    const l = sanitizeLabel(n.label);
    return k ? `${k} ${l}` : l;
  };
  const arrowStr = (e, label) => {
    const arr = e.retry ? "~>" : "->";
    const rawLbl = label ?? e.label;
    const lPart = rawLbl ? `: "${sanitizeLabel(rawLbl)}"` : "";
    return `${arr}${lPart}`;
  };
  const edgeKey = (from, to) => `${from}::${to}`;
  const lines = [];
  const declared = new Set;
  const covered = new Set;
  let simPrev = null;
  const markDecl = (id) => declared.add(id);
  const breakChain = (fromId) => {
    const outs = fwdEdges.filter((e) => e.from === fromId);
    if (outs.length === 0) {
      simPrev = null;
      return;
    }
    const e = outs[0];
    const arr = e.retry ? "~>" : "->";
    const lPart = e.label ? `: "${e.label}"` : "";
    if (!declared.has(e.to)) {
      lines.push(decl(e.to));
      markDecl(e.to);
    }
    lines.push(`${lbl(fromId)} ${arr} ${lbl(e.to)}${lPart}`);
    covered.add(edgeKey(fromId, e.to));
    simPrev = null;
  };
  if (graph.title || graph.subtitle) {
    lines.push("---");
    if (graph.title)
      lines.push(`title: ${graph.title}`);
    if (graph.subtitle)
      lines.push(`subtitle: ${graph.subtitle}`);
    lines.push("---");
    lines.push("");
  }
  const dirLines = [];
  if (graph.theme)
    dirLines.push(`@theme ${graph.theme}`);
  if (graph.direction && graph.direction !== "TB")
    dirLines.push(`@direction ${graph.direction}`);
  if (dirLines.length > 0) {
    lines.push(...dirLines, "");
  }
  for (const id of topo) {
    if (declared.has(id))
      continue;
    markDecl(id);
    const node = nodeById.get(id);
    const fwdOuts = fwdEdges.filter((e) => e.from === id);
    if (node.shape === "decision") {
      if (simPrev !== null) {
        const wantedFromPrev = fwdEdges.some((e) => e.from === simPrev && e.to === id);
        if (!wantedFromPrev)
          breakChain(simPrev);
        else
          covered.add(edgeKey(simPrev, id));
      }
      lines.push(decl(id));
      for (const e of fwdOuts) {
        const cond = e.condition ? `'${e.condition}' ` : "";
        lines.push(`  -> ${cond}${lbl(e.to)}`);
        covered.add(edgeKey(e.from, e.to));
        markDecl(e.to);
      }
      simPrev = null;
      continue;
    }
    if (simPrev !== null) {
      const wantedFromPrev = node.shape !== "start" && fwdEdges.some((e) => e.from === simPrev && e.to === id);
      if (wantedFromPrev) {
        covered.add(edgeKey(simPrev, id));
      } else if (node.shape !== "start") {
        breakChain(simPrev);
      }
    }
    lines.push(decl(id));
    simPrev = node.shape === "start" ? id : node.shape === "end" ? null : id;
  }
  const explicit = [
    ...fwdEdges.filter((e) => !covered.has(edgeKey(e.from, e.to))),
    ...backEdges
  ];
  if (explicit.length > 0) {
    lines.push("");
    for (const e of explicit) {
      const arr = e.retry ? "~>" : "->";
      const cond = e.condition ? `'${e.condition}' ` : "";
      const lPart = e.label ? `: "${sanitizeLabel(e.label)}"` : "";
      lines.push(`${lbl(e.from)} ${arr} ${cond}${lbl(e.to)}${lPart}`);
    }
  }
  return lines.join(`
`).replace(/\n{3,}/g, `

`).trimEnd() + `
`;
}
function validate(graph) {
  if (!graph.nodes || graph.nodes.length === 0) {
    throw new Error("jsonToFlow: graph must have at least one node");
  }
  const ids = new Set;
  for (const n of graph.nodes) {
    if (!n.id)
      throw new Error(`jsonToFlow: node missing id: ${JSON.stringify(n)}`);
    if (!n.label)
      throw new Error(`jsonToFlow: node "${n.id}" missing label`);
    if (ids.has(n.id))
      throw new Error(`jsonToFlow: duplicate node id "${n.id}"`);
    ids.add(n.id);
  }
  for (const e of graph.edges ?? []) {
    if (!ids.has(e.from))
      throw new Error(`jsonToFlow: edge references unknown node "${e.from}"`);
    if (!ids.has(e.to))
      throw new Error(`jsonToFlow: edge references unknown node "${e.to}"`);
  }
  const hasStart = graph.nodes.some((n) => n.shape === "start") || graph.edges.every((e) => graph.nodes.some((n) => n.id === e.to)) === false;
  if (!hasStart) {}
}
// src/themes/clean.ts
var cleanTheme = {
  name: "clean",
  background: "#ffffff",
  node: {
    fill: "#ffffff",
    stroke: "#d0d0d6",
    strokeWidth: 1.2,
    borderRadius: 6,
    shadow: true,
    font: { family: "'Inter', system-ui, sans-serif", size: 13, color: "#28251D", weight: 500 }
  },
  edge: {
    stroke: "#5a5a62",
    strokeWidth: 1.5,
    arrowSize: 10,
    labelFont: { family: "'Inter', system-ui, sans-serif", size: 11, color: "#6a6a72", weight: 500 },
    semanticStrokes: {
      "fs-edge-yes": "#2e7d32",
      "fs-edge-no": "#c62828",
      "fs-edge-retry": "#7e57c2"
    }
  },
  shapes: {
    start: { fill: "#d4edda", stroke: "#4caf50", textColor: "#2e7d32" },
    end: { fill: "#eceff1", stroke: "#78909c", textColor: "#37474f" },
    decision: { fill: "#fff8e1", stroke: "#f9a825", textColor: "#e65100" },
    process: { fill: "#ffffff", stroke: "#d0d0d6" },
    subprocess: { fill: "#f5f5f5", stroke: "#9e9e9e" },
    io: { fill: "#e3f2fd", stroke: "#42a5f5", textColor: "#1565c0" },
    data: { fill: "#e8eaf6", stroke: "#5c6bc0", textColor: "#283593" },
    circle: { fill: "#f3e5f5", stroke: "#ab47bc", textColor: "#6a1b9a" },
    note: { fill: "#fffde7", stroke: "#fdd835", textColor: "#f57f17" },
    manual: { fill: "#fce4ec", stroke: "#ef5350", textColor: "#c62828" },
    delay: { fill: "#f3e5f5", stroke: "#9c27b0", textColor: "#6a1b9a" }
  },
  group: {
    fills: ["#eff6ff", "#f0fdf4", "#faf5ff", "#fef3c7"],
    strokes: ["#93c5fd", "#86efac", "#c4b5fd", "#fcd34d"],
    headerFills: ["#dbeafe", "#dcfce7", "#ede9fe", "#fef08a"],
    labelFont: { family: "'Inter', system-ui, sans-serif", size: 12, color: "#1e40af", weight: 700 }
  },
  lane: {
    fills: ["#f8fafc", "#fefce8", "#f0fdf4", "#faf5ff", "#fff1f2"],
    strokes: ["#cbd5e1", "#fde047", "#86efac", "#c4b5fd", "#fda4af"],
    headerFills: ["#e2e8f0", "#fef08a", "#bbf7d0", "#ddd6fe", "#fecdd3"],
    headerWidth: 120,
    dividerStroke: "#cbd5e1",
    dividerDash: "4,3",
    labelFont: { family: "'Inter', system-ui, sans-serif", size: 12, color: "#334155", weight: 700 }
  }
};
// src/themes/clean-dark.ts
var cleanDarkTheme = {
  name: "clean-dark",
  background: "#1a1a2e",
  node: {
    fill: "#252538",
    stroke: "#484870",
    strokeWidth: 1.2,
    borderRadius: 6,
    shadow: true,
    font: { family: "'Inter', system-ui, sans-serif", size: 13, color: "#e8e6ff", weight: 500 }
  },
  edge: {
    stroke: "#8080a8",
    strokeWidth: 1.5,
    arrowSize: 10,
    labelFont: { family: "'Inter', system-ui, sans-serif", size: 11, color: "#a0a0c8", weight: 500 },
    semanticStrokes: {
      "fs-edge-yes": "#4caf50",
      "fs-edge-no": "#ef5350",
      "fs-edge-retry": "#9c84e8"
    }
  },
  shapes: {
    start: { fill: "#1b2e1b", stroke: "#4caf50", textColor: "#7dd87d" },
    end: { fill: "#1e2428", stroke: "#78909c", textColor: "#b0bec5" },
    decision: { fill: "#2b2410", stroke: "#c49b2b", textColor: "#f4d76a" },
    process: { fill: "#252538", stroke: "#484870", textColor: "#e8e6ff" },
    subprocess: { fill: "#2a2a42", stroke: "#6666a0" },
    io: { fill: "#102030", stroke: "#42a5f5", textColor: "#90caf9" },
    data: { fill: "#18183a", stroke: "#5c6bc0", textColor: "#9fa8da" },
    circle: { fill: "#28102e", stroke: "#ab47bc", textColor: "#ce93d8" },
    note: { fill: "#2a2600", stroke: "#fdd835", textColor: "#fff176" },
    manual: { fill: "#2c1515", stroke: "#ef5350", textColor: "#ef9a9a" },
    delay: { fill: "#26103a", stroke: "#9c27b0", textColor: "#ce93d8" }
  },
  group: {
    fills: ["#1a2040", "#142216", "#1e1432", "#2c2410"],
    strokes: ["#3060a0", "#306040", "#6040a0", "#908020"],
    headerFills: ["#1e2850", "#182a1a", "#22183a", "#342c12"],
    labelFont: { family: "'Inter', system-ui, sans-serif", size: 12, color: "#7eb3f0", weight: 700 },
    labelColors: ["#93c5fd", "#86efac", "#c4b5fd", "#fcd34d"]
  },
  lane: {
    fills: ["#1a1e24", "#241e14", "#162216", "#1e1430", "#24161a"],
    strokes: ["#3a4a60", "#5c4820", "#285040", "#3a2060", "#5c2030"],
    headerFills: ["#1e2530", "#2e2212", "#182a16", "#221630", "#2a181e"],
    headerWidth: 120,
    dividerStroke: "#3a3a50",
    dividerDash: "4,3",
    labelFont: { family: "'Inter', system-ui, sans-serif", size: 12, color: "#a0b0c0", weight: 700 },
    labelColors: ["#cbd5e1", "#fcd34d", "#86efac", "#c4b5fd", "#fda4af"]
  }
};
// src/themes/indigo.ts
var INK = "#3730a3";
var FONT = "'Inter', system-ui, sans-serif";
var shape = { fill: "#ffffff", stroke: INK, textColor: INK };
var indigoTheme = {
  name: "indigo",
  background: "#ffffff",
  node: {
    fill: "#ffffff",
    stroke: INK,
    strokeWidth: 1.4,
    borderRadius: 6,
    shadow: false,
    font: { family: FONT, size: 13, color: INK, weight: 500 }
  },
  edge: {
    stroke: INK,
    strokeWidth: 1.5,
    arrowSize: 10,
    labelFont: { family: FONT, size: 11, color: INK, weight: 500 },
    semanticStrokes: { "fs-edge-yes": INK, "fs-edge-no": INK, "fs-edge-retry": INK }
  },
  shapes: {
    start: shape,
    end: shape,
    decision: shape,
    process: shape,
    subprocess: shape,
    io: shape,
    data: shape,
    circle: shape,
    note: shape,
    manual: shape,
    delay: shape
  },
  group: {
    fills: ["#f7f7ff"],
    strokes: ["#a5b4fc"],
    headerFills: ["#e0e7ff"],
    labelFont: { family: FONT, size: 12, color: INK, weight: 700 },
    labelColors: [INK]
  },
  lane: {
    fills: ["#ffffff", "#f7f7ff"],
    strokes: ["#c7d2fe", "#c7d2fe"],
    headerFills: ["#eef2ff", "#e0e7ff"],
    headerWidth: 120,
    dividerStroke: "#c7d2fe",
    dividerDash: "4,3",
    labelFont: { family: FONT, size: 12, color: INK, weight: 700 },
    labelColors: [INK]
  }
};
// src/themes/mono.ts
var INK2 = "#1f1f1f";
var FONT2 = "'Inter', system-ui, sans-serif";
var shape2 = { fill: "#ffffff", stroke: INK2, textColor: INK2 };
var monoTheme = {
  name: "mono",
  background: "#ffffff",
  node: {
    fill: "#ffffff",
    stroke: INK2,
    strokeWidth: 1.4,
    borderRadius: 6,
    shadow: false,
    font: { family: FONT2, size: 13, color: INK2, weight: 500 }
  },
  edge: {
    stroke: INK2,
    strokeWidth: 1.5,
    arrowSize: 10,
    labelFont: { family: FONT2, size: 11, color: "#4a4a4a", weight: 500 },
    semanticStrokes: { "fs-edge-yes": INK2, "fs-edge-no": INK2, "fs-edge-retry": INK2 }
  },
  shapes: {
    start: { fill: "#f2f2f2", stroke: INK2, textColor: INK2 },
    end: { fill: "#f2f2f2", stroke: INK2, textColor: INK2 },
    decision: shape2,
    process: shape2,
    subprocess: shape2,
    io: shape2,
    data: shape2,
    circle: shape2,
    note: { fill: "#fafafa", stroke: "#6b6b6b", textColor: INK2 },
    manual: shape2,
    delay: shape2
  },
  group: {
    fills: ["#fafafa"],
    strokes: ["#9e9e9e"],
    headerFills: ["#ececec"],
    labelFont: { family: FONT2, size: 12, color: INK2, weight: 700 },
    labelColors: [INK2]
  },
  lane: {
    fills: ["#ffffff", "#f6f6f6"],
    strokes: ["#bdbdbd", "#bdbdbd"],
    headerFills: ["#eeeeee", "#e4e4e4"],
    headerWidth: 120,
    dividerStroke: "#bdbdbd",
    dividerDash: "4,3",
    labelFont: { family: FONT2, size: 12, color: INK2, weight: 700 },
    labelColors: [INK2]
  }
};
// src/themes/blueprint.ts
var BG = "#0d2a4a";
var LINE = "#9cc6f2";
var TEXT = "#e6f1ff";
var FONT3 = "'Inter', system-ui, sans-serif";
var shape3 = { fill: "#11365e", stroke: LINE, textColor: TEXT };
var blueprintTheme = {
  name: "blueprint",
  background: BG,
  node: {
    fill: "#11365e",
    stroke: LINE,
    strokeWidth: 1.3,
    borderRadius: 4,
    shadow: false,
    font: { family: FONT3, size: 13, color: TEXT, weight: 500 }
  },
  edge: {
    stroke: LINE,
    strokeWidth: 1.5,
    arrowSize: 10,
    labelFont: { family: FONT3, size: 11, color: "#b9d6f5", weight: 500 },
    semanticStrokes: { "fs-edge-yes": "#86e0ad", "fs-edge-no": "#ff9e9e", "fs-edge-retry": "#c3b5ff" }
  },
  shapes: {
    start: shape3,
    end: shape3,
    process: shape3,
    subprocess: shape3,
    io: shape3,
    data: shape3,
    circle: shape3,
    manual: shape3,
    delay: shape3,
    decision: { fill: "#11365e", stroke: LINE, textColor: "#ffe08a" },
    note: { fill: "#163f6b", stroke: "#6f9fd1", textColor: TEXT }
  },
  group: {
    fills: ["#103258"],
    strokes: ["#4f86c0"],
    headerFills: ["#174172"],
    labelFont: { family: FONT3, size: 12, color: TEXT, weight: 700 },
    labelColors: [TEXT]
  },
  lane: {
    fills: ["#0f2f53", "#11365e"],
    strokes: ["#3d6fa3", "#3d6fa3"],
    headerFills: ["#143c68", "#174172"],
    headerWidth: 120,
    dividerStroke: "#3d6fa3",
    dividerDash: "4,3",
    labelFont: { family: FONT3, size: 12, color: TEXT, weight: 700 },
    labelColors: [TEXT]
  }
};
// src/themes/index.ts
var registry = {
  clean: cleanTheme,
  "clean-dark": cleanDarkTheme,
  indigo: indigoTheme,
  mono: monoTheme,
  blueprint: blueprintTheme
};
function resolveTheme(name) {
  return registry[name.toLowerCase().trim()] ?? cleanTheme;
}
function listThemes() {
  return Object.keys(registry);
}
// src/language/analyze.ts
function analyze(source) {
  try {
    const { doc, occurrences, aliases } = parseDetailed(source);
    return { doc, occurrences, aliases };
  } catch (err) {
    const e = err;
    const line = err instanceof ParseError ? err.line : 1;
    const col = err instanceof ParseError ? err.col : 1;
    return { doc: null, occurrences: [], aliases: [], error: { message: e.message, line, col } };
  }
}
function contains(r, line, col) {
  return r.line === line && col >= r.startCol && col <= r.endCol;
}
function symbolAt(index, line, col) {
  if (!index.doc)
    return null;
  for (const a of index.aliases) {
    if (contains(a, line, col))
      return { kind: "alias", name: a.name, nodeId: a.nodeId, occurrence: a };
  }
  for (const o of index.occurrences) {
    if (contains(o, line, col)) {
      const node = index.doc.nodes.get(o.nodeId);
      if (node)
        return { kind: "node", nodeId: o.nodeId, label: node.label, occurrence: o };
    }
  }
  return null;
}
function occurrencesOf(index, symbol) {
  const list = symbol.kind === "node" ? index.occurrences.filter((o) => o.nodeId === symbol.nodeId) : index.aliases.filter((a) => a.name === symbol.name);
  return dedupeRanges(list);
}
function definitionOf(index, symbol) {
  const all = symbol.kind === "node" ? index.occurrences.filter((o) => o.nodeId === symbol.nodeId) : index.aliases.filter((a) => a.name === symbol.name);
  return all.find((o) => o.kind === "definition") ?? all[0] ?? symbol.occurrence;
}
function nodeOccurrences(index, nodeId) {
  return index.occurrences.filter((o) => o.nodeId === nodeId);
}
function dedupeRanges(list) {
  const seen = new Set;
  const out = [];
  for (const r of list) {
    const k = `${r.line}:${r.startCol}:${r.endCol}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push(r);
    }
  }
  return out.sort((a, b) => a.line - b.line || a.startCol - b.startCol);
}
function lineOf(source, line) {
  return source.split(`
`)[line - 1] ?? "";
}
function textAt(source, r) {
  return lineOf(source, r.line).slice(r.startCol - 1, r.endCol - 1);
}
function linkedRanges(source, index, line, col) {
  const sym = symbolAt(index, line, col);
  if (!sym || sym.kind !== "node")
    return null;
  const ranges = occurrencesOf(index, sym).filter((r) => textAt(source, r) === sym.label);
  if (ranges.length < 2)
    return null;
  if (!ranges.some((r) => contains(r, line, col)))
    return null;
  return ranges;
}
// src/language/rename.ts
function needsQuotes(name) {
  return /[,:{}"#']|->|~>|(^|\s)(@|\/\/)/.test(name);
}
function applyEdits(source, edits) {
  const lines = source.split(`
`);
  const sorted = [...edits].sort((a, b) => b.range.line - a.range.line || b.range.startCol - a.range.startCol);
  for (const e of sorted) {
    const i = e.range.line - 1;
    const l = lines[i] ?? "";
    lines[i] = l.slice(0, e.range.startCol - 1) + e.text + l.slice(e.range.endCol - 1);
  }
  return lines.join(`
`);
}
function startsPlainLine(source, r) {
  const l = lineOf(source, r.line);
  return l.slice(0, r.startCol - 1).trim() === "";
}
function edgeSignatures(doc, labelOf) {
  return doc.edges.map((e) => [labelOf(e.from), labelOf(e.to), e.condition ?? "", e.label ?? "", e.retry ? "r" : ""].join("\x01")).sort();
}
function renameAt(source, index, line, col, newName) {
  if (!index.doc)
    return { ok: false, error: "Fix the parse error first, then rename." };
  const sym = symbolAt(index, line, col);
  if (!sym)
    return { ok: false, error: "Put the cursor on a shape name or an @id to rename it." };
  if (sym.kind === "alias")
    return renameAlias(index, sym.name, newName);
  return renameNode(source, index, sym.nodeId, newName);
}
function renameNode(source, index, nodeId, rawName) {
  const doc = index.doc;
  if (!doc)
    return { ok: false, error: "Fix the parse error first, then rename." };
  const node = doc.nodes.get(nodeId);
  if (!node)
    return { ok: false, error: "Unknown shape." };
  const newName = rawName.trim();
  if (!newName)
    return { ok: false, error: "A shape name cannot be empty." };
  if (/[\r\n]/.test(newName))
    return { ok: false, error: "A shape name must fit on one line." };
  if (newName.includes('"'))
    return { ok: false, error: "Double quotes are not supported in shape names yet." };
  if (newName === node.label)
    return { ok: true, edits: [] };
  const occs = nodeOccurrences(index, nodeId);
  if (occs.length === 0) {
    return { ok: false, error: `"${node.label}" is not spelled out in the text (it is a default or @id label), so there is nothing to rename.` };
  }
  const quote = needsQuotes(newName);
  const edits = [];
  for (const o of occsDeduped(index, nodeId)) {
    if (o.quoted) {
      edits.push({ range: o, text: newName });
    } else if (quote) {
      if (startsPlainLine(source, o)) {
        return {
          ok: false,
          error: `"${newName}" needs quotes, and line ${o.line} starts with this name unquoted, where quotes are not allowed. ` + `Avoid , : { } @ # ' -> ~> // in the name, or start that line with #process "${newName}".`
        };
      }
      edits.push({ range: o, text: `"${newName}"` });
    } else {
      edits.push({ range: o, text: newName });
    }
  }
  let mergesWith;
  for (const other of doc.nodes.values()) {
    if (other.id !== nodeId && other.label === newName) {
      const first = nodeOccurrences(index, other.id)[0];
      mergesWith = { label: other.label, line: first?.line ?? other.line ?? 0 };
    }
  }
  const after = analyze(applyEdits(source, edits));
  if (!after.doc)
    return { ok: false, error: `The renamed text would not parse: ${after.error?.message}` };
  const oldLabel = (id) => id === nodeId ? newName : doc.nodes.get(id)?.label ?? id;
  const newLabel = (id) => after.doc.nodes.get(id)?.label ?? id;
  const before = edgeSignatures(doc, oldLabel);
  const now = edgeSignatures(after.doc, newLabel);
  const same = mergesWith ? sameSet(before, now) : before.length === now.length && before.every((s, i) => s === now[i]);
  const expectedNodes = doc.nodes.size - (mergesWith ? 1 : 0);
  if (!same || after.doc.nodes.size !== expectedNodes) {
    const hint = newName.length <= 10 && !quote ? ` A short name before a colon reads as a branch condition; try a longer name, or quote the condition ('${newName}').` : "";
    return { ok: false, error: `Renaming to "${newName}" would change the diagram's arrows.${hint}` };
  }
  return { ok: true, edits, mergesWith };
}
function occsDeduped(index, nodeId) {
  const seen = new Set;
  return nodeOccurrences(index, nodeId).filter((o) => {
    const k = `${o.line}:${o.startCol}`;
    if (seen.has(k))
      return false;
    seen.add(k);
    return true;
  });
}
function sameSet(a, b) {
  const sa = new Set(a), sb = new Set(b);
  if (sa.size !== sb.size)
    return false;
  for (const x of sa)
    if (!sb.has(x))
      return false;
  return true;
}
function renameAlias(index, oldName, rawName) {
  const newName = rawName.trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9_-]+$/.test(newName)) {
    return { ok: false, error: "An @id may contain only letters, digits, _ and -." };
  }
  if (DIRECTIVE_KEYS.has(newName))
    return { ok: false, error: `@${newName} is a directive name.` };
  if (newName === oldName)
    return { ok: true, edits: [] };
  if (index.aliases.some((a) => a.name === newName))
    return { ok: false, error: `@${newName} is already used.` };
  const sym = index.aliases.find((a) => a.name === oldName);
  if (!sym)
    return { ok: false, error: `Unknown @${oldName}.` };
  const edits = occurrencesOf(index, { kind: "alias", name: oldName, occurrence: sym }).map((r) => ({ range: r, text: "@" + newName }));
  return { ok: true, edits };
}
// src/language/complete.ts
var TITLE_KEYS = ["title", "subtitle", "author"];
function frontmatterLines(lines) {
  let i = 0;
  while (i < lines.length && lines[i].trim() === "")
    i++;
  if (i >= lines.length || lines[i].trim() !== "---")
    return null;
  for (let j = i + 1;j < lines.length; j++)
    if (lines[j].trim() === "---")
      return { open: i + 1, close: j + 1 };
  return null;
}
function titleBlockPlan(source) {
  const lines = source.split(`
`);
  const fm = frontmatterLines(lines);
  const placeholder = { title: "Title", subtitle: "Subtitle", author: "Author" };
  if (!fm) {
    const body = TITLE_KEYS.map((k, i) => `${k}: \${${i + 1}:${placeholder[k]}}`).join(`
`);
    return { line: 1, col: 1, snippet: `---
${body}
---
` };
  }
  const have = new Set(lines.slice(fm.open, fm.close - 1).map((l) => l.split(":")[0].trim().toLowerCase()));
  const missing = TITLE_KEYS.filter((k) => !have.has(k));
  if (!missing.length)
    return null;
  const body = missing.map((k, i) => `${k}: \${${i + 1}:${placeholder[k]}}`).join(`
`);
  return { line: fm.open + 1, col: 1, snippet: body + `
` };
}
var DIRECTIVE_VALUES = {
  direction: ["TB", "LR", "BT", "RL"],
  layout: ["grid", "dagre"],
  routing: ["orthogonal", "bezier", "polyline"],
  connections: ["implicit", "explicit"],
  "line-jumps": ["on", "off"],
  "title-position": [...TITLE_POSITIONS]
};
var NODE_SHAPES = [...SHAPE_KEYWORDS];
function inFrontmatter(lines, line) {
  let open = false;
  let seen = 0;
  for (let i = 0;i < line - 1; i++) {
    if (lines[i].trim() === "---") {
      seen++;
      open = seen === 1;
      if (seen === 2)
        return false;
    }
  }
  return open;
}
function completionContext(source, line, col) {
  const lines = source.split(`
`);
  const prefix = (lines[line - 1] ?? "").slice(0, col - 1);
  let m;
  if (inFrontmatter(lines, line)) {
    if (m = prefix.match(/^(\s*)([a-zA-Z]*)$/))
      return { kind: "frontmatter-key", startCol: m[1].length + 1 };
    return null;
  }
  if (line === 1 && /^-{1,3}$/.test(prefix) && !frontmatterLines(lines.slice(1))) {
    return { kind: "title-snippet", startCol: 1 };
  }
  if (/^\s*\/\//.test(prefix) || /\s\/\/.*$/.test(prefix))
    return null;
  if ((m = prefix.match(/^(\s*)([a-zA-Z]{3,5})$/)) && "title".startsWith(m[2].toLowerCase())) {
    return { kind: "line-start", startCol: m[1].length + 1, titleSnippet: true };
  }
  if (m = prefix.match(/^(\s*)@([\w-]*)$/)) {
    return { kind: "directive", startCol: m[1].length + 1 };
  }
  if ((m = prefix.match(/^\s*@([\w-]+)\s+(\S*)$/)) && DIRECTIVE_KEYS.has(m[1])) {
    return { kind: "directive-value", key: m[1], startCol: col - m[2].length };
  }
  if (/\{[^}]*$/.test(prefix))
    return null;
  if (m = prefix.match(/(^\s*|(?:->|~>)\s*(?:'[^']*'\s*|[^\s:,'"]{1,10}\s*:\s*)?)#([a-zA-Z]*)$/)) {
    return { kind: "shape-keyword", startCol: col - m[2].length - 1 };
  }
  if (m = prefix.match(/(?:->|~>)\s*(?:'[^']*'\s*|[^\s:,'"]{1,10}\s*:\s*)?@([\w-]*)$/)) {
    return { kind: "alias", startCol: col - m[1].length - 1 };
  }
  if (/->|~>/.test(prefix) && (m = prefix.match(/(?:->|~>|,)\s*((?:'[^']*'\s*|[^\s:,'"#@]{1,10}\s*:\s*)?)(#[a-zA-Z]+\s+)?("?)((?:[^,:{}"@#]|[^\s,:{}"@#]@)*)$/))) {
    const typed = m[4].replace(/^\s+/, "");
    return {
      kind: "node-name",
      startCol: col - typed.length,
      conditionAllowed: !m[1] && !m[2] && !m[3],
      quoted: m[3] === '"'
    };
  }
  if (m = prefix.match(/^(\s*)(?![\-~'/])((?:[^,:{}"@#]|[^\s,:{}"@#]@)+)?$/)) {
    return { kind: "line-start", startCol: m[1].length + 1 };
  }
  return null;
}
function completionCandidates(source, index, line, col, ctx) {
  switch (ctx.kind) {
    case "title-snippet":
      return titleSnippet(source);
    case "frontmatter-key": {
      const lines = source.split(`
`);
      const fm = frontmatterLines(lines);
      const have = new Set(fm ? lines.slice(fm.open, fm.close - 1).filter((_, i) => fm.open + 1 + i !== line).map((l) => l.split(":")[0].trim().toLowerCase()) : []);
      return TITLE_KEYS.filter((k) => !have.has(k)).map((k, i) => ({ label: k, insertText: `${k}: `, kind: "directive", rank: i }));
    }
    case "directive":
      return [...DIRECTIVE_KEYS].map((k, i) => ({ label: "@" + k, kind: "directive", rank: i }));
    case "directive-value": {
      const values = ctx.key === "theme" ? listThemes() : DIRECTIVE_VALUES[ctx.key ?? ""] ?? [];
      return values.map((v, i) => ({ label: v, kind: "value", rank: i }));
    }
    case "shape-keyword":
      return NODE_SHAPES.map((k, i) => ({ label: "#" + k, kind: "keyword", rank: i }));
    case "alias": {
      const seen = new Set;
      const out = [];
      for (const a of index.aliases) {
        if (a.kind !== "definition" || seen.has(a.name))
          continue;
        seen.add(a.name);
        const label = a.nodeId ? index.doc?.nodes.get(a.nodeId)?.label : undefined;
        out.push({ label: "@" + a.name, detail: label, kind: "alias", rank: 0 });
      }
      return out;
    }
    case "node-name":
    case "line-start": {
      const out = nodeCandidates(index, line, col, ctx);
      if (ctx.kind === "node-name" && ctx.conditionAllowed) {
        out.push(...conditionCandidates(index));
      }
      if (ctx.kind === "line-start" || ctx.conditionAllowed) {
        out.push(...NODE_SHAPES.map((k, i) => ({ label: "#" + k, kind: "keyword", rank: 2000 + i })));
      }
      if (ctx.titleSnippet)
        out.unshift(...titleSnippet(source));
      return out;
    }
  }
}
function titleSnippet(source) {
  const plan = titleBlockPlan(source);
  return plan ? [{
    label: "Title",
    insertText: "",
    detail: "title, subtitle and author block",
    kind: "snippet",
    rank: -1,
    titleBlock: plan
  }] : [];
}
function nodeCandidates(index, line, col, ctx) {
  const doc = index.doc;
  if (!doc)
    return [];
  const out = [];
  for (const node of doc.nodes.values()) {
    const occs = index.occurrences.filter((o) => o.nodeId === node.id);
    const elsewhere = occs.filter((o) => !(o.line === line && o.startCol <= col && o.endCol >= ctx.startCol));
    if (occs.length > 0 && elsewhere.length === 0)
      continue;
    const nearest = elsewhere.filter((o) => o.line !== line).reduce((d, o) => Math.min(d, Math.abs(o.line - line)), Infinity);
    const insertText = needsQuotes(node.label) && !ctx.quoted && ctx.kind === "node-name" ? `"${node.label}"` : undefined;
    out.push({
      label: node.label,
      insertText,
      detail: `${node.shape}${elsewhere[0] ? ` · line ${elsewhere[0].line}` : ""}`,
      kind: "node",
      rank: Number.isFinite(nearest) ? nearest : 1000
    });
  }
  return out;
}
function conditionCandidates(index) {
  const byKey = new Map;
  for (const e of index.doc?.edges ?? []) {
    if (e.condition && !byKey.has(e.condition.toLowerCase()))
      byKey.set(e.condition.toLowerCase(), e.condition);
  }
  for (const c of ["yes", "no"])
    if (!byKey.has(c))
      byKey.set(c, c);
  return [...byKey.values()].map((c, i) => ({
    label: `'${c}'`,
    insertText: `'${c}' `,
    detail: "branch condition",
    kind: "condition",
    rank: 1500 + i
  }));
}
// src/language/diagnostics.ts
function norm(s) {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max)
    return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1;i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1;j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max)
      return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
function nearDuplicate(a, b) {
  if (a === b)
    return false;
  const na = norm(a), nb = norm(b);
  if (na === nb)
    return true;
  return Math.min(na.length, nb.length) >= 8 && editDistance(na, nb, 2) <= 2;
}
function diagnose(index) {
  const doc = index.doc;
  if (!doc)
    return [];
  const out = [];
  const nodes = [...doc.nodes.values()];
  const count = new Map(nodes.map((n) => [n.id, nodeOccurrences(index, n.id).length]));
  for (let i = 0;i < nodes.length; i++) {
    for (let j = i + 1;j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      if (!nearDuplicate(a.label, b.label))
        continue;
      const [minor, major] = (count.get(a.id) ?? 0) > (count.get(b.id) ?? 0) ? [b, a] : [a, b];
      const majorLine = nodeOccurrences(index, major.id)[0]?.line;
      for (const o of nodeOccurrences(index, minor.id)) {
        const text = o.quoted || !needsQuotes(major.label) ? major.label : null;
        out.push({
          range: o,
          severity: "warning",
          message: `"${minor.label}" is a different shape from "${major.label}"${majorLine ? ` (line ${majorLine})` : ""}. Labels must match exactly to connect.`,
          fix: text ? { title: `Change to "${major.label}"`, text } : undefined
        });
      }
    }
  }
  const incoming = new Set(doc.edges.map((e) => e.to));
  const firstId = nodes[0]?.id;
  for (const n of nodes) {
    if (n.shape === "start" || n.shape === "note" || n.id === firstId || incoming.has(n.id))
      continue;
    const def = nodeOccurrences(index, n.id)[0];
    if (!def)
      continue;
    out.push({ range: def, severity: "info", message: `No arrow leads to "${n.label}".` });
  }
  return out;
}
function describeNode(index, nodeId) {
  const node = index.doc?.nodes.get(nodeId);
  if (!node)
    return null;
  const inn = index.doc.edges.filter((e) => e.to === nodeId).length;
  const outn = index.doc.edges.filter((e) => e.from === nodeId).length;
  const spelled = nodeOccurrences(index, nodeId).length;
  return `**${node.label}** · #${node.shape}

${inn} in · ${outn} out · named ${spelled}×`;
}
// src/language/directives.ts
var isDirective = (t, key) => t.type === "DIRECTIVE" && t.value.split(" ")[0] === key;
function directiveValue(source, key) {
  const t = tokenize(source).find((t) => isDirective(t, key));
  return t ? t.value.slice(key.length).trim() || null : null;
}
function hasLanes(source) {
  return tokenize(source).some((t) => t.type === "SHAPE_KEYWORD" && t.value === "lane");
}
function setDirective(source, key, value) {
  const eol = source.includes(`\r
`) ? `\r
` : `
`;
  const lines = source.split(/\r?\n/);
  const tokens = tokenize(source);
  const found = tokens.filter((t) => isDirective(t, key));
  if (value === null) {
    const drop = new Set(found.map((t) => t.line - 1));
    return lines.filter((_, i) => !drop.has(i)).join(eol);
  }
  if (found.length) {
    const { line, col } = found[0];
    lines[line - 1] = lines[line - 1].slice(0, col - 1) + `@${key} ${value}`;
    return lines.join(eol);
  }
  const header = new Set(["DIRECTIVE", "FRONTMATTER_DELIM", "FRONTMATTER_LINE", "NEWLINE", "INDENT", "COMMENT"]);
  let after = 0;
  for (const t of tokens) {
    if (!header.has(t.type))
      break;
    if (t.type === "DIRECTIVE" || t.type === "FRONTMATTER_DELIM")
      after = t.line;
  }
  lines.splice(after, 0, `@${key} ${value}`);
  return lines.join(eol);
}
// src/index.ts
function render(source, options = {}) {
  const doc = parse(source);
  if (options.engine) {
    doc.directives = doc.directives.filter((d) => d.key !== "engine");
    doc.directives.push({ key: "engine", value: options.engine });
  }
  layoutDocument(doc);
  const routes = routeEdges(doc);
  const theme = options.theme ?? resolveTheme(getDirective(doc, "theme", "clean"));
  return renderSVG(doc, routes, {
    theme,
    padding: options.padding ?? 40,
    watermark: options.watermark,
    titlePosition: options.titlePosition
  });
}
export {
  TITLE_POSITIONS,
  analyze,
  applyEdits,
  blueprintTheme,
  cleanDarkTheme,
  cleanTheme,
  completionCandidates,
  completionContext,
  definitionOf,
  describeNode,
  diagnose,
  directiveValue,
  hasLanes,
  indigoTheme,
  jsonToFlow,
  layoutDocument as layout,
  linkedRanges,
  listThemes,
  monoTheme,
  needsQuotes,
  occurrencesOf,
  parse,
  parseDetailed,
  renameAt,
  render,
  renderSVG,
  resolveTheme,
  routeEdges as route,
  setDirective,
  symbolAt,
  textAt,
  zipStore
};
