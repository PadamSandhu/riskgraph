import { NormalizedEvent, VelocitySnapshot, VelocityStats } from '../shared/types';

export class WelfordAccumulator {
  private count = 0;
  private mean = 0;
  private m2 = 0;

  update(value: number): void {
    this.count += 1;
    const delta = value - this.mean;
    this.mean += delta / this.count;
    const delta2 = value - this.mean;
    this.m2 += delta * delta2;
  }

  getCount(): number {
    return this.count;
  }

  getMean(): number {
    return this.mean;
  }

  getPopulationVariance(): number {
    if (this.count === 0) {
      return 0;
    }
    return this.m2 / this.count;
  }

  getSampleVariance(): number {
    if (this.count < 2) {
      return 0;
    }
    return this.m2 / (this.count - 1);
  }

  getStdDev(): number {
    return Math.sqrt(this.getSampleVariance());
  }

  computeZScore(value: number): number {
    if (this.count < 2) {
      return 0;
    }
    const stdDev = this.getStdDev();
    if (stdDev <= 1e-9) {
      const diff = value - this.mean;
      if (Math.abs(diff) <= 1e-9) {
        return 0;
      }
      return diff > 0 ? 3 : -3;
    }
    return (value - this.mean) / stdDev;
  }
}

interface EntityWindowState {
  timestamps: number[];
  amountTracker: WelfordAccumulator;
  burstTracker: WelfordAccumulator;
}

export class VelocityEngine {
  private windowMs: number;
  private entities: Map<string, EntityWindowState>;
  private globalWindowRates: WelfordAccumulator;

  constructor(windowMs = 15 * 60 * 1000) {
    this.windowMs = Math.max(1000, windowMs);
    this.entities = new Map<string, EntityWindowState>();
    this.globalWindowRates = new WelfordAccumulator();
    this.globalWindowRates.update(1);
    this.globalWindowRates.update(1);
    this.globalWindowRates.update(2);
    this.globalWindowRates.update(1);
  }

  private getOrCreateState(key: string): EntityWindowState {
    let state = this.entities.get(key);
    if (!state) {
      state = {
        timestamps: [],
        amountTracker: new WelfordAccumulator(),
        burstTracker: new WelfordAccumulator()
      };
      this.entities.set(key, state);
    }
    return state;
  }

  private recordEntity(key: string, timestampMs: number, amountCents: number): VelocityStats {
    const state = this.getOrCreateState(key);
    const cutoff = timestampMs - this.windowMs;
    while (state.timestamps.length > 0 && state.timestamps[0] < cutoff) {
      state.timestamps.shift();
    }
    state.timestamps.push(timestampMs);
    const windowCount = state.timestamps.length;

    const amountZ =
      state.amountTracker.getCount() >= 3
        ? Math.max(0, state.amountTracker.computeZScore(amountCents))
        : 0;
    const entityRateZ =
      state.burstTracker.getCount() >= 3
        ? Math.max(0, state.burstTracker.computeZScore(windowCount))
        : 0;
    const globalRateZ = Math.max(0, this.globalWindowRates.computeZScore(windowCount));

    const combinedZ = Math.max(amountZ, entityRateZ, globalRateZ);

    state.amountTracker.update(amountCents);
    state.burstTracker.update(windowCount);
    if (windowCount <= 3) {
      this.globalWindowRates.update(windowCount);
    }

    return {
      count: state.amountTracker.getCount(),
      mean: Number(state.amountTracker.getMean().toFixed(4)),
      variance: Number(state.amountTracker.getSampleVariance().toFixed(4)),
      stdDev: Number(state.amountTracker.getStdDev().toFixed(4)),
      zScore: Number(Math.min(12, combinedZ).toFixed(4)),
      windowCount
    };
  }

  observeAndCompute(event: NormalizedEvent): VelocitySnapshot {
    const account = this.recordEntity(
      `account:${event.accountId.toLowerCase()}`,
      event.timestampMs,
      event.amountCents
    );
    const ipSubnet = this.recordEntity(
      `ip_subnet:${event.ipSubnet.toLowerCase()}`,
      event.timestampMs,
      event.amountCents
    );
    const device = this.recordEntity(
      `device_fp:${event.deviceFp.toLowerCase()}`,
      event.timestampMs,
      event.amountCents
    );
    const card = this.recordEntity(
      `card_hash:${event.cardHash.toLowerCase()}`,
      event.timestampMs,
      event.amountCents
    );
    return { account, ipSubnet, device, card };
  }

  getEntityCount(): number {
    return this.entities.size;
  }
}
