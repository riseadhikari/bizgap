'use client';
import { useMemo, useRef, useState } from 'react';
import { Minus, Plus, Maximize2, X, MousePointer2 } from 'lucide-react';
import type { Gap, KnowledgeGraph, GraphNode } from '@/lib/types';
export const TYPE_COLORS: Record<string, string> = {
  Customer: '#318b7c',
  Product: '#dd9953',
  Market: '#bba447',
  Capability: '#5c85bd',
  Partner: '#9a78bc',
  Need: '#cf7e8b',
  Channel: '#64a5aa',
  Other: '#929996',
};
function layout(graph: KnowledgeGraph) {
  const nodes = graph.nodes.map((n, i) => ({
    ...n,
    x: 450 + Math.cos(i * 2.39996) * Math.sqrt(i + 1) * 66,
    y: 280 + Math.sin(i * 2.39996) * Math.sqrt(i + 1) * 46,
  }));
  const map = new Map(nodes.map((n) => [n.id, n]));
  for (let tick = 0; tick < 260; tick++) {
    const force = new Map(nodes.map((n) => [n.id, { x: 0, y: 0 }]));
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i],
          b = nodes[j],
          dx = a.x - b.x,
          dy = a.y - b.y,
          d2 = Math.max(dx * dx + dy * dy, 50),
          f = 280 / d2;
        force.get(a.id)!.x += dx * f;
        force.get(a.id)!.y += dy * f;
        force.get(b.id)!.x -= dx * f;
        force.get(b.id)!.y -= dy * f;
        // Keep adjacent labels from colliding, even in dense connected components.
        const overlapX = 135 - Math.abs(dx),
          overlapY = 65 - Math.abs(dy);
        if (overlapX > 0 && overlapY > 0) {
          if (overlapY < overlapX) {
            const push = Math.sign(dy || 1) * overlapY * 0.12;
            force.get(a.id)!.y += push;
            force.get(b.id)!.y -= push;
          } else {
            const push = Math.sign(dx || 1) * overlapX * 0.12;
            force.get(a.id)!.x += push;
            force.get(b.id)!.x -= push;
          }
        }
      }
    for (const edge of graph.edges) {
      const a = map.get(edge.source),
        b = map.get(edge.target);
      if (!a || !b) continue;
      const dx = b.x - a.x,
        dy = b.y - a.y,
        d = Math.sqrt(dx * dx + dy * dy) || 1,
        f = (d - 145) * 0.045;
      force.get(a.id)!.x += (dx / d) * f;
      force.get(a.id)!.y += (dy / d) * f;
      force.get(b.id)!.x -= (dx / d) * f;
      force.get(b.id)!.y -= (dy / d) * f;
    }
    const cooling = 0.8 * (1 - tick / 320);
    for (const n of nodes) {
      const f = force.get(n.id)!;
      n.x = Math.max(
        85,
        Math.min(815, n.x + (Math.max(-9, Math.min(9, f.x)) + (450 - n.x) * 0.014) * cooling),
      );
      n.y = Math.max(
        65,
        Math.min(475, n.y + (Math.max(-9, Math.min(9, f.y)) + (270 - n.y) * 0.014) * cooling),
      );
    }
  }
  return { nodes, map };
}
export function KnowledgeGraphView({
  graph,
  gap,
  onNodeSelect,
}: {
  graph: KnowledgeGraph;
  gap?: Gap;
  onNodeSelect?: (node: GraphNode | null) => void;
}) {
  const { nodes, map } = useMemo(() => layout(graph), [graph]);
  const [selected, setSelected] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(
    null,
  );
  const active = new Set(
    gap
      ? [gap.source, gap.target, ...gap.bridges]
      : selected
        ? [
            selected,
            ...graph.edges
              .filter((e) => e.source === selected || e.target === selected)
              .flatMap((e) => [e.source, e.target]),
          ]
        : [],
  );
  const selectedNode = nodes.find((n) => n.id === selected);
  const selectedEdges = graph.edges.filter((e) => e.source === selected || e.target === selected);
  return (
    <div className="graph-canvas">
      <div className="graph-caption">
        <span className="live-dot" />{' '}
        {gap ? 'Opportunity path highlighted' : 'Your business, connected'}
        <span className="graph-caption-sub">
          {gap
            ? 'Dashed line = connection to investigate'
            : 'Click any entity to explore its connections'}
        </span>
      </div>
      <svg
        viewBox="0 0 900 540"
        preserveAspectRatio="xMidYMid slice"
        aria-label="Interactive business knowledge graph"
        role="img"
        onPointerDown={(e) => {
          if ((e.target as Element).closest('[data-node]')) return;
          drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const d = drag.current;
          d.moved = true;
          setPan({
            x: d.px + ((e.clientX - d.x) * 900) / e.currentTarget.clientWidth,
            y: d.py + ((e.clientY - d.y) * 540) / e.currentTarget.clientHeight,
          });
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        <defs>
          <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".75" fill="#b9b2a6" opacity=".35" />
          </pattern>
          <filter id="glow">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        <rect width="900" height="540" fill="url(#dots)" />
        <g
          transform={`translate(${450 + pan.x},${270 + pan.y}) scale(${zoom}) translate(-450,-270)`}
        >
          {graph.edges.map((e) => {
            const a = map.get(e.source),
              b = map.get(e.target);
            if (!a || !b) return null;
            const highlighted = active.has(e.source) && active.has(e.target);
            return (
              <g key={e.id} opacity={active.size && !highlighted ? 0.15 : 1}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={highlighted ? '#262626' : '#c9c2b7'}
                  strokeWidth={highlighted ? 2 : 1.2}
                />
                {highlighted && (
                  <text
                    x={(a.x + b.x) / 2}
                    y={(a.y + b.y) / 2 - 7}
                    textAnchor="middle"
                    className="edge-label"
                  >
                    {e.relation.toLowerCase().replaceAll('_', ' ')}
                  </text>
                )}
              </g>
            );
          })}
          {gap && map.has(gap.source) && map.has(gap.target) && (
            <g>
              <line
                x1={map.get(gap.source)!.x}
                y1={map.get(gap.source)!.y}
                x2={map.get(gap.target)!.x}
                y2={map.get(gap.target)!.y}
                stroke="#25231f"
                strokeWidth="2.5"
                strokeDasharray="7 6"
                className="gap-line"
              />
              <text
                x={(map.get(gap.source)!.x + map.get(gap.target)!.x) / 2}
                y={(map.get(gap.source)!.y + map.get(gap.target)!.y) / 2 - 10}
                textAnchor="middle"
                fill="#25231f"
                fontSize="12"
              >
                potential connection
              </text>
            </g>
          )}
          {nodes.map((n) => {
            const degree = graph.edges.filter((e) => e.source === n.id || e.target === n.id).length,
              r = Math.min(24, 13 + degree * 1.8),
              color = TYPE_COLORS[n.type] || TYPE_COLORS.Other;
            return (
              <g
                data-node
                key={n.id}
                transform={`translate(${n.x},${n.y})`}
                opacity={active.size && !active.has(n.id) ? 0.2 : 1}
                role="button"
                tabIndex={0}
                aria-label={`${n.label}, ${n.type}, ${degree} connections`}
                className="graph-node"
                onClick={() => {
                  const id = selected === n.id ? null : n.id;
                  setSelected(id);
                  onNodeSelect?.(id ? n : null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelected(n.id);
                    onNodeSelect?.(n);
                  }
                }}
              >
                {(selected === n.id || (gap && active.has(n.id))) && (
                  <circle r={r + 9} fill="none" stroke={color} strokeWidth="1" opacity=".4" />
                )}
                <circle r={r + 4} fill={color} opacity=".1" />
                <circle r={r} fill={color} stroke="#fffdf8" strokeWidth="3" />
                <circle cx={-r * 0.25} cy={-r * 0.25} r={r * 0.25} fill="white" opacity=".18" />
                <text y={r + 18} textAnchor="middle" className="node-label">
                  {n.label.length > 27 ? n.label.slice(0, 25) + '…' : n.label}
                </text>
                <text y={r + 31} textAnchor="middle" className="node-type">
                  {n.type}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="graph-controls">
        <button aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(2.5, z + 0.2))}>
          <Plus size={15} />
        </button>
        <button aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.2))}>
          <Minus size={15} />
        </button>
        <span />
        <button
          aria-label="Reset graph view"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
            setSelected(null);
            onNodeSelect?.(null);
          }}
        >
          <Maximize2 size={15} />
        </button>
      </div>
      <div className="graph-hint">
        <MousePointer2 size={12} /> Drag to pan · Use controls to zoom
      </div>
      {selectedNode && (
        <aside className="node-popover">
          <button
            className="icon-button close-popover"
            aria-label="Close entity details"
            onClick={() => {
              setSelected(null);
              onNodeSelect?.(null);
            }}
          >
            <X size={14} />
          </button>
          <span className="eyebrow">{selectedNode.type}</span>
          <h4>{selectedNode.label}</h4>
          <p>{selectedEdges.length} documented connections</p>
          {selectedEdges.slice(0, 4).map((e) => (
            <div className="node-connection" key={e.id}>
              <span>{e.relation.toLowerCase().replaceAll('_', ' ')}</span>
              <strong>{map.get(e.source === selected ? e.target : e.source)?.label}</strong>
              <small>{e.evidence[0]?.documentName}</small>
            </div>
          ))}
        </aside>
      )}
    </div>
  );
}
