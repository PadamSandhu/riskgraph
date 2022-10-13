import { RiskEngine } from '../src/server/engine';
import { RiskStore } from '../src/server/store';
import { RiskEventInput } from '../src/shared/types';

export interface SeedSummary {
  eventsScored: number;
  ringsDetected: number;
  fraudSeeds: number;
  blockedCount: number;
  challengedCount: number;
}

export function seedSyntheticCorpus(engine: RiskEngine, baseTimeMs = Date.now() - 3600 * 1000): SeedSummary {
  const normalDomains = [
    'nordicmail.example',
    'copperbank.example',
    'mapleledger.example',
    'harborpost.example'
  ];

  const events: RiskEventInput[] = [];

  for (let i = 1; i <= 12; i += 1) {
    events.push({
      eventId: `seed_norm_${i}`,
      timestampMs: baseTimeMs + i * 180000,
      accountId: `acct_norm_${100 + i}`,
      cardHash: `card_norm_${500 + i}`,
      deviceFp: `dev_clean_${700 + i}`,
      ipAddress: `198.18.${i}.25`,
      emailDomain: normalDomains[i % normalDomains.length],
      amountCents: 2400 + i * 350,
      currency: 'USD',
      merchantId: 'merch_retail_eu'
    });
  }

  for (let i = 1; i <= 6; i += 1) {
    events.push({
      eventId: `seed_ring_dev_${i}`,
      timestampMs: baseTimeMs + 2200000 + i * 12000,
      accountId: `acct_sybil_a${i}`,
      cardHash: `card_ring_a${i}`,
      deviceFp: 'dev_emu_9941',
      ipAddress: `198.51.100.${20 + (i % 2)}`,
      emailDomain: 'fastdrop.example',
      amountCents: 48900 + i * 1500,
      currency: 'USD',
      merchantId: 'merch_digital_goods'
    });
  }

  for (let i = 1; i <= 8; i += 1) {
    events.push({
      eventId: `seed_ring_farm_${i}`,
      timestampMs: baseTimeMs + 2600000 + i * 9000,
      accountId: `acct_farm_b${1 + (i % 3)}`,
      cardHash: `card_farm_0${i}`,
      deviceFp: `dev_farm_b${1 + (i % 2)}`,
      ipAddress: `203.0.113.${40 + (i % 4)}`,
      emailDomain: 'tempbox.example',
      amountCents: 31500 + i * 900,
      currency: 'USD',
      merchantId: 'merch_giftcards'
    });
  }

  for (let i = 1; i <= 5; i += 1) {
    events.push({
      eventId: `seed_ring_hop_${i}`,
      timestampMs: baseTimeMs + 3100000 + i * 8000,
      accountId: 'acct_hopper_01',
      cardHash: `card_hop_${i}`,
      deviceFp: 'dev_hop_442',
      ipAddress: `198.51.${101 + i}.15`,
      emailDomain: 'relaymail.example',
      amountCents: 62000 + i * 1200,
      currency: 'USD',
      merchantId: 'merch_remit_io'
    });
  }

  let blockedCount = 0;
  let challengedCount = 0;

  for (const evt of events) {
    const { decision } = engine.scoreEvent(evt);
    if (decision.action === 'block') blockedCount += 1;
    if (decision.action === 'challenge') challengedCount += 1;
  }

  engine.applyLabel('account:acct_sybil_a1', 'fraud', 'chargeback_feed', 'Confirmed friendly-fraud cluster seed');
  engine.applyLabel('card_hash:card_farm_01', 'fraud', 'issuer_tc40', 'Confirmed stolen BIN batch');

  const followup = engine.scoreEvent({
    eventId: 'seed_ring_dev_followup',
    timestampMs: baseTimeMs + 3400000,
    accountId: 'acct_sybil_a7',
    cardHash: 'card_ring_a7',
    deviceFp: 'dev_emu_9941',
    ipAddress: '198.51.100.21',
    emailDomain: 'fastdrop.example',
    amountCents: 74500,
    currency: 'USD',
    merchantId: 'merch_digital_goods'
  });
  if (followup.decision.action === 'block') blockedCount += 1;
  if (followup.decision.action === 'challenge') challengedCount += 1;

  engine.retrainModel();

  const stats = engine.getStats();
  return {
    eventsScored: events.length + 1,
    ringsDetected: stats.ringCount,
    fraudSeeds: stats.fraudSeedCount,
    blockedCount,
    challengedCount
  };
}

async function runCli(): Promise<void> {
  const dbPath = process.env.RISKGRAPH_DB_PATH || './riskgraph.db';
  const store = await RiskStore.create(dbPath);
  const engine = new RiskEngine(store);
  engine.initialize();
  const summary = seedSyntheticCorpus(engine);
  store.close();
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

if (require.main === module) {
  runCli().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
    process.exit(1);
  });
}
