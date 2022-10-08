import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { test } from 'uvu';
import * as assert from 'uvu/assert';
import { ForceGraphSvg } from '../src/components/ForceGraphSvg';
import { LiveAlertTicker } from '../src/components/LiveAlertTicker';
import { ReasonWaterfall } from '../src/components/ReasonWaterfall';
import { RingSummaryTable } from '../src/components/RingSummaryTable';
import DecisionDetailPage from '../src/pages/decisions/[id]';
import StudioPage from '../src/pages/index';
import RingDetailPage from '../src/pages/rings/[id]';
import { EngineStats, EntityEdge, EntityNode, RiskDecision, SubgraphPayload, SybilRing } from '../src/shared/types';

const sampleNodes: EntityNode[] = [
  { id: 'device_fp:dev_emu_9941', type: 'device_fp', value: 'dev_emu_9941', degree: 3, weightedDegree: 4.5, pprScore: 0.24, label: null, firstSeenMs: 1700000000000, lastSeenMs: 1700000100000 },
  { id: 'account:acct_sybil_a1', type: 'account', value: 'acct_sybil_a1', degree: 2, weightedDegree: 2.7, pprScore: 0.36, label: 'fraud', firstSeenMs: 1700000000000, lastSeenMs: 1700000100000 },
  { id: 'card_hash:card_ring_a1', type: 'card_hash', value: 'card_ring_a1', degree: 1, weightedDegree: 1.2, pprScore: 0.12, label: null, firstSeenMs: 1700000000000, lastSeenMs: 1700000100000 }
];

const sampleEdges: EntityEdge[] = [
  { id: 'e_dev_acc', source: 'account:acct_sybil_a1', target: 'device_fp:dev_emu_9941', baseWeight: 1.5, decayedWeight: 1.5, count: 1, firstSeenMs: 1700000000000, lastSeenMs: 1700000100000 },
  { id: 'e_acc_card', source: 'account:acct_sybil_a1', target: 'card_hash:card_ring_a1', baseWeight: 1.2, decayedWeight: 1.2, count: 1, firstSeenMs: 1700000000000, lastSeenMs: 1700000100000 }
];

const sampleRing: SybilRing = {
  ringId: 'ring_f4a19901',
  pattern: 'SHARED_DEVICE_RING',
  nodeIds: sampleNodes.map((n) => n.id),
  accountCount: 6,
  deviceCount: 1,
  cardCount: 6,
  subnetCount: 1,
  edgeCount: 12,
  density: 0.65,
  maxPprScore: 0.36,
  severityScore: 89,
  motifs: [
    { type: 'STAR_BURST', anchorId: 'device_fp:dev_emu_9941', score: 0.85, memberIds: sampleNodes.map((n) => n.id), summary: 'device_fp dev_emu_9941 fans out to 6 linked entities' }
  ],
  updatedAtMs: 1700000100000
};

const sampleSubgraph: SubgraphPayload = { ring: sampleRing, nodes: sampleNodes, edges: sampleEdges };

const sampleDecision: RiskDecision = {
  decisionId: 'dec_9911aa22',
  eventId: 'evt_9911aa22',
  timestampMs: 1700000100000,
  accountId: 'acct_sybil_a1',
  cardHash: 'card_ring_a1',
  deviceFp: 'dev_emu_9941',
  ipSubnet: '198.51.100.0/24',
  emailDomain: 'fastdrop.example',
  amountCents: 65000,
  currency: 'USD',
  score: 84,
  action: 'block',
  ringId: sampleRing.ringId,
  pprRisk: 0.78,
  isolationScore: 0.76,
  reasons: [
    { code: 'PAGERANK_CONTAGION_HIGH', label: 'Personalized PageRank Contagion', points: 28, metricValue: 0.78, detail: 'Graph contagion score 78.0% from confirmed fraud seeds' },
    { code: 'SHARED_DEVICE_RING', label: 'Shared Device / Infrastructure Ring', points: 28, metricValue: 6, detail: '6 accounts linked across shared device or subnet' },
    { code: 'ISOLATION_OUTLIER', label: 'Isolation Forest Path Outlier', points: 16, metricValue: 0.76, detail: 'Anomaly score 0.760 indicates shallow random tree isolation' },
    { code: 'VELOCITY_ZSCORE_SPIKE', label: 'Welford Velocity Z-Score Spike', points: 12, metricValue: 3.4, detail: 'Streaming burst z-score reached 3.40 sigma in sliding window' }
  ],
  features: { amountLog: 6.47, accountVelocityZ: 3.4, ipVelocityZ: 2.9, deviceDegree: 6, sharedAccountCount: 6, maxPprRisk: 0.78, jaccardOverlap: 0.8, instrumentHopRate: 3 },
  velocity: {
    account: { count: 4, mean: 45000, variance: 12000, stdDev: 109.5, zScore: 3.4, windowCount: 4 },
    ipSubnet: { count: 6, mean: 42000, variance: 15000, stdDev: 122.4, zScore: 2.9, windowCount: 6 },
    device: { count: 6, mean: 42000, variance: 15000, stdDev: 122.4, zScore: 2.9, windowCount: 6 },
    card: { count: 1, mean: 65000, variance: 0, stdDev: 0, zScore: 0, windowCount: 1 }
  }
};

