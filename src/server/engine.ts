import crypto from 'crypto';
import { EntityGraph, makeEntityId, normalizeRiskEvent } from '../graph/entity-graph';
import { computePersonalizedPageRank } from '../graph/pagerank';
import { extractSybilRings, getRingSubgraph } from '../graph/ring-detector';
import { scoreAndExplain } from '../ml/explainer';
import { extractFeatureVector } from '../ml/features';
import { IsolationForest } from '../ml/isolation-forest';
import { VelocityEngine } from '../ml/velocity';
import {
  EngineStats,
  FraudLabel,
  LabelKind,
  PageRankResult,
  RiskAction,
  RiskDecision,
  RiskEventInput,
  SubgraphPayload,
  SybilRing
} from '../shared/types';
import { RiskStore } from './store';

export class RiskEngine {
  private store: RiskStore;
  private graph: EntityGraph;
  private velocity: VelocityEngine;
  private model: IsolationForest;
  private rings: SybilRing[];
  private lastPpr: PageRankResult;

  constructor(store: RiskStore) {
    this.store = store;
    this.graph = new EntityGraph();
    this.velocity = new VelocityEngine();
    this.model = IsolationForest.createDefaultBaseline();
    this.rings = [];
    this.lastPpr = {
      scores: {},
      iterations: 0,
      residual: 0,
      totalMass: 0,
      seedIds: []
    };
  }

  initialize(): void {
    const nodes = this.store.loadAllNodes();
    const edges = this.store.loadAllEdges();
    for (const node of nodes) {
      this.graph.hydrateNode(node);
    }
    for (const edge of edges) {
      this.graph.hydrateEdge(edge);
    }
    if (nodes.length > 0) {
      this.graph.refreshDegrees();
      this.lastPpr = computePersonalizedPageRank(this.graph);
      this.rings = extractSybilRings(this.graph);
    }
    const snapshot = this.store.loadLatestModelSnapshot();
    if (snapshot) {
      this.model = IsolationForest.fromSnapshot(snapshot);
    }
  }

  scoreEvent(input: RiskEventInput): { decision: RiskDecision; ring: SybilRing | null } {
    const event = normalizeRiskEvent(input);
    const { touchedNodes, touchedEdges } = this.graph.ingestEvent(event);
    const velocitySnapshot = this.velocity.observeAndCompute(event);

    const pprResult = computePersonalizedPageRank(this.graph, { nowMs: event.timestampMs });
    this.lastPpr = pprResult;
    this.rings = extractSybilRings(this.graph, event.timestampMs);

    const accountEntityId = makeEntityId('account', event.accountId);
    const ring =
      this.rings.find((item) => item.nodeIds.includes(accountEntityId)) || null;

    const features = extractFeatureVector(
      event,
      this.graph,
      velocitySnapshot,
      pprResult.seedIds.length
    );
    const isolationScore = this.model.scoreFeatureVector(features);
    const explanation = scoreAndExplain({
      features,
      isolationScore,
      ring,
      velocity: velocitySnapshot
    });

    const decision: RiskDecision = {
      decisionId: `dec_${crypto.randomBytes(6).toString('hex')}`,
      eventId: event.eventId,
      timestampMs: event.timestampMs,
      accountId: event.accountId,
      cardHash: event.cardHash,
      deviceFp: event.deviceFp,
      ipSubnet: event.ipSubnet,
      emailDomain: event.emailDomain,
      amountCents: event.amountCents,
      currency: event.currency,
      score: explanation.score,
      action: explanation.action,
      ringId: ring ? ring.ringId : null,
      pprRisk: features.maxPprRisk,
      isolationScore,
      reasons: explanation.reasons,
      features,
      velocity: velocitySnapshot
    };

    this.store.saveEvent(event);
    const nodesToSave =
      pprResult.seedIds.length > 0 ? this.graph.getAllNodes() : touchedNodes;
    this.store.upsertNodes(nodesToSave);
    this.store.upsertEdges(touchedEdges);
    this.store.replaceRings(this.rings);
    this.store.saveDecision(decision);
    this.store.flush();

    return { decision, ring };
  }

