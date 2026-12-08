import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSafeFlowNodeSyntax, normalizeMermaidSource } from './mermaidHelpers';

test('normalizeMermaidSource quotes labels with colons, percentages, parentheses, and quotes safely', () => {
  const input = [
    'flowchart TD',
    '  A[Sec 44AB(1): Tax Audit (10%)] -->|If > 1 Cr & Cash < 5%| B{Condition Met?}',
    '  B -->|Yes (Exempt)| C([Apply Exception: Clause (b)])',
  ].join('\n');

  const out = normalizeMermaidSource(input);
  assert.ok(out.includes('A["Sec 44AB(1): Tax Audit (10%)"]'));
  assert.ok(out.includes('|"If > 1 Cr & Cash < 5%"|'));
  assert.ok(out.includes('B{"Condition Met?"}'));
  assert.ok(out.includes('C(["Apply Exception: Clause (b)"])'));
});

test('normalizeMermaidSource preserves already quoted labels and non-flowchart diagrams', () => {
  const mindmap = `mindmap\n  root((Taxation))\n    Income\n    Deductions`;
  assert.equal(normalizeMermaidSource(mindmap), mindmap);

  const alreadyQuoted = `flowchart LR\n  A["Already Quoted (100%)"] --> B["Next Step"]`;
  assert.equal(normalizeMermaidSource(alreadyQuoted), alreadyQuoted);
});

test('buildSafeFlowNodeSyntax formats all shapes with quoted labels', () => {
  assert.equal(buildSafeFlowNodeSyntax('A1', 'Step (1): Init', 'rect'), 'A1["Step (1): Init"]');
  assert.equal(buildSafeFlowNodeSyntax('B2', 'Check 50%', 'diamond'), 'B2{"Check 50%"}');
  assert.equal(buildSafeFlowNodeSyntax('C3', 'End Node', 'stadium'), 'C3(["End Node"])');
});
