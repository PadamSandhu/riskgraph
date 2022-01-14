import {
  RingMotif,
  RingPattern,
  SubgraphPayload,
  SybilRing
} from '../shared/types';
import { EntityGraph } from './entity-graph';
import { detectComponentMotifs } from './motifs';
import { UnionFind } from './union-find';

function buildRingId(nodeIds: string[]): string {
  let hash = 2166136261;
  const joined = nodeIds.slice().sort().join('|');
  for (let i = 0; i < joined.length; i += 1) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `ring_${hex}`;
}

function classifyRingPattern(
  accountCount: number,
  deviceCount: number,
  cardCount: number,
  subnetCount: number,
  motifs: RingMotif[]
): RingPattern {
  if (deviceCount <= 2 && accountCount >= 3) {
    return 'SHARED_DEVICE_RING';
  }
  if (subnetCount <= 2 && cardCount >= 4) {
    return 'SUBNET_CARD_FARM';
  }
  if (motifs.some((m) => m.type === 'INSTRUMENT_HOPPING')) {
    return 'INSTRUMENT_HOPPING';
  }
  if (motifs.some((m) => m.type === 'STAR_BURST')) {
    return 'FANOUT_BURST';
  }
  return 'DENSE_BIPARTITE_CLUSTER';
}

export function extractSybilRings(
  graph: EntityGraph,
  nowMs = Date.now(),
  minEdgeWeight = 0.75
): SybilRing[] {
  const uf = new UnionFind();
  for (const node of graph.getAllNodes()) {
    uf.add(node.id);
  }
  for (const edge of graph.getAllEdges()) {
    const decayed = graph.computeDecayedWeight(edge, nowMs);
    if (decayed >= minEdgeWeight) {
      uf.union(edge.source, edge.target);
    }
  }

  const components = uf.extractComponents(5);
  const rings: SybilRing[] = [];

  for (const nodeIds of components) {
    let accountCount = 0;
    let deviceCount = 0;
    let cardCount = 0;
    let subnetCount = 0;
    let maxPprScore = 0;
    let fraudLabelCount = 0;

    for (const id of nodeIds) {
      const node = graph.getNode(id);
      if (!node) {
        continue;
      }
      if (node.pprScore > maxPprScore) {
        maxPprScore = node.pprScore;
      }
      if (node.label === 'fraud') {
        fraudLabelCount += 1;
      }
      if (node.type === 'account') {
        accountCount += 1;
      } else if (node.type === 'device_fp') {
        deviceCount += 1;
      } else if (node.type === 'card_hash') {
        cardCount += 1;
      } else if (node.type === 'ip_subnet') {
        subnetCount += 1;
      }
    }

    const subgraph = graph.extractSubgraph(nodeIds, nowMs);
    const n = subgraph.nodes.length;
    const m = subgraph.edges.length;
    const maxEdges = n > 1 ? (n * (n - 1)) / 2 : 1;
    const density = m / maxEdges;
    const motifs = detectComponentMotifs(graph, nodeIds);

    const isNontrivialCluster =
      accountCount >= 2 ||
      cardCount >= 3 ||
      motifs.length > 0 ||
      fraudLabelCount > 0;
    if (!isNontrivialCluster) {
      continue;
    }

    const pattern = classifyRingPattern(
      accountCount,
      deviceCount,
      cardCount,
      subnetCount,
      motifs
    );

    const motifBoost = motifs.reduce((acc, item) => acc + item.score * 14, 0);
    const sizeScore = Math.min(30, accountCount * 4 + cardCount * 2);
    const pprBoost = Math.min(38, maxPprScore * 240);
    const labelBoost = Math.min(20, fraudLabelCount * 10);
    const severityScore = Math.min(
      100,
      Math.round(sizeScore + motifBoost + pprBoost + labelBoost + density * 15)
    );

    rings.push({
      ringId: buildRingId(nodeIds),
      pattern,
      nodeIds,
      accountCount,
      deviceCount,
      cardCount,
      subnetCount,
      edgeCount: m,
      density: Number(density.toFixed(4)),
      maxPprScore: Number(maxPprScore.toFixed(6)),
      severityScore,
      motifs,
      updatedAtMs: nowMs
    });
  }

  rings.sort((a, b) => b.severityScore - a.severityScore || b.accountCount - a.accountCount);
  return rings;
}

export function getRingSubgraph(
  graph: EntityGraph,
  rings: SybilRing[],
  ringId: string,
  nowMs = Date.now()
): SubgraphPayload | null {
  const ring = rings.find((item) => item.ringId === ringId);
  if (!ring) {
    return null;
  }
  const { nodes, edges } = graph.extractSubgraph(ring.nodeIds, nowMs);
  return { ring, nodes, edges };
}
