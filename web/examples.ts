/**
 * No-key demo for the hosted generator. The sample document's procedures come
 * with prebuilt graphs in the shape the extract prompt returns, so a visitor
 * without a model key still sees real diagrams. The page labels them as
 * examples; nothing here calls a model.
 */

import type { JsonGraph } from '../src/compiler/json-to-flow.js';

interface Example {
  title: string;
  body: string;
  graph: JsonGraph;
}

const EXAMPLES: Example[] = [
  {
    title: 'Visitor access',
    body: [
      '1. Greet the visitor at the front desk and ask for photo ID.',
      '2. Check the visitor list for a booking under their name.',
      '3. If there is no booking, call the host. If the host does not confirm, decline entry politely and log the attempt.',
      '4. Record the visitor in the log and issue a temporary badge.',
      '5. Walk the visitor to the host.',
    ].join('\n'),
    graph: {
      nodes: [
        { id: 'n1', label: 'Visitor arrives', shape: 'start' },
        { id: 'n2', label: 'Ask for photo ID', shape: 'process' },
        { id: 'n3', label: 'Booking on visitor list?', shape: 'decision' },
        { id: 'n4', label: 'Call the host', shape: 'process' },
        { id: 'n5', label: 'Host confirms?', shape: 'decision' },
        { id: 'n6', label: 'Decline entry and log attempt', shape: 'process' },
        { id: 'n7', label: 'Record visitor in log', shape: 'io' },
        { id: 'n8', label: 'Issue temporary badge', shape: 'process' },
        { id: 'n9', label: 'Walk visitor to host', shape: 'process' },
        { id: 'n10', label: 'Visitor admitted', shape: 'end' },
        { id: 'n11', label: 'Entry declined', shape: 'end' },
      ],
      edges: [
        { from: 'n1', to: 'n2' },
        { from: 'n2', to: 'n3' },
        { from: 'n3', to: 'n7', condition: 'yes' },
        { from: 'n3', to: 'n4', condition: 'no' },
        { from: 'n4', to: 'n5' },
        { from: 'n5', to: 'n7', condition: 'yes' },
        { from: 'n5', to: 'n6', condition: 'no' },
        { from: 'n6', to: 'n11' },
        { from: 'n7', to: 'n8' },
        { from: 'n8', to: 'n9' },
        { from: 'n9', to: 'n10' },
      ],
    },
  },
  {
    title: 'Incident reporting',
    body: [
      '1. Make the area safe and keep people clear.',
      '2. If anyone is hurt, call emergency services first.',
      '3. Notify the security supervisor.',
      '4. Write down what happened, who was involved, and the time.',
      '5. The supervisor reviews the report. If details are missing, return it to the reporter to complete.',
      '6. File the approved report before the end of the shift.',
    ].join('\n'),
    graph: {
      nodes: [
        { id: 'n1', label: 'Incident occurs', shape: 'start' },
        { id: 'n2', label: 'Make the area safe', shape: 'process' },
        { id: 'n3', label: 'Anyone hurt?', shape: 'decision' },
        { id: 'n4', label: 'Call emergency services', shape: 'process' },
        { id: 'n5', label: 'Notify security supervisor', shape: 'process' },
        { id: 'n6', label: 'Write incident report', shape: 'io' },
        { id: 'n7', label: 'Report complete?', shape: 'decision' },
        { id: 'n8', label: 'File report before shift ends', shape: 'process' },
        { id: 'n9', label: 'Report filed', shape: 'end' },
      ],
      edges: [
        { from: 'n1', to: 'n2' },
        { from: 'n2', to: 'n3' },
        { from: 'n3', to: 'n4', condition: 'yes' },
        { from: 'n3', to: 'n5', condition: 'no' },
        { from: 'n4', to: 'n5' },
        { from: 'n5', to: 'n6' },
        { from: 'n6', to: 'n7' },
        { from: 'n7', to: 'n8', condition: 'yes' },
        { from: 'n7', to: 'n6', condition: 'no', retry: true },
        { from: 'n8', to: 'n9' },
      ],
    },
  },
  {
    title: 'Equipment checkout',
    body: [
      '1. The borrower requests a radio or camera at the security office.',
      '2. Check the borrower is on the approved list.',
      '3. If not approved, refer them to their manager.',
      '4. Record the asset number and the expected return time.',
      '5. On return, inspect the equipment. If it is damaged, raise a repair ticket.',
      '6. Close the checkout record.',
    ].join('\n'),
    graph: {
      nodes: [
        { id: 'n1', label: 'Equipment requested', shape: 'start' },
        { id: 'n2', label: 'Borrower approved?', shape: 'decision' },
        { id: 'n3', label: 'Refer to manager', shape: 'process' },
        { id: 'n4', label: 'Record asset and return time', shape: 'io' },
        { id: 'n5', label: 'Equipment returned', shape: 'process' },
        { id: 'n6', label: 'Damaged?', shape: 'decision' },
        { id: 'n7', label: 'Raise repair ticket', shape: 'process' },
        { id: 'n8', label: 'Close checkout record', shape: 'process' },
        { id: 'n9', label: 'Request refused', shape: 'end' },
        { id: 'n10', label: 'Checkout closed', shape: 'end' },
      ],
      edges: [
        { from: 'n1', to: 'n2' },
        { from: 'n2', to: 'n4', condition: 'yes' },
        { from: 'n2', to: 'n3', condition: 'no' },
        { from: 'n3', to: 'n9' },
        { from: 'n4', to: 'n5' },
        { from: 'n5', to: 'n6' },
        { from: 'n6', to: 'n7', condition: 'yes' },
        { from: 'n6', to: 'n8', condition: 'no' },
        { from: 'n7', to: 'n8' },
        { from: 'n8', to: 'n10' },
      ],
    },
  },
];

/** The sample document the page loads. Each section has a prebuilt graph. */
export const SAMPLE_TEXT = EXAMPLES.map(e => `# ${e.title}\n\n${e.body}\n`).join('\n');

function normalize(text: string): string {
  return text
    .split(/\r?\n/)
    .filter(line => !/^\s*#{1,3}\s/.test(line))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The prebuilt graph for a sample section, or undefined for any other text. */
export function exampleGraphFor(text: string): JsonGraph | undefined {
  const key = normalize(text);
  const hit = EXAMPLES.find(e => normalize(e.body) === key);
  return hit ? structuredClone(hit.graph) : undefined;
}
