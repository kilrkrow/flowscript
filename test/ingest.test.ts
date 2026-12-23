import { expect, test, describe, afterEach } from 'bun:test';
import { jsonToFlow } from '../src/compiler/json-to-flow.js';
import { render } from '../src/index.js';
import {
  detectDocument,
  detectFromText,
  exportZip,
  generateProcedures,
  mapPool,
  sopLimit,
  sopLimitJson,
  stubGraph,
} from '../server/ingest.js';
import { parseProcedureRanges } from '../server/llm.js';
import { zipStore } from '../server/zip.js';

const VISITOR = 'Check the badge at the door and record the visitor name in the log before issuing a temporary pass for the day.';
const INCIDENT = 'Call security, keep people clear of the area, and write down what happened before the shift ends.';

const MANUAL = [
  '# Visitor access',
  '',
  VISITOR,
  '',
  '# Incident reporting',
  '',
  INCIDENT,
  '',
].join('\n');

const savedEnv = {
  max: process.env.MAX_SOPS_PER_REQUEST,
  pub: process.env.FLOW_PUBLIC,
};

afterEach(() => {
  if (savedEnv.max === undefined) delete process.env.MAX_SOPS_PER_REQUEST;
  else process.env.MAX_SOPS_PER_REQUEST = savedEnv.max;
  if (savedEnv.pub === undefined) delete process.env.FLOW_PUBLIC;
  else process.env.FLOW_PUBLIC = savedEnv.pub;
});

describe('sopLimit', () => {
  test('no limit self-hosted, 5 public, env override wins', () => {
    delete process.env.MAX_SOPS_PER_REQUEST;
    delete process.env.FLOW_PUBLIC;
    expect(sopLimit()).toBe(Infinity);
    expect(sopLimitJson()).toBeNull();
    process.env.FLOW_PUBLIC = '1';
    expect(sopLimit()).toBe(5);
    expect(sopLimitJson()).toBe(5);
    process.env.MAX_SOPS_PER_REQUEST = '4';
    expect(sopLimit()).toBe(4);
  });
});

describe('detect', () => {
  test('two headed procedures keep their text and come back ticked', () => {
    const found = detectFromText(MANUAL);
    expect(found.map(s => s.title)).toEqual(['Visitor access', 'Incident reporting']);
    expect(found.every(s => s.suggested)).toBe(true);
    expect(found[0].text).toContain(VISITOR);
    expect(found[1].text).toContain(INCIDENT);
    expect(found[0].text).not.toContain('Incident reporting');
  });

  test('an unsure document uses the locator, and keeps the heuristic if it throws', async () => {
    const text = Array.from({ length: 40 }, (_, i) => `paragraph ${i} ${'word '.repeat(30)}`).join('\n');
    let calls = 0;
    const located = await detectDocument(text, async () => {
      calls++;
      return [
        { title: 'First procedure', startLine: 1, endLine: 20 },
        { title: 'Second procedure', startLine: 21, endLine: 40 },
      ];
    });
    expect(calls).toBe(1);
    expect(located.map(s => s.title)).toEqual(['First procedure', 'Second procedure']);
    expect(located[1].text).toContain('paragraph 21');

    const kept = await detectDocument(text, async () => {
      throw new Error('model down');
    });
    expect(kept).toHaveLength(1);
    expect(kept[0].confidence).toBeLessThan(0.5);
  });

  test('a confident split does not call the locator', async () => {
    let calls = 0;
    const found = await detectDocument(MANUAL, async () => {
      calls++;
      return [];
    });
    expect(calls).toBe(0);
    expect(found).toHaveLength(2);
  });
});

describe('parseProcedureRanges', () => {
  test('accepts a fenced array or a procedures object', () => {
    expect(parseProcedureRanges('```json\n[{"title":"A","startLine":1,"endLine":4}]\n```')).toEqual([
      { title: 'A', startLine: 1, endLine: 4 },
    ]);
    expect(parseProcedureRanges('{"procedures":[{"title":"B","startLine":5,"endLine":9}]}')).toEqual([
      { title: 'B', startLine: 5, endLine: 9 },
    ]);
  });
});

describe('generateProcedures', () => {
  test('uses the checklist title and keeps going when one procedure fails', async () => {
    const results = await generateProcedures(
      [
        { id: 's1', title: 'Visitor access', text: VISITOR },
        { id: 's2', title: 'Broken', text: 'nope' },
      ],
      async (text) => {
        if (text === 'nope') throw new Error('model refused');
        return stubGraph('ignored', text);
      },
      flow => render(flow),
      10,
    );
    expect(results[0].flow).toContain('title: Visitor access');
    expect(results[0].svg).toContain('<svg');
    expect(results[1].error).toBe('model refused');
    expect(results[1].flow).toBeUndefined();
  });

  test('refuses a batch over the cap', async () => {
    await expect(generateProcedures(
      [1, 2, 3].map(n => ({ id: `s${n}`, title: `P${n}`, text: VISITOR })),
      async text => stubGraph('P', text),
      flow => render(flow),
      2,
    )).rejects.toThrow(/allows 2/);
  });

  test('runs at most 3 model calls at once', async () => {
    let current = 0;
    let max = 0;
    await mapPool([1, 2, 3, 4, 5], 3, async () => {
      current++;
      max = Math.max(max, current);
      await new Promise(resolve => setTimeout(resolve, 15));
      current--;
    });
    expect(max).toBe(3);
  });
});

describe('exportZip', () => {
  test('packs a .flow and an .svg for each procedure', () => {
    const flow = jsonToFlow(stubGraph('Visitor access', VISITOR));
    const bytes = exportZip([{ title: 'Visitor access', flow }], flowText => render(flowText));
    const blob = new TextDecoder().decode(bytes);
    expect(blob).toContain('Visitor-access.flow');
    expect(blob).toContain('Visitor-access.svg');
    expect(blob).toContain('title: Visitor access');
    expect(blob).toContain('<svg');
    expect(zipStore([])[0]).toBe(0x50);
  });
});
