import { test } from 'uvu';
import * as assert from 'uvu/assert';
import { solveForceLayout } from '../src/layout/force-solver';
import { scoreAndExplain } from '../src/ml/explainer';
import { EntityEdge, EntityNode, SybilRing, VelocitySnapshot } from '../src/shared/types';

function makeVelocity(z: number): VelocitySnapshot {
  const base = { count: 5, mean: 10000, variance: 40000, stdDev: 200, zScore: z, windowCount: 6 };
  return { account: base, ipSubnet: base, device: base, card: base };
}

test('scoreAndExplain enforces exact additive sum of reason points to composite score', () => {
  const ring: SybilRing = {
    ringId: 'ring_001',
    pattern: 'SHARED_DEVICE_RING',
    nodeIds: ['account:a1', 'account:a2', 'device_fp:d1'],
    accountCount: 6,
    deviceCount: 1,
    cardCount: 6,
    subnetCount: 1,
    edgeCount: 12,
    density: 0.6,
    maxPprScore: 0.25,
    severityScore: 88,
    motifs: [
      { type: 'STAR_BURST', anchorId: 'device_fp:d1', score: 0.9, memberIds: ['device_fp:d1'], summary: 'Hub device fans out to 6 accounts' }
    ],
    updatedAtMs: 1700000000000
  };

  const extreme = scoreAndExplain({
    features: { amountLog: 6.5, accountVelocityZ: 6.2, ipVelocityZ: 5.1, deviceDegree: 6, sharedAccountCount: 6, maxPprRisk: 0.92, jaccardOverlap: 0.85, instrumentHopRate: 7 },
    isolationScore: 0.89,
    ring,
    velocity: makeVelocity(6.2)
  });

  const sumExtreme = extreme.reasons.reduce((sum, item) => sum + item.points, 0);
  assert.is(sumExtreme, extreme.score);
  assert.ok(extreme.score <= 100);
  assert.is(extreme.action, 'block');
});

test('scoreAndExplain maps allow, challenge, and block thresholds accurately', () => {
  const low = scoreAndExplain({
    features: { amountLog: 3.1, accountVelocityZ: 0.2, ipVelocityZ: 0.1, deviceDegree: 1, sharedAccountCount: 1, maxPprRisk: 0, jaccardOverlap: 0, instrumentHopRate: 2 },
    isolationScore: 0.41,
    ring: null,
    velocity: makeVelocity(0.2)
  });
  assert.is(low.action, 'allow');
  assert.is(low.score, 0);

  const mid = scoreAndExplain({
    features: { amountLog: 4.9, accountVelocityZ: 3.5, ipVelocityZ: 2.0, deviceDegree: 3, sharedAccountCount: 4, maxPprRisk: 0.45, jaccardOverlap: 0.4, instrumentHopRate: 2 },
    isolationScore: 0.62,
    ring: null,
    velocity: makeVelocity(3.5)
  });
  assert.is(mid.action, 'challenge');
  assert.is(mid.reasons.reduce((sum, r) => sum + r.points, 0), mid.score);
});

test('solveForceLayout converges to finite bounded coordinates with no overlap', () => {
  const nodes: EntityNode[] = [
    { id: 'device_fp:d1', type: 'device_fp', value: 'd1', degree: 4, weightedDegree: 4, pprScore: 0.2, label: null, firstSeenMs: 1, lastSeenMs: 2 },
    { id: 'account:a1', type: 'account', value: 'a1', degree: 1, weightedDegree: 1, pprScore: 0.3, label: 'fraud', firstSeenMs: 1, lastSeenMs: 2 },
    { id: 'account:a2', type: 'account', value: 'a2', degree: 1, weightedDegree: 1, pprScore: 0.1, label: null, firstSeenMs: 1, lastSeenMs: 2 },
    { id: 'card_hash:c1', type: 'card_hash', value: 'c1', degree: 1, weightedDegree: 1, pprScore: 0.05, label: null, firstSeenMs: 1, lastSeenMs: 2 }
  ];
  const edges: EntityEdge[] = [
    { id: 'e1', source: 'device_fp:d1', target: 'account:a1', baseWeight: 1.5, decayedWeight: 1.5, count: 1, firstSeenMs: 1, lastSeenMs: 2 },
    { id: 'e2', source: 'device_fp:d1', target: 'account:a2', baseWeight: 1.5, decayedWeight: 1.5, count: 1, firstSeenMs: 1, lastSeenMs: 2 },
    { id: 'e3', source: 'account:a1', target: 'card_hash:c1', baseWeight: 1.2, decayedWeight: 1.2, count: 1, firstSeenMs: 1, lastSeenMs: 2 }
  ];

  const layout1 = solveForceLayout(nodes, edges, { width: 640, height: 400, padding: 30 });
  const layout2 = solveForceLayout(nodes, edges, { width: 640, height: 400, padding: 30 });

  assert.equal(layout1, layout2);
  assert.is(layout1.nodes.length, 4);
  assert.is(layout1.edges.length, 3);

  for (const item of layout1.nodes) {
    assert.ok(Number.isFinite(item.x) && Number.isFinite(item.y));
    assert.ok(item.x >= 30 && item.x <= 610 && item.y >= 30 && item.y <= 370);
  }

  for (let i = 0; i < layout1.nodes.length; i += 1) {
    for (let j = i + 1; j < layout1.nodes.length; j += 1) {
      assert.ok(Math.hypot(layout1.nodes[i].x - layout1.nodes[j].x, layout1.nodes[i].y - layout1.nodes[j].y) > 10);
    }
  }
});

test('solveForceLayout handles empty node list safely', () => {
  const layout = solveForceLayout([], []);
  assert.is(layout.nodes.length, 0);
  assert.is(layout.edges.length, 0);
  assert.is(layout.iterations, 0);
});

test.run();
