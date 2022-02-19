import { EntityGraph, makeEntityId } from '../graph/entity-graph';
import { EntityType, FeatureVector, NormalizedEvent, VelocitySnapshot } from '../shared/types';

export function extractFeatureVector(
  event: NormalizedEvent,
  graph: EntityGraph,
  velocity: VelocitySnapshot,
  pprSeedCount: number
): FeatureVector {
  const accountId = makeEntityId('account', event.accountId);
  const deviceId = makeEntityId('device_fp', event.deviceFp);
  const subnetId = makeEntityId('ip_subnet', event.ipSubnet);
  const cardId = makeEntityId('card_hash', event.cardHash);
  const domainId = makeEntityId('email_domain', event.emailDomain);

  const deviceAccounts = graph.getNeighborsByType(deviceId, 'account');
  const subnetAccounts = graph.getNeighborsByType(subnetId, 'account');

  const sharedAccounts = new Set<string>();
  for (const acc of deviceAccounts) {
    sharedAccounts.add(acc.id);
  }
  for (const acc of subnetAccounts) {
    sharedAccounts.add(acc.id);
  }

  const entityIds = [accountId, cardId, deviceId, subnetId, domainId];
  let maxRawPpr = 0;
  for (const id of entityIds) {
    const node = graph.getNode(id);
    if (node && node.pprScore > maxRawPpr) {
      maxRawPpr = node.pprScore;
    }
  }
  const maxPprRisk =
    pprSeedCount > 0
      ? Math.min(1, maxRawPpr * Math.max(1, pprSeedCount) * 3.5)
      : 0;

  const infraTypes: EntityType[] = ['device_fp', 'ip_subnet', 'card_hash', 'email_domain'];
  let peakJaccard = 0;
  for (const peer of sharedAccounts) {
    if (peer === accountId) {
      continue;
    }
    const sim = graph.jaccardSimilarity(accountId, peer, infraTypes);
    if (sim > peakJaccard) {
      peakJaccard = sim;
    }
  }

  const accountCards = graph.getNeighborsByType(accountId, 'card_hash').length;
  const accountSubnets = graph.getNeighborsByType(accountId, 'ip_subnet').length;
  const instrumentHopRate = accountCards + accountSubnets;

  return {
    amountLog: Number(Math.log1p(event.amountCents / 100).toFixed(4)),
    accountVelocityZ: Number(Math.max(0, velocity.account.zScore).toFixed(4)),
    ipVelocityZ: Number(Math.max(0, velocity.ipSubnet.zScore).toFixed(4)),
    deviceDegree: deviceAccounts.length,
    sharedAccountCount: Math.max(1, sharedAccounts.size),
    maxPprRisk: Number(maxPprRisk.toFixed(6)),
    jaccardOverlap: Number(peakJaccard.toFixed(4)),
    instrumentHopRate
  };
}
