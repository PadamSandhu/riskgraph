import { EntityEdge, EntityNode } from '../shared/types';

export interface LayoutOptions {
  width?: number;
  height?: number;
  iterations?: number;
  padding?: number;
}

export interface PositionedNode {
  node: EntityNode;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface PositionedEdge {
  edge: EntityEdge;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
}

export interface ForceLayoutResult {
  width: number;
  height: number;
  iterations: number;
  maxDisplacement: number;
  nodes: PositionedNode[];
  edges: PositionedEdge[];
}

function hashAngle(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 3600) * ((Math.PI * 2) / 3600);
}

export function solveForceLayout(
  inputNodes: EntityNode[],
  inputEdges: EntityEdge[],
  options: LayoutOptions = {}
): ForceLayoutResult {
  const width = options.width ?? 720;
  const height = options.height ?? 440;
  const iterations = options.iterations ?? 120;
  const padding = options.padding ?? 38;

  if (inputNodes.length === 0) {
    return {
      width,
      height,
      iterations: 0,
      maxDisplacement: 0,
      nodes: [],
      edges: []
    };
  }

  const cx = width / 2;
  const cy = height / 2;
  const usableW = Math.max(80, width - padding * 2);
  const usableH = Math.max(80, height - padding * 2);
  const area = usableW * usableH;
  const k = Math.sqrt(area / Math.max(1, inputNodes.length));

  const sortedNodes = inputNodes.slice().sort((a, b) => a.id.localeCompare(b.id));
  const positioned: PositionedNode[] = sortedNodes.map((node, idx) => {
    const angle = hashAngle(node.id) + (idx * 2.39996);
    const radius = Math.min(usableW, usableH) * (0.18 + ((idx % 5) * 0.06));
    return {
      node,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
      vx: 0,
      vy: 0
    };
  });

  const indexMap = new Map<string, number>();
  for (let i = 0; i < positioned.length; i += 1) {
    indexMap.set(positioned[i].node.id, i);
  }

  const validEdges: Array<{ u: number; v: number; weight: number; edge: EntityEdge }> = [];
  for (const edge of inputEdges) {
    const u = indexMap.get(edge.source);
    const v = indexMap.get(edge.target);
    if (u !== undefined && v !== undefined && u !== v) {
      validEdges.push({
        u,
        v,
        weight: Math.max(0.2, Math.min(3.5, edge.decayedWeight || edge.baseWeight || 1)),
        edge
      });
    }
  }

  const n = positioned.length;
  const fx = new Float64Array(n);
  const fy = new Float64Array(n);
  let maxDisplacement = 0;

  for (let iter = 0; iter < iterations; iter += 1) {
    fx.fill(0);
    fy.fill(0);

    const temp = Math.max(1.5, (Math.min(usableW, usableH) * 0.14) * (1 - iter / iterations));

    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        let dx = positioned[i].x - positioned[j].x;
        let dy = positioned[i].y - positioned[j].y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 0.01) {
          dx = 0.1 * ((i % 3) - 1 || 1);
          dy = 0.1 * ((j % 3) - 1 || -1);
          distSq = dx * dx + dy * dy;
        }
        const dist = Math.sqrt(distSq);
        const repulse = (k * k) / dist;
        const rx = (dx / dist) * repulse;
        const ry = (dy / dist) * repulse;
        fx[i] += rx;
        fy[i] += ry;
        fx[j] -= rx;
        fy[j] -= ry;
      }
    }

    for (const link of validEdges) {
      const dx = positioned[link.v].x - positioned[link.u].x;
      const dy = positioned[link.v].y - positioned[link.u].y;
      const dist = Math.max(0.01, Math.sqrt(dx * dx + dy * dy));
      const attract = ((dist * dist) / k) * (0.45 + 0.25 * link.weight);
      const ax = (dx / dist) * attract;
      const ay = (dy / dist) * attract;
      fx[link.u] += ax;
      fy[link.u] += ay;
      fx[link.v] -= ax;
      fy[link.v] -= ay;
    }

    for (let i = 0; i < n; i += 1) {
      fx[i] += (cx - positioned[i].x) * 0.08;
      fy[i] += (cy - positioned[i].y) * 0.08;
    }

    maxDisplacement = 0;
    const damping = 0.72;
    for (let i = 0; i < n; i += 1) {
      const p = positioned[i];
      p.vx = (p.vx + fx[i] * 0.18) * damping;
      p.vy = (p.vy + fy[i] * 0.18) * damping;

      const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
      if (speed > temp) {
        p.vx = (p.vx / speed) * temp;
        p.vy = (p.vy / speed) * temp;
      }

      p.x = Math.min(width - padding, Math.max(padding, p.x + p.vx));
      p.y = Math.min(height - padding, Math.max(padding, p.y + p.vy));
      if (speed > maxDisplacement) {
        maxDisplacement = speed;
      }
    }
  }

  const edges: PositionedEdge[] = validEdges.map((link) => ({
    edge: link.edge,
    sourceX: Number(positioned[link.u].x.toFixed(2)),
    sourceY: Number(positioned[link.u].y.toFixed(2)),
    targetX: Number(positioned[link.v].x.toFixed(2)),
    targetY: Number(positioned[link.v].y.toFixed(2))
  }));

  for (const p of positioned) {
    p.x = Number(p.x.toFixed(2));
    p.y = Number(p.y.toFixed(2));
    p.vx = Number(p.vx.toFixed(4));
    p.vy = Number(p.vy.toFixed(4));
  }

  return {
    width,
    height,
    iterations,
    maxDisplacement: Number(maxDisplacement.toFixed(4)),
    nodes: positioned,
    edges
  };
}
