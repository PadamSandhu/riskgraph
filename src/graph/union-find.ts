export class UnionFind {
  private parent: Map<string, string>;
  private rank: Map<string, number>;
  private size: Map<string, number>;

  constructor(items: string[] = []) {
    this.parent = new Map<string, string>();
    this.rank = new Map<string, number>();
    this.size = new Map<string, number>();
    for (const item of items) {
      this.add(item);
    }
  }

  add(item: string): void {
    if (!this.parent.has(item)) {
      this.parent.set(item, item);
      this.rank.set(item, 0);
      this.size.set(item, 1);
    }
  }

  find(item: string): string {
    this.add(item);
    let current = item;
    while (this.parent.get(current) !== current) {
      const parent = this.parent.get(current) as string;
      const grandParent = this.parent.get(parent) as string;
      this.parent.set(current, grandParent);
      current = parent;
    }
    return current;
  }

  union(a: string, b: string): string {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA === rootB) {
      return rootA;
    }
    const rankA = this.rank.get(rootA) ?? 0;
    const rankB = this.rank.get(rootB) ?? 0;
    const sizeA = this.size.get(rootA) ?? 1;
    const sizeB = this.size.get(rootB) ?? 1;

    if (rankA < rankB) {
      this.parent.set(rootA, rootB);
      this.size.set(rootB, sizeA + sizeB);
      return rootB;
    }
    if (rankA > rankB) {
      this.parent.set(rootB, rootA);
      this.size.set(rootA, sizeA + sizeB);
      return rootA;
    }
    this.parent.set(rootB, rootA);
    this.rank.set(rootA, rankA + 1);
    this.size.set(rootA, sizeA + sizeB);
    return rootA;
  }

  connected(a: string, b: string): boolean {
    return this.find(a) === this.find(b);
  }

  componentSize(item: string): number {
    const root = this.find(item);
    return this.size.get(root) ?? 1;
  }

  extractComponents(minSize = 1): string[][] {
    const groups = new Map<string, string[]>();
    for (const item of this.parent.keys()) {
      const root = this.find(item);
      const list = groups.get(root);
      if (list) {
        list.push(item);
      } else {
        groups.set(root, [item]);
      }
    }
    const result: string[][] = [];
    for (const group of groups.values()) {
      if (group.length >= minSize) {
        group.sort();
        result.push(group);
      }
    }
    result.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));
    return result;
  }
}
