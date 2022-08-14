import React from 'react';
import { solveForceLayout } from '../layout/force-solver';
import { ENTITY_COLORS, ENTITY_TYPES, EntityEdge, EntityNode } from '../shared/types';

export interface ForceGraphSvgProps {
  nodes: EntityNode[];
  edges: EntityEdge[];
  width?: number;
  height?: number;
  selectedNodeId?: string | null;
  onSelectNode?: (node: EntityNode) => void;
}

export const ForceGraphSvg: React.FC<ForceGraphSvgProps> = ({
  nodes,
  edges,
  width = 720,
  height = 420,
  selectedNodeId = null,
  onSelectNode
}) => {
  const layout = solveForceLayout(nodes, edges, { width, height, iterations: 110 });

  if (nodes.length === 0) {
    return (
      <div className="rg-graph-box" style={{ padding: 28, textAlign: 'center', color: '#94a3b8' }}>
        No graph entities available for rendering.
      </div>
    );
  }

  return (
    <div className="rg-graph-box">
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        width="100%"
        height={height}
        role="img"
        aria-label="Entity Risk Force-Directed Graph"
        style={{ display: 'block', background: '#06090f' }}
      >
        <defs>
          <radialGradient id="pprHeatGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#f43f5e" stopOpacity="0" />
          </radialGradient>
        </defs>

        {layout.edges.map((item) => {
          const isHighlighted =
            selectedNodeId !== null &&
            (item.edge.source === selectedNodeId || item.edge.target === selectedNodeId);
          const strokeWidth = Math.min(4, Math.max(1, item.edge.decayedWeight * 1.1));
          return (
            <line
              key={item.edge.id}
              x1={item.sourceX}
              y1={item.sourceY}
              x2={item.targetX}
              y2={item.targetY}
              stroke={isHighlighted ? '#38bdf8' : '#263650'}
              strokeOpacity={isHighlighted ? 0.95 : 0.65}
              strokeWidth={strokeWidth}
            />
          );
        })}

        {layout.nodes.map((item) => {
          const { node, x, y } = item;
          const color = ENTITY_COLORS[node.type] || '#94a3b8';
          const isSelected = node.id === selectedNodeId;
          const isFraud = node.label === 'fraud';
          const isLegit = node.label === 'legit';
          const radius = node.type === 'device_fp' || node.type === 'ip_subnet' ? 11 : 8.5;
          const heatRadius = radius + Math.min(20, node.pprScore * 110);

          return (
            <g
              key={node.id}
              transform={`translate(${x}, ${y})`}
              role={onSelectNode ? 'button' : undefined}
              tabIndex={onSelectNode ? 0 : undefined}
              aria-label={onSelectNode ? `Select entity ${node.id}` : undefined}
              onClick={() => onSelectNode && onSelectNode(node)}
              onKeyDown={(e) => {
                if (onSelectNode && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectNode(node);
                }
              }}
              style={{ cursor: onSelectNode ? 'pointer' : 'default' }}
            >
              {node.pprScore > 0.01 && (
                <circle r={heatRadius} fill="url(#pprHeatGlow)" />
              )}
              {isFraud && (
                <circle
                  r={radius + 4}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  strokeDasharray="3 2"
                />
              )}
              {isLegit && (
                <circle
                  r={radius + 4}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth={1.8}
                />
              )}
              <circle
                r={radius}
                fill={color}
                stroke={isSelected ? '#ffffff' : '#06090f'}
                strokeWidth={isSelected ? 2.5 : 1.5}
              />
              <text
                x={0}
                y={radius + 12}
                textAnchor="middle"
                fill="#cbd5e1"
                fontSize="10"
                fontFamily="ui-monospace, Menlo, monospace"
              >
                {node.value.length > 18 ? `${node.value.slice(0, 15)}...` : node.value}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="rg-legend">
        {ENTITY_TYPES.map((type) => (
          <span key={type} className="rg-legend-item">
            <span
              className="rg-legend-dot"
              style={{ backgroundColor: ENTITY_COLORS[type] }}
            />
            <span className="rg-mono">{type}</span>
          </span>
        ))}
        <span className="rg-legend-item">
          <span
            className="rg-legend-dot"
            style={{ backgroundColor: '#f43f5e', boxShadow: '0 0 8px #f43f5e' }}
          />
          <span>PPR Heat Halo / Fraud Seed</span>
        </span>
      </div>
    </div>
  );
};
