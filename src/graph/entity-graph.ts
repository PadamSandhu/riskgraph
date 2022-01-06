import {
  DEFAULT_DECAY_HALF_LIFE_MS,
  EntityEdge,
  EntityNode,
  EntityType,
  LabelKind,
  NormalizedEvent,
  RiskEventInput
} from '../shared/types';

export function makeEntityId(type: EntityType, value: string): string {
  return `${type}:${value.trim().toLowerCase()}`;
}

export function makeEdgeId(a: string, b: string): string {
  return a < b ? `${a}<->${b}` : `${b}<->${a}`;
}

export function extractIpSubnet(ipAddress: string): string {
  const cleaned = ipAddress.trim();
  if (cleaned.includes('/')) return cleaned;
  if (cleaned.includes('.')) {
    const parts = cleaned.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (cleaned.includes(':')) {
    const groups = cleaned.split(':').filter((part) => part.length > 0);
    return `${groups.slice(0, 3).join(':') || '::'}::/48`;
  }
  return `${cleaned}/32`;
}

export function normalizeRiskEvent(input: RiskEventInput): NormalizedEvent {
  const timestampMs =
    typeof input.timestampMs === 'number' && Number.isFinite(input.timestampMs) ? input.timestampMs : Date.now();
  const eventId =
    input.eventId && input.eventId.trim().length > 0
      ? input.eventId.trim()
      : `evt_${timestampMs}_${Math.random().toString(36).slice(2, 10)}`;

  return {
    eventId,
    timestampMs,
    accountId: input.accountId.trim(),
    cardHash: input.cardHash.trim(),
    deviceFp: input.deviceFp.trim(),
    ipAddress: input.ipAddress.trim(),
    ipSubnet: extractIpSubnet(input.ipAddress),
    emailDomain: input.emailDomain.trim().toLowerCase(),
    amountCents: Math.max(0, Math.round(input.amountCents)),
    currency: (input.currency || 'USD').trim().toUpperCase(),
    merchantId: (input.merchantId || 'merch_default').trim()
  };
}

export class EntityGraph {
  private nodes = new Map<string, EntityNode>();
  private edges = new Map<string, EntityEdge>();
  private adjacency = new Map<string, Map<string, string>>();
  private halfLifeMs: number;

  constructor(halfLifeMs = DEFAULT_DECAY_HALF_LIFE_MS) {
    this.halfLifeMs = Math.max(1000, halfLifeMs);
  }

  getHalfLifeMs(): number {
    return this.halfLifeMs;
  }

  upsertNode(type: EntityType, value: string, timestampMs: number, label: LabelKind | null = null): EntityNode {
    const id = makeEntityId(type, value);
    const existing = this.nodes.get(id);
    if (existing) {
      existing.firstSeenMs = Math.min(existing.firstSeenMs, timestampMs);
      existing.lastSeenMs = Math.max(existing.lastSeenMs, timestampMs);
      if (label !== null) existing.label = label;
      return existing;
    }
    const node: EntityNode = {
      id,
      type,
      value: value.trim().toLowerCase(),
      degree: 0,
      weightedDegree: 0,
      pprScore: 0,
      label,
      firstSeenMs: timestampMs,
      lastSeenMs: timestampMs
    };
    this.nodes.set(id, node);
    this.adjacency.set(id, new Map<string, string>());
    return node;
  }

  hydrateNode(node: EntityNode): void {
    this.nodes.set(node.id, { ...node });
    if (!this.adjacency.has(node.id)) this.adjacency.set(node.id, new Map<string, string>());
  }

  hydrateEdge(edge: EntityEdge): void {
    this.edges.set(edge.id, { ...edge });
    if (!this.adjacency.has(edge.source)) this.adjacency.set(edge.source, new Map<string, string>());
    if (!this.adjacency.has(edge.target)) this.adjacency.set(edge.target, new Map<string, string>());
    (this.adjacency.get(edge.source) as Map<string, string>).set(edge.target, edge.id);
    (this.adjacency.get(edge.target) as Map<string, string>).set(edge.source, edge.id);
  }

  computeDecayedWeight(edge: EntityEdge, nowMs: number): number {
    const elapsedMs = Math.max(0, nowMs - edge.lastSeenMs);
    return edge.baseWeight * Math.exp(-(Math.LN2 / this.halfLifeMs) * elapsedMs);
  }

  addEdge(sourceId: string, targetId: string, weightDelta: number, timestampMs: number): EntityEdge {
    if (sourceId === targetId) throw new Error(`Cannot create self-loop edge on ${sourceId}`);
    const [a, b] = sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId];
    const id = makeEdgeId(a, b);
    const existing = this.edges.get(id);
    if (existing) {
      existing.baseWeight = this.computeDecayedWeight(existing, timestampMs) + weightDelta;
      existing.decayedWeight = existing.baseWeight;
      existing.count += 1;
      existing.firstSeenMs = Math.min(existing.firstSeenMs, timestampMs);
      existing.lastSeenMs = Math.max(existing.lastSeenMs, timestampMs);
      return existing;
    }

    const edge: EntityEdge = {
      id,
      source: a,
      target: b,
      baseWeight: weightDelta,
      decayedWeight: weightDelta,
      count: 1,
      firstSeenMs: timestampMs,
      lastSeenMs: timestampMs
    };
    this.edges.set(id, edge);
    if (!this.adjacency.has(a)) this.adjacency.set(a, new Map<string, string>());
    if (!this.adjacency.has(b)) this.adjacency.set(b, new Map<string, string>());
    (this.adjacency.get(a) as Map<string, string>).set(b, id);
    (this.adjacency.get(b) as Map<string, string>).set(a, id);
    return edge;
  }

  ingestEvent(event: NormalizedEvent): { touchedNodes: EntityNode[]; touchedEdges: EntityEdge[] } {
    const account = this.upsertNode('account', event.accountId, event.timestampMs);
    const card = this.upsertNode('card_hash', event.cardHash, event.timestampMs);
    const device = this.upsertNode('device_fp', event.deviceFp, event.timestampMs);
    const subnet = this.upsertNode('ip_subnet', event.ipSubnet, event.timestampMs);
    const domain = this.upsertNode('email_domain', event.emailDomain, event.timestampMs);

    const pairs: Array<[EntityNode, EntityNode, number]> = [
      [account, card, 1.2],
      [account, device, 1.5],
      [account, subnet, 0.9],
      [account, domain, 0.6],
      [device, subnet, 0.8],
      [card, device, 1.0]
    ];
    const touchedEdges = pairs.map(([u, v, weight]) => this.addEdge(u.id, v.id, weight, event.timestampMs));
    this.refreshDegrees(event.timestampMs);
    return { touchedNodes: [account, card, device, subnet, domain], touchedEdges };
  }

  refreshDegrees(nowMs = Date.now()): void {
    for (const edge of this.edges.values()) {
      edge.decayedWeight = this.computeDecayedWeight(edge, nowMs);
    }
    for (const node of this.nodes.values()) {
      const neighbors = this.adjacency.get(node.id);
      if (!neighbors) {
        node.degree = 0;
        node.weightedDegree = 0;
        continue;
      }
      node.degree = neighbors.size;
      let wSum = 0;
      for (const edgeId of neighbors.values()) {
        const edge = this.edges.get(edgeId);
        if (edge) wSum += edge.decayedWeight;
      }
      node.weightedDegree = Number(wSum.toFixed(6));
    }
  }

  setNodeLabel(entityId: string, label: LabelKind | null): EntityNode | null {
    const node = this.nodes.get(entityId);
    if (!node) return null;
    node.label = label;
    return node;
  }

  getNode(id: string): EntityNode | undefined {
    return this.nodes.get(id);
  }

  getEdge(id: string): EntityEdge | undefined {
    return this.edges.get(id);
  }

  getAllNodes(): EntityNode[] {
    return Array.from(this.nodes.values());
  }

  getAllEdges(): EntityEdge[] {
    return Array.from(this.edges.values());
  }

  getNeighbors(nodeId: string, nowMs?: number): Array<{ node: EntityNode; edge: EntityEdge; weight: number }> {
    const map = this.adjacency.get(nodeId);
    if (!map) return [];
    const result: Array<{ node: EntityNode; edge: EntityEdge; weight: number }> = [];
    for (const [neighborId, edgeId] of map.entries()) {
      const node = this.nodes.get(neighborId);
      const edge = this.edges.get(edgeId);
      if (node && edge) {
        const weight = typeof nowMs === 'number' ? this.computeDecayedWeight(edge, nowMs) : edge.decayedWeight;
        result.push({ node, edge, weight });
      }
    }
    return result;
  }

  getNeighborsByType(nodeId: string, type: EntityType): EntityNode[] {
    return this.getNeighbors(nodeId)
      .filter((entry) => entry.node.type === type)
      .map((entry) => entry.node);
  }

  jaccardSimilarity(nodeA: string, nodeB: string, filterTypes?: EntityType[]): number {
    const neighA = new Set(
      this.getNeighbors(nodeA)
        .filter((item) => !filterTypes || filterTypes.includes(item.node.type))
        .map((item) => item.node.id)
    );
    const neighB = new Set(
      this.getNeighbors(nodeB)
        .filter((item) => !filterTypes || filterTypes.includes(item.node.type))
        .map((item) => item.node.id)
    );
    if (neighA.size === 0 && neighB.size === 0) return 0;
    let intersection = 0;
    for (const id of neighA) {
      if (neighB.has(id)) intersection += 1;
    }
    const union = neighA.size + neighB.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  getFraudSeedIds(): string[] {
    const seeds: string[] = [];
    for (const node of this.nodes.values()) {
      if (node.label === 'fraud') seeds.push(node.id);
    }
    return seeds.sort();
  }

  extractSubgraph(nodeIds: string[], nowMs = Date.now()): { nodes: EntityNode[]; edges: EntityEdge[] } {
    const idSet = new Set(nodeIds);
    const nodes: EntityNode[] = [];
    for (const id of idSet) {
      const node = this.nodes.get(id);
      if (node) nodes.push({ ...node });
    }
    const edges: EntityEdge[] = [];
    for (const edge of this.edges.values()) {
      if (idSet.has(edge.source) && idSet.has(edge.target)) {
        edges.push({ ...edge, decayedWeight: this.computeDecayedWeight(edge, nowMs) });
      }
    }
    nodes.sort((a, b) => b.pprScore - a.pprScore || a.id.localeCompare(b.id));
    edges.sort((a, b) => b.decayedWeight - a.decayedWeight || a.id.localeCompare(b.id));
    return { nodes, edges };
  }
}
