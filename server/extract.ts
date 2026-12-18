/**
 * Text extraction from various document formats.
 * Returns plain text suitable for LLM processing.
 */

// ── URL ──────────────────────────────────────────────────────────────────────

export async function extractFromUrl(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'FlowScript/1.0 (diagram generator)' },
  });
  if (!res.ok) throw new Error(`Failed to fetch URL: ${res.status} ${res.statusText}`);

  const contentType = res.headers.get('content-type') ?? '';

  if (contentType.includes('pdf')) {
    const buf = await res.arrayBuffer();
    return extractFromPdf(Buffer.from(buf));
  }

  if (contentType.includes('text/plain') || contentType.includes('text/markdown')) {
    return res.text();
  }

  // HTML — keep h1–h3 as markdown headings, drop the rest of the tags
  const html = await res.text();
  return htmlToText(html);
}

// ── File buffer ───────────────────────────────────────────────────────────────

export async function extractFromFile(
  filename: string,
  buffer: Buffer,
): Promise<string> {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';

  switch (ext) {
    case 'pdf':  return extractFromPdf(buffer);
    case 'docx': return extractFromDocx(buffer);
    case 'rtf':  return stripRtf(buffer.toString('utf-8'));
    case 'txt':
    case 'md':
    case 'markdown':
    default:     return buffer.toString('utf-8');
  }
}

// ── Format handlers ───────────────────────────────────────────────────────────

async function extractFromPdf(buffer: Buffer): Promise<string> {
  const { extractText } = await import('unpdf');
  const uint8 = new Uint8Array(buffer);
  const { text } = await extractText(uint8, { mergePages: true });
  return (Array.isArray(text) ? text.join('\n') : text).trim();
}

async function extractFromDocx(buffer: Buffer): Promise<string> {
  const mammoth = await import('mammoth');
  // HTML keeps h1–h3, which htmlToText turns into markdown headings so the
  // segmenter can see procedure boundaries. Raw text drops them.
  const result = await mammoth.convertToHtml({ buffer });
  return htmlToText(result.value);
}

export function stripRtf(rtf: string): string {
  return rtf
    .replace(/\{[^{}]*\}/g, '')         // remove groups
    .replace(/\\[a-z]+[-]?\d* ?/g, ' ') // remove control words
    .replace(/\\/g, '')                  // remove remaining backslashes
    .replace(/\s+/g, ' ')
    .trim();
}

/** HTML (or mammoth's docx HTML) → text, with h1–h3 kept as `#` headings. */
export function htmlToText(html: string): string {
  return stripHtml(html);
}

function promoteHeadings(html: string): string {
  return html.replace(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level: string, inner: string) => {
    const title = decodeEntities(inner.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (!title) return '\n';
    return `\n${'#'.repeat(Number(level))} ${title}\n`;
  });
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#\d+;/g, ' ');
}

function stripHtml(html: string): string {
  // Remove script and style blocks entirely
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[\s\S]*?<\/nav>/gi, '')
    .replace(/<header[\s\S]*?<\/header>/gi, '')
    .replace(/<footer[\s\S]*?<\/footer>/gi, '');

  text = promoteHeadings(text);

  // Convert block elements to newlines. h1–h3 are already markdown.
  text = text.replace(/<\/?(p|div|h[1-6]|li|tr|br)[^>]*>/gi, '\n');

  // Strip remaining tags
  text = text.replace(/<[^>]+>/g, '');

  text = decodeEntities(text);

  // Collapse whitespace
  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