const sampleStats: EngineStats = {
  nodeCount: 42,
  edgeCount: 64,
  ringCount: 3,
  decisionCount: 28,
  fraudSeedCount: 2,
  modelTrainedCount: 28,
  lastPprIterations: 24,
  lastPprResidual: 0.00000004
};

test('ForceGraphSvg renders SVG edges, nodes, and entity legend via SSR', () => {
  const html = ReactDOMServer.renderToString(
    React.createElement(ForceGraphSvg, { nodes: sampleNodes, edges: sampleEdges, selectedNodeId: 'device_fp:dev_emu_9941' })
  );
  assert.ok(html.includes('<svg') && html.includes('<line') && html.includes('<circle'));
  assert.ok(html.includes('dev_emu_9941') && html.includes('pprHeatGlow'));
});

test('ReasonWaterfall renders additive reason contributions and score badge', () => {
  const html = ReactDOMServer.renderToString(
    React.createElement(ReasonWaterfall, { score: sampleDecision.score, action: sampleDecision.action, reasons: sampleDecision.reasons })
  ).replace(/<!-- -->/g, '');
  assert.ok(html.includes('PAGERANK_CONTAGION_HIGH') && html.includes('SHARED_DEVICE_RING'));
  assert.ok(html.includes('84/100') && html.includes('block'));
});

test('RingSummaryTable and LiveAlertTicker render cluster and alert rows', () => {
  const tableHtml = ReactDOMServer.renderToString(
    React.createElement(RingSummaryTable, { rings: [sampleRing], activeRingId: sampleRing.ringId })
  );
  assert.ok(tableHtml.includes('ring_f4a19901') && tableHtml.includes('SHARED_DEVICE_RING'));

  const tickerHtml = ReactDOMServer.renderToString(
    React.createElement(LiveAlertTicker, { decisions: [sampleDecision], wsConnected: true })
  );
  assert.ok(tickerHtml.includes('WS CONNECTED') && tickerHtml.includes('acct_sybil_a1'));
});

test('StudioPage renders full investigation workspace via ReactDOMServer', () => {
  const html = ReactDOMServer.renderToString(
    React.createElement(StudioPage, {
      initialRings: [sampleRing],
      initialDecisions: [sampleDecision],
      initialStats: sampleStats,
      initialSubgraph: sampleSubgraph
    })
  );
  assert.ok(html.includes('RISKGRAPH STUDIO') && html.includes('Sybil Ring Triage Queue'));
  assert.ok(html.includes('dec_9911aa22') && html.includes('42'));
});

test('RingDetailPage and DecisionDetailPage render SSR cleanly without Router context', () => {
  const ringHtml = ReactDOMServer.renderToString(
    React.createElement(RingDetailPage, { ringId: sampleRing.ringId, initialSubgraph: sampleSubgraph })
  );
  assert.ok(ringHtml.includes('SYBIL RING INVESTIGATION') && ringHtml.includes('STAR_BURST') && ringHtml.includes('Mark Fraud'));

  const decHtml = ReactDOMServer.renderToString(
    React.createElement(DecisionDetailPage, {
      decisionId: sampleDecision.decisionId,
      initialDecision: sampleDecision,
      initialSubgraph: { nodes: sampleNodes, edges: sampleEdges }
    })
  );
  assert.ok(decHtml.includes('DECISION INSPECTOR') && decHtml.includes('ISOLATION_OUTLIER') && decHtml.includes('Confirm Fraud'));
});

test.run();
