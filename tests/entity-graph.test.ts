import { test } from 'uvu';
import * as assert from 'uvu/assert';
import {
  EntityGraph,
  extractIpSubnet,
  makeEntityId,
  normalizeRiskEvent
} from '../src/graph/entity-graph';
import {
  detectInstrumentHoppingMotifs,
  detectJaccardOverlapMotifs,
  detectStarBurstMotifs
} from '../src/graph/motifs';
import { extractSybilRings } from '../src/graph/ring-detector';
import { UnionFind } from '../src/graph/union-find';

test('UnionFind merges components and extracts sorted clusters', () => {
  const uf = new UnionFind(['a', 'b', 'c', 'd', 'e']);
  uf.union('a', 'b');
  uf.union('b', 'c');
  uf.union('d', 'e');

  assert.is(uf.connected('a', 'c'), true);
  assert.is(uf.connected('a', 'd'), false);
  assert.is(uf.componentSize('b'), 3);

  const components = uf.extractComponents(2);
  assert.is(components.length, 2);
  assert.equal(components[0], ['a', 'b', 'c']);
  assert.equal(components[1], ['d', 'e']);
});

test('EntityGraph normalizes IPv4 and IPv6 subnets and ingests heterogeneous edges', () => {
  assert.is(extractIpSubnet('198.51.100.42'), '198.51.100.0/24');
  assert.is(extractIpSubnet('2001:db8:85a3:0:0:8a2e:370:7334'), '2001:db8:85a3::/48');

  const graph = new EntityGraph();
  const evt = normalizeRiskEvent({
    timestampMs: 1700000000000,
    accountId: 'acct_101',
    cardHash: 'card_abc',
    deviceFp: 'dev_xyz',
    ipAddress: '198.51.100.77',
    emailDomain: 'nordicmail.example',
    amountCents: 4500
  });

  const { touchedNodes, touchedEdges } = graph.ingestEvent(evt);
  assert.is(touchedNodes.length, 5);
  assert.is(touchedEdges.length, 6);
  assert.ok(graph.getNode(makeEntityId('ip_subnet', '198.51.100.0/24')));
});

test('EntityGraph applies exponential half-life temporal edge decay', () => {
  const halfLife = 10000;
  const graph = new EntityGraph(halfLife);
  const t0 = 1000000;
  const edge = graph.addEdge('account:a1', 'device_fp:d1', 2.0, t0);

  const atHalfLife = graph.computeDecayedWeight(edge, t0 + halfLife);
  const atTwoHalfLives = graph.computeDecayedWeight(edge, t0 + halfLife * 2);

  assert.ok(Math.abs(atHalfLife - 1.0) < 1e-6);
  assert.ok(Math.abs(atTwoHalfLives - 0.5) < 1e-6);
});

test('detectStarBurstMotifs flags hub device shared by multiple accounts', () => {
  const graph = new EntityGraph();
  const now = 1700000000000;
  for (let i = 1; i <= 5; i += 1) {
    graph.ingestEvent(
      normalizeRiskEvent({
        timestampMs: now + i * 1000,
        accountId: `acct_star_${i}`,
        cardHash: `card_star_${i}`,
        deviceFp: 'dev_hub_01',
        ipAddress: `198.51.100.${i}`,
        emailDomain: 'relay.example',
        amountCents: 15000
      })
    );
  }
  const nodeIds = graph.getAllNodes().map((n) => n.id);
  const motifs = detectStarBurstMotifs(graph, nodeIds, 4);
  assert.ok(motifs.length >= 1);
  assert.is(motifs[0].type, 'STAR_BURST');
  assert.is(motifs[0].anchorId, 'device_fp:dev_hub_01');
});

test('detectInstrumentHoppingMotifs and detectJaccardOverlapMotifs identify fraud patterns', () => {
  const graph = new EntityGraph();
  const now = 1700000000000;

  for (let i = 1; i <= 4; i += 1) {
    graph.ingestEvent(
      normalizeRiskEvent({
        timestampMs: now + i * 30000,
        accountId: 'acct_hop_1',
        cardHash: `card_hop_${i}`,
        deviceFp: 'dev_shared_99',
        ipAddress: `203.0.113.${i}`,
        emailDomain: 'temp.example',
        amountCents: 22000
      })
    );
  }

  graph.ingestEvent(
    normalizeRiskEvent({
      timestampMs: now + 150000,
      accountId: 'acct_hop_2',
      cardHash: 'card_hop_1',
      deviceFp: 'dev_shared_99',
      ipAddress: '203.0.113.1',
      emailDomain: 'temp.example',
      amountCents: 21000
    })
  );

  const nodeIds = graph.getAllNodes().map((n) => n.id);
  const hopMotifs = detectInstrumentHoppingMotifs(graph, nodeIds);
  const jaccardMotifs = detectJaccardOverlapMotifs(graph, nodeIds, 0.5);

  assert.ok(hopMotifs.some((m) => m.anchorId === 'account:acct_hop_1'));
  assert.ok(jaccardMotifs.length >= 1);
  assert.ok(jaccardMotifs[0].score >= 0.5);
});

test('extractSybilRings isolates shared-device ring from clean independent events', () => {
  const graph = new EntityGraph();
  const now = 1700000000000;

  for (let i = 1; i <= 3; i += 1) {
    graph.ingestEvent(
      normalizeRiskEvent({
        timestampMs: now + i * 10000,
        accountId: `acct_clean_${i}`,
        cardHash: `card_clean_${i}`,
        deviceFp: `dev_clean_${i}`,
        ipAddress: `198.18.${i}.10`,
        emailDomain: `clean${i}.example`,
        amountCents: 3000
      })
    );
  }

  for (let i = 1; i <= 6; i += 1) {
    graph.ingestEvent(
      normalizeRiskEvent({
        timestampMs: now + 50000 + i * 5000,
        accountId: `acct_ring_${i}`,
        cardHash: `card_ring_${i}`,
        deviceFp: 'dev_shared_ring',
        ipAddress: '198.51.100.88',
        emailDomain: 'dropmail.example',
        amountCents: 45000
      })
    );
  }

  const rings = extractSybilRings(graph, now + 90000);
  assert.is(rings.length, 1);
  assert.is(rings[0].pattern, 'SHARED_DEVICE_RING');
  assert.is(rings[0].accountCount, 6);
  assert.is(rings[0].deviceCount, 1);
  assert.ok(rings[0].severityScore >= 50);
});

test.run();
