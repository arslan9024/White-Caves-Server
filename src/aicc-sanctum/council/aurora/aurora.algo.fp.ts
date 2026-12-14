// src/aicc-sanctum/council/aurora/aurora.algo.fp.ts (< 350 lines | AEG-EULER)
export function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

export function sievePrimes(limit: number): readonly number[] {
  if (limit < 2) return [];
  const isPrime = new Uint8Array(limit + 1).fill(1);
  isPrime[0] = 0;
  isPrime[1] = 0;
  for (let p = 2; p * p <= limit; p++) {
    if (isPrime[p]) {
      for (let m = p * p; m <= limit; m += p) isPrime[m] = 0;
    }
  }
  const primes: number[] = [];
  for (let i = 2; i <= limit; i++) {
    if (isPrime[i]) primes.push(i);
  }
  return Object.freeze(primes);
}

export function matMulMod(
  a: readonly (readonly bigint[])[],
  b: readonly (readonly bigint[])[],
  mod: bigint
): bigint[][] {
  const rows = a.length;
  const cols = b[0]?.length ?? 0;
  const inner = b.length;
  const res: bigint[][] = Array.from({ length: rows }, () => Array<bigint>(cols).fill(0n));
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < inner; k++) {
      const aik = a[i][k];
      if (aik === 0n) continue;
      for (let j = 0; j < cols; j++) {
        res[i][j] = (res[i][j] + aik * b[k][j]) % mod;
      }
    }
  }
  return res;
}

export function extendedGcd(a: bigint, b: bigint): { gcd: bigint; x: bigint; y: bigint } {
  if (b === 0n) return { gcd: a, x: 1n, y: 0n };
  const next = extendedGcd(b, a % b);
  return { gcd: next.gcd, x: next.y, y: next.x - (a / b) * next.y };
}

export function modInverse(a: bigint, m: bigint): bigint {
  const { gcd, x } = extendedGcd(a, m);
  if (gcd !== 1n) throw new Error('AURORA_ERR:MOD_INVERSE_DOES_NOT_EXIST');
  return ((x % m) + m) % m;
}

export function chineseRemainder(remainders: readonly bigint[], moduli: readonly bigint[]): bigint {
  const prod = moduli.reduce((acc, m) => acc * m, 1n);
  let sum = 0n;
  for (let i = 0; i < moduli.length; i++) {
    const p = prod / moduli[i];
    sum += remainders[i] * modInverse(p, moduli[i]) * p;
  }
  return ((sum % prod) + prod) % prod;
}

export interface GeoPoint {
  readonly id: string;
  readonly lat: number;
  readonly lng: number;
}

function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

/** 2-Opt TSP route optimizer for Dubai property viewings. */
export function optimizeViewingRoute(points: readonly GeoPoint[]): readonly GeoPoint[] {
  if (points.length <= 2) return Object.freeze([...points]);
  const route = [...points];
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < route.length - 1; i++) {
      for (let k = i + 1; k < route.length; k++) {
        const before =
          haversineKm(route[i - 1], route[i]) +
          (k + 1 < route.length ? haversineKm(route[k], route[k + 1]) : 0);
        const after =
          haversineKm(route[i - 1], route[k]) +
          (k + 1 < route.length ? haversineKm(route[i], route[k + 1]) : 0);
        if (after + 1e-9 < before) {
          const slice = route.slice(i, k + 1).reverse();
          route.splice(i, k - i + 1, ...slice);
          improved = true;
        }
      }
    }
  }
  return Object.freeze(route);
}

export class DinicMaxFlow {
  private readonly adj: { to: number; cap: number; rev: number }[][];
  private level: number[] = [];

  constructor(private readonly n: number) {
    this.adj = Array.from({ length: n }, () => []);
  }

  public addEdge(from: number, to: number, cap: number): void {
    this.adj[from].push({ to, cap, rev: this.adj[to].length });
    this.adj[to].push({ to: from, cap: 0, rev: this.adj[from].length - 1 });
  }

  private bfs(s: number, t: number): boolean {
    this.level = Array<number>(this.n).fill(-1);
    this.level[s] = 0;
    const q = [s];
    for (let qi = 0; qi < q.length; qi++) {
      const u = q[qi];
      for (const e of this.adj[u]) {
        if (e.cap > 0 && this.level[e.to] < 0) {
          this.level[e.to] = this.level[u] + 1;
          q.push(e.to);
        }
      }
    }
    return this.level[t] >= 0;
  }

  private dfs(u: number, t: number, pushed: number, ptr: number[]): number {
    if (pushed === 0 || u === t) return pushed;
    for (; ptr[u] < this.adj[u].length; ptr[u]++) {
      const e = this.adj[u][ptr[u]];
      if (this.level[e.to] === this.level[u] + 1 && e.cap > 0) {
        const tr = this.dfs(e.to, t, Math.min(pushed, e.cap), ptr);
        if (tr > 0) {
          e.cap -= tr;
          this.adj[e.to][e.rev].cap += tr;
          return tr;
        }
      }
    }
    return 0;
  }

  public maxFlow(s: number, t: number): number {
    let flow = 0;
    while (this.bfs(s, t)) {
      const ptr = Array<number>(this.n).fill(0);
      let pushed = this.dfs(s, t, Infinity, ptr);
      while (pushed > 0) {
        flow += pushed;
        pushed = this.dfs(s, t, Infinity, ptr);
      }
    }
    return flow;
  }
}
