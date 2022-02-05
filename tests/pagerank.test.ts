import { test } from 'uvu';
import * as assert from 'uvu/assert';
import { EntityGraph } from '../src/graph/entity-graph';
import { computePersonalizedPageRank } from '../src/graph/pagerank';

test('Personalized PageRank conserves total probability mass equal to 1.0', () => {
  const graph = new EntityGraph();
  const now = 1700000000000;

  graph.upsertNode('account', 'a1', now, 'fraud');
  graph.upsertNode('device_fp', 'd1', now);
  graph.upsertNode('account', 'a2', now);
  graph.upsertNode('card_hash', 'c2', now);
  graph.upsertNode('account', 'a3', now);

  graph.addEdge('account:a1', 'device_fp:d1', 1.5, now);
  graph.addEdge('device_fp:d1', 'account:a2', 1.5, now);
  graph.addEdge('account:a2', 'card_hash:c2', 1.2, now);
  graph.addEdge('card_hash:c2', 'account:a3', 1.2, now);

  const result = computePersonalizedPageRank(graph, { nowMs: now });
  assert.ok(Math.abs(result.totalMass - 1.0) < 1e-6);
  assert.ok(result.residual < 1e-7);
  assert.equal(result.seedIds, ['account:a1']);
});

test('Personalized PageRank contagion decays monotonically with graph distance from seed', () => {
  const graph = new EntityGraph();
  const now = 1700000000000;

  graph.upsertNode('account', 'seed', now, 'fraud');
  graph.upsertNode('device_fp', 'hop1', now);
  graph.upsertNode('account', 'hop2', now);
  graph.upsertNode('card_hash', 'hop3', now);
  graph.upsertNode('account', 'isolated', now);

  graph.addEdge('account:seed', 'device_fp:hop1', 1.0, now);
  graph.addEdge('device_fp:hop1', 'account:hop2', 1.0, now);
  graph.addEdge('account:hop2', 'card_hash:hop3', 1.0, now);

  const result = computePersonalizedPageRank(graph, {
    alpha: 0.25,
    maxIterations: 120,
    tolerance: 1e-9,
    nowMs: now
  });

  const s0 = result.scores['account:seed'];
  const s1 = result.scores['device_fp:hop1'];
  const s2 = result.scores['account:hop2'];
  const s3 = result.scores['card_hash:hop3'];
  const sIso = result.scores['account:isolated'];

  assert.ok(s0 > s1);
  assert.ok(s1 > s2);
  assert.ok(s2 > s3);
  assert.is(sIso, 0);
});

test('Personalized PageRank splits teleportation mass across multiple fraud seeds', () => {
  const graph = new EntityGraph();
  const now = 1700000000000;

  graph.upsertNode('account', 'f1', now, 'fraud');
  graph.upsertNode('account', 'f2', now, 'fraud');
  graph.upsertNode('device_fp', 'd1', now);
  graph.upsertNode('device_fp', 'd2', now);

  graph.addEdge('account:f1', 'device_fp:d1', 1.0, now);
  graph.addEdge('account:f2', 'device_fp:d2', 1.0, now);

  const result = computePersonalizedPageRank(graph, { nowMs: now });
  assert.is(result.seedIds.length, 2);
  assert.ok(Math.abs(result.scores['account:f1'] - result.scores['account:f2']) < 1e-6);
  assert.ok(Math.abs(result.scores['device_fp:d1'] - result.scores['device_fp:d2']) < 1e-6);
  assert.ok(Math.abs(result.totalMass - 1.0) < 1e-6);
});

test('Personalized PageRank falls back cleanly when no fraud seeds exist', () => {
  const graph = new EntityGraph();
  const now = 1700000000000;

  graph.upsertNode('account', 'n1', now, 'legit');
  graph.upsertNode('device_fp', 'd1', now);
  graph.addEdge('account:n1', 'device_fp:d1', 1.0, now);

  const result = computePersonalizedPageRank(graph, { nowMs: now });
  assert.is(result.seedIds.length, 0);
  assert.ok(Math.abs(result.totalMass - 1.0) < 1e-6);
  assert.ok(Math.abs(result.scores['account:n1'] - 0.5) < 1e-5);
});

test.run();
