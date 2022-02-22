import {
  FeatureVector,
  IsolationModelSnapshot,
  IsolationTreeNode
} from '../shared/types';

export function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function averagePathLength(n: number): number {
  if (n <= 1) {
    return 0;
  }
  if (n === 2) {
    return 1;
  }
  const eulerMascheroni = 0.5772156649;
  return 2 * (Math.log(n - 1) + eulerMascheroni) - (2 * (n - 1)) / n;
}

export function featureVectorToArray(fv: FeatureVector): number[] {
  return [
    fv.amountLog,
    fv.accountVelocityZ,
    fv.ipVelocityZ,
    fv.deviceDegree,
    fv.sharedAccountCount,
    fv.maxPprRisk,
    fv.jaccardOverlap,
    fv.instrumentHopRate
  ];
}

function buildIsolationTree(
  points: number[][],
  depth: number,
  maxDepth: number,
  rng: () => number
): IsolationTreeNode {
  if (depth >= maxDepth || points.length <= 1) {
    return {
      splitFeature: -1,
      splitValue: 0,
      left: null,
      right: null,
      size: points.length
    };
  }

  const numFeatures = points[0].length;
  const featureOrder: number[] = [];
  for (let f = 0; f < numFeatures; f += 1) {
    featureOrder.push(f);
  }
  for (let i = featureOrder.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = featureOrder[i];
    featureOrder[i] = featureOrder[j];
    featureOrder[j] = tmp;
  }

  for (const featureIdx of featureOrder) {
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const point of points) {
      const v = point[featureIdx];
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    if (maxVal - minVal <= 1e-9) {
      continue;
    }

    const splitValue = minVal + rng() * (maxVal - minVal);
    const leftPoints: number[][] = [];
    const rightPoints: number[][] = [];
    for (const point of points) {
      if (point[featureIdx] < splitValue) {
        leftPoints.push(point);
      } else {
        rightPoints.push(point);
      }
    }

    if (leftPoints.length === 0 || rightPoints.length === 0) {
      continue;
    }

    return {
      splitFeature: featureIdx,
      splitValue,
      left: buildIsolationTree(leftPoints, depth + 1, maxDepth, rng),
      right: buildIsolationTree(rightPoints, depth + 1, maxDepth, rng),
      size: points.length
    };
  }

  return {
    splitFeature: -1,
    splitValue: 0,
    left: null,
    right: null,
    size: points.length
  };
}

function measurePathLength(
  point: number[],
  node: IsolationTreeNode,
  currentDepth: number
): number {
  if (node.left === null || node.right === null || node.splitFeature < 0) {
    return currentDepth + averagePathLength(node.size);
  }
  if (point[node.splitFeature] < node.splitValue) {
    return measurePathLength(point, node.left, currentDepth + 1);
  }
  return measurePathLength(point, node.right, currentDepth + 1);
}

export class IsolationForest {
  private numTrees: number;
  private sampleSize: number;
  private seed: number;
  private trees: IsolationTreeNode[];
  private trainedOnCount: number;
  private trainedAtMs: number;

  constructor(options: { numTrees?: number; sampleSize?: number; seed?: number } = {}) {
    this.numTrees = options.numTrees || 64;
    this.sampleSize = options.sampleSize || 128;
    this.seed = options.seed || 20211028;
    this.trees = [];
    this.trainedOnCount = 0;
    this.trainedAtMs = 0;
  }

  fit(vectors: number[][], nowMs = Date.now()): void {
    if (vectors.length === 0) {
      throw new Error('Cannot fit IsolationForest on empty dataset');
    }
    const rng = createPrng(this.seed);
    const effectiveSampleSize = Math.min(this.sampleSize, vectors.length);
    const maxDepth = Math.max(1, Math.ceil(Math.log2(effectiveSampleSize)));
    const builtTrees: IsolationTreeNode[] = [];

    for (let t = 0; t < this.numTrees; t += 1) {
      const sample: number[][] = [];
      if (vectors.length <= effectiveSampleSize) {
        for (const row of vectors) {
          sample.push(row);
        }
      } else {
        const used = new Set<number>();
        while (sample.length < effectiveSampleSize) {
          const idx = Math.floor(rng() * vectors.length);
          if (!used.has(idx)) {
            used.add(idx);
            sample.push(vectors[idx]);
          }
        }
      }
      builtTrees.push(buildIsolationTree(sample, 0, maxDepth, rng));
    }

    this.trees = builtTrees;
    this.trainedOnCount = vectors.length;
    this.trainedAtMs = nowMs;
  }

  fitFeatureVectors(features: FeatureVector[], nowMs = Date.now()): void {
    this.fit(features.map(featureVectorToArray), nowMs);
  }

  score(point: number[]): number {
    if (this.trees.length === 0) {
      return 0.5;
    }
    const n = Math.min(this.sampleSize, Math.max(2, this.trainedOnCount));
    const normFactor = averagePathLength(n);
    if (normFactor <= 0) {
      return 0.5;
    }
    let totalPath = 0;
    for (const tree of this.trees) {
      totalPath += measurePathLength(point, tree, 0);
    }
    const avgPath = totalPath / this.trees.length;
    const rawScore = Math.pow(2, -avgPath / normFactor);
    return Number(Math.min(1, Math.max(0, rawScore)).toFixed(6));
  }

  scoreFeatureVector(fv: FeatureVector): number {
    return this.score(featureVectorToArray(fv));
  }

  getTrainedOnCount(): number {
    return this.trainedOnCount;
  }

  exportSnapshot(): IsolationModelSnapshot {
    return {
      version: 1,
      seed: this.seed,
      numTrees: this.numTrees,
      sampleSize: this.sampleSize,
      trainedOnCount: this.trainedOnCount,
      trainedAtMs: this.trainedAtMs,
      trees: this.trees
    };
  }

  static fromSnapshot(snapshot: IsolationModelSnapshot): IsolationForest {
    const model = new IsolationForest({
      numTrees: snapshot.numTrees,
      sampleSize: snapshot.sampleSize,
      seed: snapshot.seed
    });
    model.trees = snapshot.trees;
    model.trainedOnCount = snapshot.trainedOnCount;
    model.trainedAtMs = snapshot.trainedAtMs;
    return model;
  }

  static createDefaultBaseline(seed = 20210110): IsolationForest {
    const rng = createPrng(seed + 97);
    const baseline: number[][] = [];
    for (let i = 0; i < 160; i += 1) {
      const amountLog = 2.6 + (rng() - 0.5) * 1.4;
      const accountVelZ = Math.max(0, (rng() - 0.35) * 0.9);
      const ipVelZ = Math.max(0, (rng() - 0.35) * 0.9);
      const deviceDegree = 1 + Math.floor(rng() * 1.4);
      const sharedAccounts = 1;
      const pprRisk = rng() * 0.04;
      const jaccard = rng() * 0.08;
      const hopRate = 1 + Math.floor(rng() * 1.4);
      baseline.push([
        amountLog,
        accountVelZ,
        ipVelZ,
        deviceDegree,
        sharedAccounts,
        pprRisk,
        jaccard,
        hopRate
      ]);
    }
    const model = new IsolationForest({ numTrees: 64, sampleSize: 128, seed });
    model.fit(baseline);
    return model;
  }
}
