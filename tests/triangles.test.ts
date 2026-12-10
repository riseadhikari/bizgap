import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOpenTriangles, canonicalId } from '../src/lib/analysis/triangles';
import type { KnowledgeGraph, GraphEdge } from '../src/lib/types';
const edge = (a: string, b: string, id = a + b): GraphEdge => ({
  id,
  source: a,
  target: b,
  relation: 'LINKED',
  evidence: [],
});
const graph = (edges: GraphEdge[]): KnowledgeGraph => ({
  nodes: ['a', 'b', 'c', 'd'].map((id) => ({ id, label: id, type: 'Other' })),
  edges,
});
test('finds an open triangle and preserves supporting edge IDs', () => {
  const result = findOpenTriangles(graph([edge('a', 'b'), edge('b', 'c')]));
  assert.equal(result.length, 1);
  assert.equal(result[0].source, 'a');
  assert.equal(result[0].target, 'c');
  assert.deepEqual(result[0].bridges, ['b']);
  assert.deepEqual(result[0].edgeIds, ['ab', 'bc']);
});
test('closed triangles produce no gap', () =>
  assert.equal(
    findOpenTriangles(graph([edge('a', 'b'), edge('b', 'c'), edge('c', 'a')])).length,
    0,
  ));
test('merges multiple bridges and ignores direction, duplicate edges, dangling endpoints and self loops', () => {
  const result = findOpenTriangles(
    graph([
      edge('b', 'a'),
      edge('b', 'c'),
      edge('a', 'd'),
      edge('d', 'c'),
      edge('b', 'a', 'ba2'),
      edge('a', 'a'),
      edge('x', 'a'),
    ]),
  );
  const ac = result.find((t) => t.source === 'a' && t.target === 'c')!;
  assert.deepEqual(ac.bridges.sort(), ['b', 'd']);
  assert.ok(ac.score > 2);
  assert.equal(result.filter((t) => t.source === 'a' && t.target === 'c').length, 1);
});
test('respects limit and normalizes entity identities', () => {
  assert.equal(
    findOpenTriangles(graph([edge('a', 'b'), edge('b', 'c'), edge('b', 'd')]), 1).length,
    1,
  );
  assert.equal(canonicalId('  Northstar   Labs '), 'northstar labs');
});
