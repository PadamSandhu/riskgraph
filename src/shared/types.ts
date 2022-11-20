export type EntityType =
  | 'account'
  | 'card_hash'
  | 'device_fp'
  | 'ip_subnet'
  | 'email_domain';

export type RiskAction = 'allow' | 'challenge' | 'block';

export type LabelKind = 'fraud' | 'legit';

export type ReasonCode =
  | 'SHARED_DEVICE_RING'
  | 'PAGERANK_CONTAGION_HIGH'
  | 'VELOCITY_ZSCORE_SPIKE'
  | 'ISOLATION_OUTLIER'
  | 'SUBNET_CONCENTRATION'
  | 'STAR_BURST_FANOUT'
  | 'INSTRUMENT_HOPPING';

export type RingPattern =
  | 'SHARED_DEVICE_RING'
  | 'SUBNET_CARD_FARM'
  | 'FANOUT_BURST'
  | 'INSTRUMENT_HOPPING'
  | 'DENSE_BIPARTITE_CLUSTER';

export interface RiskEventInput {
  eventId?: string;
  timestampMs?: number;
  accountId: string;
  cardHash: string;
  deviceFp: string;
  ipAddress: string;
  emailDomain: string;
  amountCents: number;
  currency?: string;
  merchantId?: string;
}

export interface NormalizedEvent {
  eventId: string;
  timestampMs: number;
  accountId: string;
  cardHash: string;
  deviceFp: string;
  ipAddress: string;
  ipSubnet: string;
  emailDomain: string;
  amountCents: number;
  currency: string;
  merchantId: string;
}

export interface EntityNode {
  id: string;
  type: EntityType;
  value: string;
  degree: number;
  weightedDegree: number;
  pprScore: number;
  label: LabelKind | null;
  firstSeenMs: number;
  lastSeenMs: number;
}

export interface EntityEdge {
  id: string;
  source: string;
  target: string;
  baseWeight: number;
  decayedWeight: number;
  count: number;
  firstSeenMs: number;
  lastSeenMs: number;
}

export interface RingMotif {
  type: 'STAR_BURST' | 'INSTRUMENT_HOPPING' | 'JACCARD_OVERLAP';
  anchorId: string;
  score: number;
  memberIds: string[];
  summary: string;
}

export interface SybilRing {
  ringId: string;
  pattern: RingPattern;
  nodeIds: string[];
  accountCount: number;
  deviceCount: number;
  cardCount: number;
  subnetCount: number;
  edgeCount: number;
  density: number;
  maxPprScore: number;
  severityScore: number;
  motifs: RingMotif[];
  updatedAtMs: number;
}

export interface SubgraphPayload {
  ring: SybilRing;
  nodes: EntityNode[];
  edges: EntityEdge[];
}

export interface PageRankOptions {
  alpha?: number;
  maxIterations?: number;
  tolerance?: number;
  nowMs?: number;
}

export interface PageRankResult {
  scores: Record<string, number>;
  iterations: number;
  residual: number;
  totalMass: number;
  seedIds: string[];
}

export interface FeatureVector {
  amountLog: number;
  accountVelocityZ: number;
  ipVelocityZ: number;
  deviceDegree: number;
  sharedAccountCount: number;
  maxPprRisk: number;
  jaccardOverlap: number;
  instrumentHopRate: number;
}

export interface VelocityStats {
  count: number;
  mean: number;
  variance: number;
  stdDev: number;
  zScore: number;
  windowCount: number;
}

export interface VelocitySnapshot {
  account: VelocityStats;
  ipSubnet: VelocityStats;
  device: VelocityStats;
  card: VelocityStats;
}

export interface ReasonContribution {
  code: ReasonCode;
  label: string;
  points: number;
  metricValue: number;
  detail: string;
}

export interface RiskDecision {
  decisionId: string;
  eventId: string;
  timestampMs: number;
  accountId: string;
  cardHash: string;
  deviceFp: string;
  ipSubnet: string;
  emailDomain: string;
  amountCents: number;
  currency: string;
  score: number;
  action: RiskAction;
  ringId: string | null;
  pprRisk: number;
  isolationScore: number;
  reasons: ReasonContribution[];
  features: FeatureVector;
  velocity: VelocitySnapshot;
}

export interface FraudLabel {
  labelId: string;
  entityId: string;
  label: LabelKind;
  source: string;
  notes: string;
  createdAtMs: number;
}

export interface AlertBroadcast {
  type: 'risk_alert' | 'ppr_update' | 'model_retrained';
  timestampMs: number;
  decision?: RiskDecision;
  affectedRingIds?: string[];
  sampleCount?: number;
}

export interface IsolationTreeNode {
  splitFeature: number;
  splitValue: number;
  left: IsolationTreeNode | null;
  right: IsolationTreeNode | null;
  size: number;
}

export interface IsolationModelSnapshot {
  version: number;
  seed: number;
  numTrees: number;
  sampleSize: number;
  trainedOnCount: number;
  trainedAtMs: number;
  trees: IsolationTreeNode[];
}

export interface EngineStats {
  nodeCount: number;
  edgeCount: number;
  ringCount: number;
  decisionCount: number;
  fraudSeedCount: number;
  modelTrainedCount: number;
  lastPprIterations: number;
  lastPprResidual: number;
}

export const ENTITY_TYPES: EntityType[] = [
  'account',
  'card_hash',
  'device_fp',
  'ip_subnet',
  'email_domain'
];

export const ENTITY_COLORS: Record<EntityType, string> = {
  account: '#2563eb',
  card_hash: '#d97706',
  device_fp: '#e11d48',
  ip_subnet: '#7c3aed',
  email_domain: '#059669'
};

export const RISK_THRESHOLDS = {
  challenge: 40,
  block: 75
};

export const DEFAULT_DECAY_HALF_LIFE_MS = 24 * 60 * 60 * 1000;
