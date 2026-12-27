/**
 * An email address in an unquoted label is label text. `@` starts an @id
 * only at the beginning of a name or after whitespace.
 */

import { describe, it, expect } from 'bun:test';
import { parse } from '../src/index.js';
import { analyze } from '../src/language/analyze.js';
import { renameAt, applyEdits, needsQuotes } from '../src/language/rename.js';
import { completionContext } from '../src/language/complete.js';

const labels = (src: string) => [...parse(src).nodes.values()].map(n => n.label);
const edges = (src: string) => {
  const doc = parse(src);
  const label = (id: string) => doc.nodes.get(id)?.label;
  return doc.edges.map(e => [label(e.from), e.condition ?? '', label(e.to)]);
};

describe('email address in an unquoted label', () => {
  it('stays one box on a plain line, a #shape line and after an arrow', () => {
    expect(labels('Mail bob@fda.hhs.gov or phone')).toEqual(['Mail bob@fda.hhs.gov or phone']);
    expect(labels('#note bob@fda.hhs.gov')).toEqual(['bob@fda.hhs.gov']);
    expect(edges("#decision Known?\n  -> 'no' Forward (a.b+c@fda.hhs.gov or phone)"))
      .toEqual([['Known?', 'no', 'Forward (a.b+c@fda.hhs.gov or phone)']]);
  });

  it('is the same box when the label is repeated as a source', () => {
    expect(edges('Start -> Mail bob@fda.hhs.gov\nMail bob@fda.hhs.gov -> Done')).toEqual([
      ['Start', '', 'Mail bob@fda.hhs.gov'],
      ['Mail bob@fda.hhs.gov', '', 'Done'],
    ]);
  });

  it('a directive word after the @ is not a directive', () => {
    const doc = parse('Mail bob@theme.com');
    expect([...doc.nodes.values()].map(n => n.label)).toEqual(['Mail bob@theme.com']);
  });

  it('@id still works at a line start, after an arrow without a space, and after a condition', () => {
    const src = '@po #process Mail bob@fda.hhs.gov\n#decision OK? ->@po\nOK? -> yes:@po\n@po -> Done';
    expect(labels(src)).toEqual(['Mail bob@fda.hhs.gov', 'OK?', 'Done']);
    expect(edges(src)).toContainEqual(['OK?', 'yes', 'Mail bob@fda.hhs.gov']);
    expect(edges(src)).toContainEqual(['Mail bob@fda.hhs.gov', '', 'Done']);
  });
});

describe('editor language features with an email address', () => {
  it('only a name with a leading or space-separated @ needs quotes', () => {
    expect(needsQuotes('Mail bob@fda.hhs.gov')).toBe(false);
    expect(needsQuotes('@po')).toBe(true);
    expect(needsQuotes('meet @ noon')).toBe(true);
  });

  it('renames to and from a name with an email address', () => {
    const rename = (src: string, name: string) => {
      const r = renameAt(src, analyze(src), 1, 2, name);
      if (!r.ok) throw new Error(r.error);
      return applyEdits(src, r.edits);
    };
    const plain = 'Notify -> Done\nStart -> Notify';
    const email = 'Mail bob@fda.gov -> Done\nStart -> Mail bob@fda.gov';
    expect(rename(plain, 'Mail bob@fda.gov')).toBe(email);
    expect(rename(email, 'Notify')).toBe(plain);
  });

  it('completes shape names after an email address, and aliases after an arrow', () => {
    const at = (line: string) => completionContext(line, 1, line.length + 1);
    expect(at('Start -> Mail bob@fd')).toMatchObject({ kind: 'node-name', startCol: 10 });
    expect(at('b@fd')).toMatchObject({ kind: 'line-start', startCol: 1 });
    expect(at('Start -> @p')).toMatchObject({ kind: 'alias', startCol: 10 });
    expect(at('Start ->@p')).toMatchObject({ kind: 'alias' });
    expect(at('Start @p')).toBeNull();
  });
});
