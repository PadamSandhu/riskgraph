import { test } from 'uvu';
import * as assert from 'uvu/assert';
import { normalizeRiskEvent } from '../src/graph/entity-graph';
import {
  averagePathLength,
  createPrng,
  IsolationForest
} from '../src/ml/isolation-forest';
import { VelocityEngine, WelfordAccumulator } from '../src/ml/velocity';

test('averagePathLength matches standard Isolation Forest harmonic bounds', () => {
  assert.is(averagePathLength(1), 0);
  assert.is(averagePathLength(2), 1);
  const c128 = averagePathLength(128);
  assert.ok(c128 > 8.5 && c128 < 9.5);
});

test('IsolationForest separates synthetic outliers (>0.70) from normal cluster (<0.48)', () => {
  const rng = createPrng(4242);
  const normalData: number[][] = [];
  for (let i = 0; i < 180; i += 1) {
    normalData.push([
      2.5 + (rng() - 0.5) * 0.6,
      0.2 + rng() * 0.4,
      0.2 + rng() * 0.4,
      rng() < 0.15 ? 2 : 1,
      rng() < 0.1 ? 2 : 1,
      rng() * 0.03,
      rng() * 0.05,
      rng() < 0.15 ? 2 : 1
    ]);
  }

  const forest = new IsolationForest({ numTrees: 80, sampleSize: 128, seed: 999 });
  forest.fit(normalData, 1700000000000);

  const normalProbe = [2.5, 0.3, 0.3, 1, 1, 0.01, 0.02, 1];
  const outlierProbe = [7.4, 6.8, 5.9, 9, 8, 0.85, 0.92, 7];

  const normalScore = forest.score(normalProbe);
  const outlierScore = forest.score(outlierProbe);

  assert.ok(normalScore >= 0 && normalScore <= 1);
  assert.ok(outlierScore >= 0 && outlierScore <= 1);
  assert.ok(normalScore < 0.48, `Expected normalScore < 0.48, got ${normalScore}`);
  assert.ok(outlierScore > 0.7, `Expected outlierScore > 0.70, got ${outlierScore}`);
});

test('IsolationForest snapshot export and reload produces identical predictions', () => {
  const model = IsolationForest.createDefaultBaseline(12345);
  const probe = [5.1, 3.2, 2.8, 4, 5, 0.45, 0.6, 4];
  const before = model.score(probe);

  const snapshot = model.exportSnapshot();
  const restored = IsolationForest.fromSnapshot(snapshot);
  const after = restored.score(probe);

  assert.is(before, after);
  assert.is(restored.getTrainedOnCount(), model.getTrainedOnCount());
});

test('WelfordAccumulator maintains numerical stability on large shifted streams', () => {
  const welford = new WelfordAccumulator();
  const offset = 1e9;
  welford.update(offset + 1);
  welford.update(offset + 2);
  welford.update(offset + 3);

  assert.is(welford.getCount(), 3);
  assert.ok(Math.abs(welford.getMean() - (offset + 2)) < 1e-6);
  assert.ok(Math.abs(welford.getSampleVariance() - 1.0) < 1e-6);
  assert.ok(Math.abs(welford.getStdDev() - 1.0) < 1e-6);
  assert.ok(Math.abs(welford.computeZScore(offset + 4) - 2.0) < 1e-6);
});

test('VelocityEngine detects sliding-window burst z-score spikes', () => {
  const velocity = new VelocityEngine(10 * 60 * 1000);
  const t0 = 1700000000000;

  let lastSnapshot = velocity.observeAndCompute(
    normalizeRiskEvent({
      timestampMs: t0,
      accountId: 'acct_burst',
      cardHash: 'c1',
      deviceFp: 'd1',
      ipAddress: '198.51.100.10',
      emailDomain: 'test.example',
      amountCents: 2000
    })
  );
  assert.ok(lastSnapshot.account.zScore < 1.5);

  for (let i = 1; i <= 6; i += 1) {
    lastSnapshot = velocity.observeAndCompute(
      normalizeRiskEvent({
        timestampMs: t0 + i * 5000,
        accountId: 'acct_burst',
        cardHash: `c${i + 1}`,
        deviceFp: 'd1',
        ipAddress: '198.51.100.10',
        emailDomain: 'test.example',
        amountCents: 2000 + i * 10000
      })
    );
  }

  assert.is(lastSnapshot.account.windowCount, 7);
  assert.ok(lastSnapshot.account.zScore >= 2.0);
});

test.run();
