// server/domains/department/department.oop.ts (< 350 lines | AEG-042 & AEG-047)
export type MeshTier =
  | 'ROOT_ORCHESTRATOR'
  | 'DOMAIN_CONTROLLER'
  | 'MANAGER_NODE'
  | 'ASSISTANT_MANAGER_NODE'
  | 'WORKER_NODE';

export interface MeshNode {
  readonly id: string;
  readonly name: string;
  readonly tier: MeshTier;
  readonly ownScore: number;
  getWeightedScore(): number;
  getSubtreeCount(): number;
}

/** Leaf node in the 1-12-108 Sovereign Mesh Topology. */
export class WorkerNode implements MeshNode {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly tier: MeshTier = 'WORKER_NODE',
    public readonly ownScore: number = 100
  ) {}

  public getWeightedScore(): number {
    return this.ownScore;
  }

  public getSubtreeCount(): number {
    return 1;
  }
}

/** Composite node enforcing 30% own + 70% subtree weighted rollup. */
export class CompositeMeshNode implements MeshNode {
  private readonly children: MeshNode[] = [];

  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly tier: MeshTier,
    public readonly ownScore: number = 100
  ) {}

  public addChild(node: MeshNode): void {
    this.children.push(node);
  }

  public getWeightedScore(): number {
    if (this.children.length === 0) return this.ownScore;
    const childAvg =
      this.children.reduce((sum, c) => sum + c.getWeightedScore(), 0) / this.children.length;
    return Number((this.ownScore * 0.3 + childAvg * 0.7).toFixed(2));
  }

  public getSubtreeCount(): number {
    return 1 + this.children.reduce((sum, c) => sum + c.getSubtreeCount(), 0);
  }
}
