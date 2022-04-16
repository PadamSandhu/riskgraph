import fs from 'fs';
import path from 'path';
import { Database } from 'sql.js';
import {
  EntityEdge,
  EntityNode,
  EntityType,
  FeatureVector,
  FraudLabel,
  IsolationModelSnapshot,
  LabelKind,
  NormalizedEvent,
  ReasonContribution,
  RingMotif,
  RingPattern,
  RiskAction,
  RiskDecision,
  SybilRing,
  VelocitySnapshot
} from '../shared/types';
import { openDatabase } from './schema';

export class RiskStore {
  private db: Database;
  private dbPath: string | null;

  constructor(db: Database, dbPath: string | null = null) {
    this.db = db;
    this.dbPath = dbPath && dbPath !== ':memory:' ? dbPath : null;
  }

  static async create(dbPath?: string): Promise<RiskStore> {
    const db = await openDatabase(dbPath);
    return new RiskStore(db, dbPath || null);
  }

  flush(): void {
    if (!this.dbPath) return;
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.dbPath, Buffer.from(this.db.export()));
  }

  saveEvent(event: NormalizedEvent): void {
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO events (event_id, timestamp_ms, account_id, card_hash, device_fp, ip_address, ip_subnet, email_domain, amount_cents, currency, merchant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    stmt.run([
      event.eventId, event.timestampMs, event.accountId, event.cardHash,
      event.deviceFp, event.ipAddress, event.ipSubnet, event.emailDomain,
      event.amountCents, event.currency, event.merchantId
    ]);
    stmt.free();
  }

  upsertNodes(nodes: EntityNode[]): void {
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO entity_nodes (id, type, value, degree, weighted_degree, ppr_score, label, first_seen_ms, last_seen_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const node of nodes) {
      stmt.run([
        node.id, node.type, node.value, node.degree, node.weightedDegree,
        node.pprScore, node.label, node.firstSeenMs, node.lastSeenMs
      ]);
    }
    stmt.free();
  }

  upsertEdges(edges: EntityEdge[]): void {
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO entity_edges (id, source, target, base_weight, decayed_weight, count, first_seen_ms, last_seen_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const edge of edges) {
      stmt.run([
        edge.id, edge.source, edge.target, edge.baseWeight,
        edge.decayedWeight, edge.count, edge.firstSeenMs, edge.lastSeenMs
      ]);
    }
    stmt.free();
  }

  replaceRings(rings: SybilRing[]): void {
    this.db.run('DELETE FROM rings');
    const stmt = this.db.prepare(
      'INSERT INTO rings (ring_id, pattern, node_ids_json, account_count, device_count, card_count, subnet_count, edge_count, density, max_ppr_score, severity_score, motifs_json, updated_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const ring of rings) {
      stmt.run([
        ring.ringId, ring.pattern, JSON.stringify(ring.nodeIds), ring.accountCount,
        ring.deviceCount, ring.cardCount, ring.subnetCount, ring.edgeCount,
        ring.density, ring.maxPprScore, ring.severityScore,
        JSON.stringify(ring.motifs), ring.updatedAtMs
      ]);
    }
    stmt.free();
  }

  saveDecision(decision: RiskDecision): void {
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO decisions (decision_id, event_id, timestamp_ms, account_id, card_hash, device_fp, ip_subnet, email_domain, amount_cents, currency, score, action, ring_id, ppr_risk, isolation_score, reasons_json, features_json, velocity_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    stmt.run([
      decision.decisionId, decision.eventId, decision.timestampMs, decision.accountId,
      decision.cardHash, decision.deviceFp, decision.ipSubnet, decision.emailDomain,
      decision.amountCents, decision.currency, decision.score, decision.action,
      decision.ringId, decision.pprRisk, decision.isolationScore,
      JSON.stringify(decision.reasons), JSON.stringify(decision.features),
      JSON.stringify(decision.velocity)
    ]);
    stmt.free();
  }

  saveLabel(labelRecord: FraudLabel): void {
    const stmt = this.db.prepare(
      'INSERT OR REPLACE INTO fraud_labels (label_id, entity_id, label, source, notes, created_at_ms) VALUES (?, ?, ?, ?, ?, ?)'
    );
    stmt.run([
      labelRecord.labelId, labelRecord.entityId, labelRecord.label,
      labelRecord.source, labelRecord.notes, labelRecord.createdAtMs
    ]);
    stmt.free();
  }

  saveModelSnapshot(snapshot: IsolationModelSnapshot): void {
    const stmt = this.db.prepare(
      'INSERT INTO model_snapshots (trained_at_ms, trained_on_count, snapshot_json) VALUES (?, ?, ?)'
    );
    stmt.run([snapshot.trainedAtMs, snapshot.trainedOnCount, JSON.stringify(snapshot)]);
    stmt.free();
  }

  loadAllNodes(): EntityNode[] {
    const stmt = this.db.prepare('SELECT * FROM entity_nodes');
    const nodes: EntityNode[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      nodes.push({
        id: String(row.id),
        type: String(row.type) as EntityType,
        value: String(row.value),
        degree: Number(row.degree),
        weightedDegree: Number(row.weighted_degree),
        pprScore: Number(row.ppr_score),
        label: row.label ? (String(row.label) as LabelKind) : null,
        firstSeenMs: Number(row.first_seen_ms),
        lastSeenMs: Number(row.last_seen_ms)
      });
    }
    stmt.free();
    return nodes;
  }

  loadAllEdges(): EntityEdge[] {
    const stmt = this.db.prepare('SELECT * FROM entity_edges');
    const edges: EntityEdge[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      edges.push({
        id: String(row.id),
        source: String(row.source),
        target: String(row.target),
        baseWeight: Number(row.base_weight),
        decayedWeight: Number(row.decayed_weight),
        count: Number(row.count),
        firstSeenMs: Number(row.first_seen_ms),
        lastSeenMs: Number(row.last_seen_ms)
      });
    }
    stmt.free();
    return edges;
  }

  loadRings(): SybilRing[] {
    const stmt = this.db.prepare(
      'SELECT * FROM rings ORDER BY severity_score DESC, account_count DESC'
    );
    const rings: SybilRing[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      rings.push({
        ringId: String(row.ring_id),
        pattern: String(row.pattern) as RingPattern,
        nodeIds: JSON.parse(String(row.node_ids_json)) as string[],
        accountCount: Number(row.account_count),
        deviceCount: Number(row.device_count),
        cardCount: Number(row.card_count),
        subnetCount: Number(row.subnet_count),
        edgeCount: Number(row.edge_count),
        density: Number(row.density),
        maxPprScore: Number(row.max_ppr_score),
        severityScore: Number(row.severity_score),
        motifs: JSON.parse(String(row.motifs_json)) as RingMotif[],
        updatedAtMs: Number(row.updated_at_ms)
      });
    }
    stmt.free();
    return rings;
  }

  loadDecisions(limit = 50, actionFilter?: RiskAction): RiskDecision[] {
    const sql = actionFilter
      ? 'SELECT * FROM decisions WHERE action = ? ORDER BY timestamp_ms DESC LIMIT ?'
      : 'SELECT * FROM decisions ORDER BY timestamp_ms DESC LIMIT ?';
    const stmt = this.db.prepare(sql);
    stmt.bind(actionFilter ? [actionFilter, limit] : [limit]);
    const items: RiskDecision[] = [];
    while (stmt.step()) {
      items.push(this.hydrateDecisionRow(stmt.getAsObject()));
    }
    stmt.free();
    return items;
  }

  loadDecisionById(decisionId: string): RiskDecision | null {
    const stmt = this.db.prepare('SELECT * FROM decisions WHERE decision_id = ?');
    stmt.bind([decisionId]);
    const decision = stmt.step() ? this.hydrateDecisionRow(stmt.getAsObject()) : null;
    stmt.free();
    return decision;
  }

  loadAllFeatureVectors(): FeatureVector[] {
    const stmt = this.db.prepare('SELECT features_json FROM decisions');
    const vectors: FeatureVector[] = [];
    while (stmt.step()) {
      vectors.push(JSON.parse(String(stmt.getAsObject().features_json)) as FeatureVector);
    }
    stmt.free();
    return vectors;
  }

  loadLatestModelSnapshot(): IsolationModelSnapshot | null {
    const stmt = this.db.prepare(
      'SELECT snapshot_json FROM model_snapshots ORDER BY id DESC LIMIT 1'
    );
    const snapshot = stmt.step()
      ? (JSON.parse(String(stmt.getAsObject().snapshot_json)) as IsolationModelSnapshot)
      : null;
    stmt.free();
    return snapshot;
  }

  countDecisions(): number {
    const stmt = this.db.prepare('SELECT COUNT(*) AS cnt FROM decisions');
    const count = stmt.step() ? Number(stmt.getAsObject().cnt) : 0;
    stmt.free();
    return count;
  }

  close(): void {
    this.flush();
    this.db.close();
  }

  private hydrateDecisionRow(row: Record<string, unknown>): RiskDecision {
    return {
      decisionId: String(row.decision_id),
      eventId: String(row.event_id),
      timestampMs: Number(row.timestamp_ms),
      accountId: String(row.account_id),
      cardHash: String(row.card_hash),
      deviceFp: String(row.device_fp),
      ipSubnet: String(row.ip_subnet),
      emailDomain: String(row.email_domain),
      amountCents: Number(row.amount_cents),
      currency: String(row.currency),
      score: Number(row.score),
      action: String(row.action) as RiskAction,
      ringId: row.ring_id ? String(row.ring_id) : null,
      pprRisk: Number(row.ppr_risk),
      isolationScore: Number(row.isolation_score),
      reasons: JSON.parse(String(row.reasons_json)) as ReasonContribution[],
      features: JSON.parse(String(row.features_json)) as FeatureVector,
      velocity: JSON.parse(String(row.velocity_json)) as VelocitySnapshot
    };
  }
}
