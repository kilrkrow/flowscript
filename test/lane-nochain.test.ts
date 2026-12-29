import { describe, test, expect } from 'bun:test';
import { parse } from '../src/index';

const body = `  #start Describe the idea
  #decision Scope ok?
    -> yes: Approve
    -> no: Give feedback
`;

describe('#lane nochain (#58)', () => {
  test('default lanes still chain consecutive lines', () => {
    const doc = parse(`#lane Owner\n${body}`);
    const a = [...doc.nodes.values()].find(n => n.label === 'Describe the idea')!;
    const d = [...doc.nodes.values()].find(n => n.label === 'Scope ok?')!;
    expect(doc.edges.some(e => e.from === a.id && e.to === d.id)).toBe(true);
  });

  for (const header of ['#lane Owner nochain', '#lane "Owner" nochain']) {
    test(`${header} suppresses implicit chaining and keeps the label`, () => {
      const doc = parse(`${header}\n${body}`);
      const a = [...doc.nodes.values()].find(n => n.label === 'Describe the idea')!;
      const d = [...doc.nodes.values()].find(n => n.label === 'Scope ok?')!;
      expect(doc.edges.some(e => e.from === a.id && e.to === d.id)).toBe(false);
      expect(doc.lanes[0].label).toBe('Owner');
      expect(doc.lanes[0].children).toContain(a.id);
      expect(doc.edges.length).toBe(2); // only the explicit yes/no branches
    });
  }
});
