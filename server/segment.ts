/**
 * Split an extracted document into procedure segments.
 *
 * Free heading heuristic only. A confidence below 0.5 means the boundaries
 * are a guess and the caller should ask the LLM for start/end lines.
 * TOC, revision history, and tiny fragments come back with suggested: false
 * so the checklist can show them unticked.
 */

export interface HeadingMark {
  level: number;
  title: string;
  /** Char offset of the heading line in `text`. */
  start: number;
}

export interface Segment {
  id: string;
  title: string;
  start: number;
  end: number;
  chars: number;
  /** 0–1. Below 0.5: ask the model where the procedures are. */
  confidence: number;
  suggested: boolean;
}

interface Line {
  start: number;
  text: string;
}

interface Cut {
  start: number;
  end?: number;
  title: string;
}

const TINY = 100;
/** A single block this long, with no repeated structure, is probably several procedures. */
const UNSURE_CHARS = 4_000;

const HEADING_RE = /^(#{1,3})[ \t]+(\S.*?)\s*$/;
const SOP_RE = /^(?:SOP|WI|PROC)[\s\-:#]*\d+\b[:\s\-]*(.*)$/i;
const SOP_WORDS_RE = /^standard operating procedure\b[:\s\-]*(.*)$/i;
const PURPOSE_RE = /^(?:\d+[\.\)]\s*)?purpose\b/i;
const SECTION_RE = /^(?:\d+[\.\)]\s*)?(purpose|scope|procedure|responsibilities|definitions|references|materials|overview)\b/i;
const UNTICK_RE = /^(?:table of contents|contents|toc)$|revision history|document history|version history|amendment record|change log|changelog|document control/i;

export function segmentDocument(text: string, headings?: HeadingMark[]): Segment[] {
  const body = text ?? '';
  if (!body.trim()) return [];

  const lines = splitLines(body);
  const found = headings?.length
    ? headings.filter(h => h.level >= 1 && h.level <= 3).slice().sort((a, b) => a.start - b.start)
    : scanHeadings(lines);

  const headed = cutsAtLevel(found);
  if (headed.length >= 2) return finish(body, headed, 0.9);

  const sop = sopCuts(lines);
  if (sop.length >= 2) return finish(body, sop, 0.8);

  const skeleton = skeletonCuts(lines);
  if (skeleton.length >= 2) return finish(body, skeleton, 0.65);

  const confidence = body.trim().length >= UNSURE_CHARS ? 0.35 : 0.85;
  return finish(body, [{ start: 0, title: titleFrom(body) }], confidence);
}

function finish(text: string, cuts: Cut[], confidence: number): Segment[] {
  return piecesFrom(text, cuts).map((piece, i) => {
    const end = piece.end ?? text.length;
    const slice = text.slice(piece.start, end);
    const title = piece.title.trim() || `Procedure ${i + 1}`;
    return {
      id: `s${i + 1}`,
      title,
      start: piece.start,
      end,
      chars: end - piece.start,
      confidence,
      suggested: !UNTICK_RE.test(title) && slice.trim().length >= TINY,
    };
  });
}

/** Turn boundary offsets into non-overlapping slices. A short preamble is absorbed into the first slice. */
function piecesFrom(text: string, cuts: Cut[]): Cut[] {
  const ordered = cuts
    .filter(c => c.start >= 0 && c.start < text.length)
    .sort((a, b) => a.start - b.start);
  if (ordered.length === 0) return [{ start: 0, end: text.length, title: titleFrom(text) }];

  const marks: Cut[] = [];
  const first = ordered[0];
  if (first.start > 0 && text.slice(0, first.start).trim().length >= TINY) {
    marks.push({ start: 0, title: titleFrom(text.slice(0, first.start)) });
  } else {
    first.start = 0;
  }
  marks.push(...ordered);

  return marks.flatMap((piece, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].start : text.length;
    return end > piece.start ? [{ start: piece.start, end, title: piece.title }] : [];
  });
}

function cutsAtLevel(headings: HeadingMark[]): Cut[] {
  for (const level of [1, 2, 3]) {
    const at = headings.filter(h => h.level === level);
    if (at.length >= 2) return at.map(h => ({ start: h.start, title: h.title.trim() }));
  }
  return [];
}

function scanHeadings(lines: Line[]): HeadingMark[] {
  const marks: HeadingMark[] = [];
  for (const line of lines) {
    const m = HEADING_RE.exec(line.text);
    if (!m) continue;
    marks.push({ level: m[1].length, title: m[2].trim(), start: line.start });
  }
  return marks;
}

function sopCuts(lines: Line[]): Cut[] {
  const cuts: Cut[] = [];
  for (const line of lines) {
    const raw = line.text.trim();
    const m = SOP_RE.exec(raw) ?? SOP_WORDS_RE.exec(raw);
    if (!m) continue;
    cuts.push({ start: line.start, title: raw });
  }
  return cuts;
}

function skeletonCuts(lines: Line[]): Cut[] {
  const cuts: Cut[] = [];
  for (let i = 0; i < lines.length; i++) {
    const title = lines[i].text.trim();
    if (!isTitleLine(title)) continue;
    // Purpose has to open this block. A later procedure's Purpose does not count.
    let j = i + 1;
    while (j < lines.length && !lines[j].text.trim()) j++;
    if (j < lines.length && PURPOSE_RE.test(lines[j].text.trim())) {
      cuts.push({ start: lines[i].start, title });
    }
  }
  return cuts;
}

function isTitleLine(s: string): boolean {
  if (s.length < 3 || s.length > 80) return false;
  if (HEADING_RE.test(s) || SECTION_RE.test(s) || /^\d+[\.\)]\s/.test(s)) return false;
  return true;
}

function titleFrom(block: string): string {
  const line = block.split(/\r?\n/).map(l => l.trim()).find(Boolean) ?? '';
  const cleaned = line.replace(/^#{1,3}[ \t]+/, '').trim();
  if (!cleaned) return 'Procedure';
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
}

function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let i = 0;
  while (i < text.length) {
    const nl = text.indexOf('\n', i);
    const end = nl === -1 ? text.length : nl + 1;
    let bodyEnd = nl === -1 ? text.length : nl;
    if (bodyEnd > i && text[bodyEnd - 1] === '\r') bodyEnd--;
    lines.push({ start: i, text: text.slice(i, bodyEnd) });
    if (nl === -1) break;
    i = end;
  }
  return lines;
}
