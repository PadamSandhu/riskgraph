import { EntityType, RingMotif } from '../shared/types';
import { EntityGraph } from './entity-graph';

export function detectStarBurstMotifs(
  graph: EntityGraph,
  componentNodeIds: string[],
  minFanout = 4
): RingMotif[] {
  const motifs: RingMotif[] = [];
  const componentSet = new Set(componentNodeIds);

  for (const nodeId of componentNodeIds) {
    const node = graph.getNode(nodeId);
    if (!node) {
      continue;
    }
    if (node.type !== 'device_fp' && node.type !== 'ip_subnet' && node.type !== 'account') {
      continue;
    }
    const neighbors = graph
      .getNeighbors(nodeId)
      .filter((entry) => componentSet.has(entry.node.id));
    const connectedAccounts = neighbors.filter((entry) => entry.node.type === 'account');
    const uniqueNeighbors = neighbors.map((entry) => entry.node.id);

    const isAccountBurst = node.type === 'account' && neighbors.length >= minFanout + 2;
    const isInfraBurst =
      (node.type === 'device_fp' || node.type === 'ip_subnet') &&
      connectedAccounts.length >= minFanout;

    if (isAccountBurst || isInfraBurst) {
      const fanoutCount = node.type === 'account' ? neighbors.length : connectedAccounts.length;
      const score = Math.min(1, fanoutCount / (minFanout * 2));
      motifs.push({
        type: 'STAR_BURST',
        anchorId: node.id,
        score: Number(score.toFixed(4)),
        memberIds: [node.id, ...uniqueNeighbors.slice(0, 16)],
        summary: `${node.type} ${node.value} fans out to ${fanoutCount} linked entities`
      });
    }
  }
  return motifs;
}

export function detectInstrumentHoppingMotifs(
  graph: EntityGraph,
  componentNodeIds: string[],
  windowMs = 60 * 60 * 1000,
  minHops = 3
): RingMotif[] {
  const motifs: RingMotif[] = [];
  const componentSet = new Set(componentNodeIds);

  for (const nodeId of componentNodeIds) {
    const node = graph.getNode(nodeId);
    if (!node || (node.type !== 'account' && node.type !== 'device_fp')) {
      continue;
    }
    const neighbors = graph
      .getNeighbors(nodeId)
      .filter((entry) => componentSet.has(entry.node.id));
    const rapidInstruments = neighbors.filter((entry) => {
      const isInstrument =
        entry.node.type === 'card_hash' || entry.node.type === 'ip_subnet';
      const withinWindow = entry.edge.lastSeenMs - node.firstSeenMs <= windowMs;
      return isInstrument && withinWindow;
    });

    if (rapidInstruments.length >= minHops) {
      const score = Math.min(1, rapidInstruments.length / (minHops * 2));
      motifs.push({
        type: 'INSTRUMENT_HOPPING',
        anchorId: node.id,
        score: Number(score.toFixed(4)),
        memberIds: [node.id, ...rapidInstruments.map((item) => item.node.id)],
        summary: `${node.value} cycled ${rapidInstruments.length} cards/subnets within ${Math.round(
          windowMs / 60000
        )}m`
      });
    }
  }
  return motifs;
}

export function detectJaccardOverlapMotifs(
  graph: EntityGraph,
  componentNodeIds: string[],
  minJaccard = 0.5
): RingMotif[] {
  const motifs: RingMotif[] = [];
  const infraTypes: EntityType[] = ['device_fp', 'ip_subnet', 'card_hash', 'email_domain'];
  const accounts = componentNodeIds.filter((id) => {
    const node = graph.getNode(id);
    return node && node.type === 'account';
  });

  const capped = accounts.slice(0, 32);
  let bestPair: { a: string; b: string; sim: number } | null = null;
  let highOverlapCount = 0;

  for (let i = 0; i < capped.length; i += 1) {
    for (let j = i + 1; j < capped.length; j += 1) {
      const sim = graph.jaccardSimilarity(capped[i], capped[j], infraTypes);
      if (sim >= minJaccard) {
        highOverlapCount += 1;
        if (!bestPair || sim > bestPair.sim) {
          bestPair = { a: capped[i], b: capped[j], sim };
        }
      }
    }
  }

  if (bestPair) {
    motifs.push({
      type: 'JACCARD_OVERLAP',
      anchorId: bestPair.a,
      score: Number(bestPair.sim.toFixed(4)),
      memberIds: [bestPair.a, bestPair.b],
      summary: `${highOverlapCount} account pairs share >= ${(minJaccard * 100).toFixed(
        0
      )}% infrastructure overlap (peak ${(bestPair.sim * 100).toFixed(0)}%)`
    });
  }

  return motifs;
}

export function detectComponentMotifs(
  graph: EntityGraph,
  componentNodeIds: string[]
): RingMotif[] {
  const starBursts = detectStarBurstMotifs(graph, componentNodeIds);
  const hops = detectInstrumentHoppingMotifs(graph, componentNodeIds);
  const jaccard = detectJaccardOverlapMotifs(graph, componentNodeIds);
  return [...starBursts, ...hops, ...jaccard].sort((a, b) => b.score - a.score);
}
