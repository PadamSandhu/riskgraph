import {
  FeatureVector,
  ReasonContribution,
  RISK_THRESHOLDS,
  RiskAction,
  SybilRing,
  VelocitySnapshot
} from '../shared/types';

export interface ExplanationInput {
  features: FeatureVector;
  isolationScore: number;
  ring: SybilRing | null;
  velocity: VelocitySnapshot;
}

export interface ExplanationOutput {
  score: number;
  action: RiskAction;
  reasons: ReasonContribution[];
}

export function scoreAndExplain(input: ExplanationInput): ExplanationOutput {
  const { features, isolationScore, ring, velocity } = input;
  const candidates: ReasonContribution[] = [];

  if (features.sharedAccountCount >= 2 || features.deviceDegree >= 2) {
    const excess = Math.max(features.sharedAccountCount - 1, features.deviceDegree - 1);
    const pts = Math.min(28, Math.round(excess * 7));
    if (pts > 0) {
      candidates.push({
        code: 'SHARED_DEVICE_RING',
        label: 'Shared Device / Infrastructure Ring',
        points: pts,
        metricValue: features.sharedAccountCount,
        detail: `${features.sharedAccountCount} accounts linked across shared device or subnet`
      });
    }
  }

  if (features.maxPprRisk > 0.02) {
    const pts = Math.min(30, Math.round(features.maxPprRisk * 34));
    if (pts > 0) {
      candidates.push({
        code: 'PAGERANK_CONTAGION_HIGH',
        label: 'Personalized PageRank Contagion',
        points: pts,
        metricValue: Number(features.maxPprRisk.toFixed(4)),
        detail: `Graph contagion score ${(features.maxPprRisk * 100).toFixed(1)}% from confirmed fraud seeds`
      });
    }
  }

  const peakZ = Math.max(
    features.accountVelocityZ,
    features.ipVelocityZ,
    velocity.device.zScore
  );
  if (peakZ >= 1.5) {
    const pts = Math.min(22, Math.round((peakZ - 1.0) * 5.2));
    if (pts > 0) {
      candidates.push({
        code: 'VELOCITY_ZSCORE_SPIKE',
        label: 'Welford Velocity Z-Score Spike',
        points: pts,
        metricValue: Number(peakZ.toFixed(2)),
        detail: `Streaming burst z-score reached ${peakZ.toFixed(2)} sigma in sliding window`
      });
    }
  }

  if (isolationScore > 0.5) {
    const excessIso = (isolationScore - 0.5) * 2;
    const pts = Math.min(24, Math.round(excessIso * 30));
    if (pts > 0) {
      candidates.push({
        code: 'ISOLATION_OUTLIER',
        label: 'Isolation Forest Path Outlier',
        points: pts,
        metricValue: Number(isolationScore.toFixed(4)),
        detail: `Anomaly score ${isolationScore.toFixed(3)} indicates shallow random tree isolation`
      });
    }
  }

  if (ring && ring.cardCount >= 4 && ring.subnetCount <= 2) {
    const pts = Math.min(12, Math.round(ring.cardCount * 1.5));
    candidates.push({
      code: 'SUBNET_CONCENTRATION',
      label: 'Subnet Card Farm Concentration',
      points: pts,
      metricValue: ring.cardCount,
      detail: `${ring.cardCount} cards concentrated across ${ring.subnetCount} IP subnet(s)`
    });
  }

  if (ring) {
    const starMotif = ring.motifs.find((m) => m.type === 'STAR_BURST');
    if (starMotif) {
      const pts = Math.min(12, Math.round(starMotif.score * 12));
      if (pts > 0) {
        candidates.push({
          code: 'STAR_BURST_FANOUT',
          label: 'Star-Burst Hub Fan-Out',
          points: pts,
          metricValue: starMotif.score,
          detail: starMotif.summary
        });
      }
    }
  }

  if (features.instrumentHopRate >= 4) {
    const pts = Math.min(12, Math.round((features.instrumentHopRate - 3) * 3));
    if (pts > 0) {
      candidates.push({
        code: 'INSTRUMENT_HOPPING',
        label: 'Rapid Instrument Hopping',
        points: pts,
        metricValue: features.instrumentHopRate,
        detail: `Account cycled ${features.instrumentHopRate} distinct payment cards and subnets`
      });
    }
  }

  candidates.sort((a, b) => b.points - a.points || a.code.localeCompare(b.code));

  let rawSum = 0;
  for (const item of candidates) {
    rawSum += item.points;
  }

  if (rawSum > 100) {
    let excess = rawSum - 100;
    for (let i = candidates.length - 1; i >= 0 && excess > 0; i -= 1) {
      const reduction = Math.min(candidates[i].points, excess);
      candidates[i].points -= reduction;
      excess -= reduction;
    }
  }

  const finalReasons = candidates.filter((item) => item.points > 0);
  const score = finalReasons.reduce((sum, item) => sum + item.points, 0);

  let action: RiskAction = 'allow';
  if (score >= RISK_THRESHOLDS.block) {
    action = 'block';
  } else if (score >= RISK_THRESHOLDS.challenge) {
    action = 'challenge';
  }

  return { score, action, reasons: finalReasons };
}
