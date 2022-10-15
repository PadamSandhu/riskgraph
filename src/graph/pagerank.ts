import { PageRankOptions, PageRankResult } from '../shared/types';
import { EntityGraph } from './entity-graph';

export function computePersonalizedPageRank(
  graph: EntityGraph,
  options: PageRankOptions = {}
): PageRankResult {
  const alpha = typeof options.alpha === 'number' ? Math.min(0.95, Math.max(0.05, options.alpha)) : 0.2;
  const maxIterations = options.maxIterations ?? 80;
  const tolerance = options.tolerance ?? 1e-7;
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();

  const nodes = graph.getAllNodes();
  const n = nodes.length;
  if (n === 0) {
    return {
      scores: {},
      iterations: 0,
      residual: 0,
      totalMass: 0,
      seedIds: []
    };
  }

  const nodeIds = nodes.map((node) => node.id);
  const indexById = new Map<string, number>();
  for (let i = 0; i < n; i += 1) {
    indexById.set(nodeIds[i], i);
  }

  const seedIds = graph.getFraudSeedIds();
  const personalization = new Float64Array(n);
  if (seedIds.length > 0) {
    const seedWeight = 1 / seedIds.length;
    for (const seedId of seedIds) {
      const idx = indexById.get(seedId);
      if (idx !== undefined) {
        personalization[idx] = seedWeight;
      }
    }
  } else {
    const uniformWeight = 1 / n;
    for (let i = 0; i < n; i += 1) {
      personalization[i] = uniformWeight;
    }
  }

  const outNeighbors: Array<Array<{ targetIdx: number; prob: number }>> = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const neigh = graph.getNeighbors(nodeIds[i], nowMs);
    let totalWeight = 0;
    for (const entry of neigh) {
      totalWeight += entry.weight;
    }
    const edges: Array<{ targetIdx: number; prob: number }> = [];
    if (totalWeight > 0) {
      for (const entry of neigh) {
        const targetIdx = indexById.get(entry.node.id);
        if (targetIdx !== undefined) {
          edges.push({ targetIdx, prob: entry.weight / totalWeight });
        }
      }
    }
    outNeighbors[i] = edges;
  }

  let current = new Float64Array(personalization);
  let next = new Float64Array(n);
  let iterations = 0;
  let residual = 0;

  for (let iter = 1; iter <= maxIterations; iter += 1) {
    iterations = iter;
    next.fill(0);

    let danglingMass = 0;
    for (let i = 0; i < n; i += 1) {
      const probMass = current[i];
      if (probMass === 0) {
        continue;
      }
      const edges = outNeighbors[i];
      if (edges.length === 0) {
        danglingMass += probMass;
        continue;
      }
      const walkMass = (1 - alpha) * probMass;
      for (const edge of edges) {
        next[edge.targetIdx] += walkMass * edge.prob;
      }
    }

    const teleportAndDangling = alpha + (1 - alpha) * danglingMass;
    for (let i = 0; i < n; i += 1) {
      if (personalization[i] > 0) {
        next[i] += teleportAndDangling * personalization[i];
      }
    }

    residual = 0;
    for (let i = 0; i < n; i += 1) {
      residual += Math.abs(next[i] - current[i]);
    }

    const swap = current;
    current = next;
    next = swap;

    if (residual < tolerance) {
      break;
    }
  }

  const scores: Record<string, number> = {};
  let totalMass = 0;
  for (let i = 0; i < n; i += 1) {
    const val = current[i];
    totalMass += val;
    const node = graph.getNode(nodeIds[i]);
    if (node) {
      node.pprScore = val;
    }
    scores[nodeIds[i]] = val;
  }

  return {
    scores,
    iterations,
    residual,
    totalMass,
    seedIds
  };
}
