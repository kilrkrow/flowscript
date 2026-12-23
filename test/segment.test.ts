import { expect, test, describe } from 'bun:test';
import { segmentDocument } from '../server/segment.js';
import { htmlToText } from '../server/extract.js';

const VISITOR = `
Check the badge at the door and record the visitor's name in the log before issuing a temporary pass.
`.trim();

const INCIDENT = `
Call security, keep people away from the area, and write down what happened before the end of the shift.
`.trim();

describe('segmentDocument', () => {
  test('splits a manual on the repeated heading level', () => {
    const text = [
      '# Security manual',
      '',
      'Front desk.',
      '',
      '## Visitor access',
      '',
      VISITOR,
      '',
      '## Incident reporting',
      '',
      INCIDENT,
      '',
    ].join('\n');

    const segments = segmentDocument(text);
    expect(segments.map(s => s.title)).toEqual(['Visitor access', 'Incident reporting']);
    expect(segments.every(s => s.suggested)).toBe(true);
    expect(segments.every(s => s.confidence === 0.9)).toBe(true);
    expect(segments[0].start).toBe(0);
    expect(text.slice(segments[0].start, segments[0].end)).toContain('## Visitor access');
    expect(text.slice(segments[1].start, segments[1].end)).toContain('## Incident reporting');
    expect(segments[0].end).toBe(segments[1].start);
    expect(segments[1].end).toBe(text.length);
  });

  test('leaves the table of contents and revision history unticked', () => {
    const text = [
      '# Table of contents',
      '',
      'Visitor access',
      'Incident reporting',
      '',
      '# Visitor access',
      '',
      VISITOR,
      '',
      '# Revision history',
      '',
      '2026-01-01 Initial issue, approved by the site lead and filed with the quality binder.',
      '',
      '# Incident reporting',
      '',
      INCIDENT,
    ].join('\n');

    const segments = segmentDocument(text);
    const byTitle = Object.fromEntries(segments.map(s => [s.title, s.suggested]));
    expect(byTitle['Table of contents']).toBe(false);
    expect(byTitle['Revision history']).toBe(false);
    expect(byTitle['Visitor access']).toBe(true);
    expect(byTitle['Incident reporting']).toBe(true);
  });

  test('splits plain SOP numbers and keeps CRLF offsets', () => {
    const text = [
      'SOP-12 Visitor access',
      VISITOR,
      '',
      'SOP-13 Incident reporting',
      INCIDENT,
    ].join('\r\n');

    const segments = segmentDocument(text);
    expect(segments.map(s => s.title)).toEqual([
      'SOP-12 Visitor access',
      'SOP-13 Incident reporting',
    ]);
    expect(segments[0].confidence).toBe(0.8);
    expect(text.slice(segments[0].start, segments[0].end)).toContain('SOP-12');
    expect(text.slice(segments[1].start, segments[1].end)).toStartWith('SOP-13');
    expect(text.slice(segments[0].start, segments[0].end)).not.toContain('SOP-13');
  });

  test('splits a repeated Purpose skeleton and does not split a single one', () => {
    const two = [
      'Visitor access',
      'Purpose',
      'Let known visitors in.',
      'Procedure',
      VISITOR,
      '',
      'Incident reporting',
      'Purpose',
      'Record anything that goes wrong.',
      'Procedure',
      INCIDENT,
    ].join('\n');

    expect(segmentDocument(two).map(s => s.title)).toEqual([
      'Visitor access',
      'Incident reporting',
    ]);
    expect(segmentDocument(two)[0].confidence).toBe(0.65);

    const one = ['Visitor access', 'Purpose', 'Let known visitors in.', 'Procedure', VISITOR].join('\n');
    const solo = segmentDocument(one);
    expect(solo).toHaveLength(1);
    expect(solo[0].title).toBe('Visitor access');
    expect(solo[0].confidence).toBe(0.85);
  });

  test('marks a long document with no repeated structure as unsure', () => {
    const text = 'word '.repeat(900);
    const segments = segmentDocument(text);
    expect(segments).toHaveLength(1);
    expect(segments[0].confidence).toBe(0.35);
    expect(segments[0].suggested).toBe(true);
  });

  test('uses caller-supplied headings when the text has none', () => {
    const text = `Visitor access\n${VISITOR}\n\nIncident reporting\n${INCIDENT}\n`;
    const second = text.indexOf('Incident reporting');
    const segments = segmentDocument(text, [
      { level: 1, title: 'Visitor access', start: 0 },
      { level: 1, title: 'Incident reporting', start: second },
    ]);
    expect(segments.map(s => s.title)).toEqual(['Visitor access', 'Incident reporting']);
    expect(segments[1].start).toBe(second);
  });

  test('returns nothing for an empty document', () => {
    expect(segmentDocument('')).toEqual([]);
    expect(segmentDocument('   \n')).toEqual([]);
  });
});

describe('htmlToText', () => {
  test('keeps h1–h3 as markdown headings the segmenter can see', () => {
    const html = [
      '<h1>Security manual</h1>',
      '<p>Front desk.</p>',
      '<h2>Visitor access</h2>',
      `<p>${VISITOR}</p>`,
      '<h2>Incident reporting</h2>',
      `<p>${INCIDENT}</p>`,
      '<nav><h2>Skip me</h2></nav>',
    ].join('');

    const text = htmlToText(html);
    expect(text).toContain('# Security manual');
    expect(text).toContain('## Visitor access');
    expect(text).toContain('## Incident reporting');
    expect(text).not.toContain('Skip me');

    expect(segmentDocument(text).map(s => s.title)).toEqual([
      'Visitor access',
      'Incident reporting',
    ]);
  });
});
