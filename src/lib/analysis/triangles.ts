import type { KnowledgeGraph, Triangle } from '@/lib/types';
/** Undirected topology discovers A—B—C with no observed A—C edge.
 * Score is Adamic–Adar: shared rare neighbors contribute more than hubs.
 * The absence is a candidate hypothesis, never evidence of business absence. */
export function findOpenTriangles(graph: KnowledgeGraph, limit = 40): Triangle[] {
  const adjacency = new Map(graph.nodes.map((n) => [n.id, new Set<string>()]));
  const pairEdges = new Map<string, string[]>();
  const pair = (a: string, b: string) => JSON.stringify([a, b].sort());
  for (const edge of graph.edges) {
    if (edge.source === edge.target || !adjacency.has(edge.source) || !adjacency.has(edge.target))
      continue;
    adjacency.get(edge.source)!.add(edge.target);
    adjacency.get(edge.target)!.add(edge.source);
    const key = pair(edge.source, edge.target);
    pairEdges.set(key, [...(pairEdges.get(key) || []), edge.id]);
  }
  const candidates = new Map<string, Triangle>();
  for (const [bridge, neighbors] of adjacency) {
    const list = [...neighbors].sort();
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i],
          c = list[j];
        if (adjacency.get(a)!.has(c)) continue;
        const key = pair(a, c);
        const candidate = candidates.get(key) || {
          id: key,
          source: a,
          target: c,
          bridges: [],
          edgeIds: [],
          score: 0,
        };
        candidate.bridges.push(bridge);
        candidate.edgeIds.push(
          ...(pairEdges.get(pair(a, bridge)) || []),
          ...(pairEdges.get(pair(bridge, c)) || []),
        );
        candidate.score += 1 / Math.log(Math.max(neighbors.size, 2));
        candidates.set(key, candidate);
      }
  }
  return [...candidates.values()]
    .map((c, i) => ({
      ...c,
      id: `triangle-${i + 1}`,
      edgeIds: [...new Set(c.edgeIds)],
      score: Number(c.score.toFixed(4)),
    }))
    .sort((a, b) => b.score - a.score || a.source.localeCompare(b.source))
    .slice(0, limit);
}
export function canonicalId(value: string | number) {
  return String(value).normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
}
