import { describe, expect, it } from 'bun:test';
import { directiveValue, hasLanes, setDirective } from '../src/language/directives.js';
import { parse } from '../src/parser/parser.js';
import { getDirection, getDirective } from '../src/parser/ast.js';

describe('directiveValue', () => {
  it('reads the first one, like the parser', () => {
    const src = '@theme indigo\n@theme mono\nA -> B';
    expect(directiveValue(src, 'theme')).toBe('indigo');
    expect(getDirective(parse(src), 'theme', '')).toBe('indigo');
  });
  it('is null when missing, empty, commented out or in the --- block', () => {
    for (const src of ['A -> B', '@theme\nA -> B', '// @theme mono\nA -> B', '---\n@theme mono\n---\nA -> B']) {
      expect(directiveValue(src, 'theme')).toBeNull();
    }
  });
  it('does not mistake @title-position or an @id for the key', () => {
    expect(directiveValue('@title-position none\n@themes A', 'theme')).toBeNull();
  });
});

describe('setDirective', () => {
  it('replaces the value in place and leaves the rest alone', () => {
    expect(setDirective('// hi\n  @theme  clean \n\nA -> B\n', 'theme', 'mono')).toBe('// hi\n  @theme mono\n\nA -> B\n');
  });
  it('adds after the other directives at the top', () => {
    expect(setDirective('---\ntitle: T\n---\n\n@theme mono\n\nA -> B', 'direction', 'LR'))
      .toBe('---\ntitle: T\n---\n\n@theme mono\n@direction LR\n\nA -> B');
  });
  it('adds after the --- block when there are no directives', () => {
    const out = setDirective('---\ntitle: T\n---\nA -> B', 'direction', 'LR');
    expect(out).toBe('---\ntitle: T\n---\n@direction LR\nA -> B');
    expect(parse(out).meta.title).toBe('T');
    expect(getDirection(parse(out))).toBe('LR');
  });
  it('adds on line 1 otherwise, also in an empty file', () => {
    expect(setDirective('A -> B', 'direction', 'LR')).toBe('@direction LR\nA -> B');
    expect(setDirective('', 'theme', 'mono')).toBe('@theme mono\n');
  });
  it('null removes every one of them, and adding then removing gives the file back', () => {
    expect(setDirective('@theme a\nA -> B\n@theme b', 'theme', null)).toBe('A -> B');
    const src = '---\ntitle: T\n---\n\n#start A\n';
    expect(setDirective(setDirective(src, 'theme', 'mono'), 'theme', null)).toBe(src);
  });
  it('keeps Windows line endings', () => {
    expect(setDirective('@theme a\r\nA -> B\r\n', 'direction', 'LR')).toBe('@theme a\r\n@direction LR\r\nA -> B\r\n');
  });
});

it('hasLanes finds #lane but not the word in a label or comment', () => {
  expect(hasLanes('#lane Ops\n  A -> B')).toBe(true);
  expect(hasLanes('// #lane Ops\nBus lane -> B')).toBe(false);
});