  applyLabel(
    entityId: string,
    label: LabelKind,
    source = 'analyst_console',
    notes = ''
  ): {
    labelRecord: FraudLabel;
    ppr: PageRankResult;
    affectedRings: SybilRing[];
  } {
    const resolvedId = this.resolveEntityId(entityId);
    const node = this.graph.setNodeLabel(resolvedId, label);
    if (!node) {
      throw new Error(`Entity not found in graph: ${entityId}`);
    }

    const nowMs = Date.now();
    this.lastPpr = computePersonalizedPageRank(this.graph, { nowMs });
    this.rings = extractSybilRings(this.graph, nowMs);

    const labelRecord: FraudLabel = {
      labelId: `lbl_${crypto.randomBytes(6).toString('hex')}`,
      entityId: resolvedId,
      label,
      source,
      notes,
      createdAtMs: nowMs
    };

    this.store.saveLabel(labelRecord);
    this.store.upsertNodes(this.graph.getAllNodes());
    this.store.replaceRings(this.rings);
    this.store.flush();

    const affectedRings = this.rings.filter((ring) => ring.nodeIds.includes(resolvedId));
    return {
      labelRecord,
      ppr: this.lastPpr,
      affectedRings
    };
  }

  retrainModel(): { trainedOnCount: number; trainedAtMs: number } {
    const historical = this.store.loadAllFeatureVectors();
    const baseline = IsolationForest.createDefaultBaseline();
    const nowMs = Date.now();

    if (historical.length < 16) {
      const snapshot = baseline.exportSnapshot();
      this.model = IsolationForest.fromSnapshot({
        ...snapshot,
        trainedAtMs: nowMs
      });
      this.store.saveModelSnapshot(this.model.exportSnapshot());
      this.store.flush();
      return {
        trainedOnCount: this.model.getTrainedOnCount(),
        trainedAtMs: nowMs
      };
    }

    const nextModel = new IsolationForest({
      numTrees: 64,
      sampleSize: Math.min(256, historical.length),
      seed: 20210110 + historical.length
    });
    nextModel.fitFeatureVectors(historical, nowMs);
    this.model = nextModel;

    const snapshot = nextModel.exportSnapshot();
    this.store.saveModelSnapshot(snapshot);
    this.store.flush();

    return {
      trainedOnCount: snapshot.trainedOnCount,
      trainedAtMs: snapshot.trainedAtMs
    };
  }

  getRings(): SybilRing[] {
    return this.rings;
  }

  getRingSubgraph(ringId: string): SubgraphPayload | null {
    return getRingSubgraph(this.graph, this.rings, ringId);
  }

  getDecisions(limit = 50, action?: RiskAction): RiskDecision[] {
    return this.store.loadDecisions(limit, action);
  }

  getDecisionById(decisionId: string): RiskDecision | null {
    return this.store.loadDecisionById(decisionId);
  }

  getDecisionSubgraph(decision: RiskDecision): {
    nodes: ReturnType<EntityGraph['extractSubgraph']>['nodes'];
    edges: ReturnType<EntityGraph['extractSubgraph']>['edges'];
  } {
    if (decision.ringId) {
      const ringSub = this.getRingSubgraph(decision.ringId);
      if (ringSub) {
        return { nodes: ringSub.nodes, edges: ringSub.edges };
      }
    }
    const ids = [
      makeEntityId('account', decision.accountId),
      makeEntityId('card_hash', decision.cardHash),
      makeEntityId('device_fp', decision.deviceFp),
      makeEntityId('ip_subnet', decision.ipSubnet),
      makeEntityId('email_domain', decision.emailDomain)
    ];
    return this.graph.extractSubgraph(ids);
  }

  getStats(): EngineStats {
    return {
      nodeCount: this.graph.getAllNodes().length,
      edgeCount: this.graph.getAllEdges().length,
      ringCount: this.rings.length,
      decisionCount: this.store.countDecisions(),
      fraudSeedCount: this.graph.getFraudSeedIds().length,
      modelTrainedCount: this.model.getTrainedOnCount(),
      lastPprIterations: this.lastPpr.iterations,
      lastPprResidual: Number(this.lastPpr.residual.toFixed(8))
    };
  }

  private resolveEntityId(rawId: string): string {
    const trimmed = rawId.trim().toLowerCase();
    if (this.graph.getNode(trimmed)) {
      return trimmed;
    }
    const accountCandidate = makeEntityId('account', trimmed);
    if (this.graph.getNode(accountCandidate)) {
      return accountCandidate;
    }
    return trimmed;
  }
}
