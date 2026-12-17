/**
 * activeClientRegistry.service.ts — Singleton registry preventing duplicate WhatsApp Client instances.
 * Enforces one active or initializing Client per `canonicalSimKey` across the entire server process.
 * AEG-042 (<350 lines) | AEG-046 (OOP Service)
 */

import { resolveCanonicalIdentity } from './sessionIdentityCodec.fp';

export type ClientLifecycleState = 'initializing' | 'active' | 'destroying';

export interface RegisteredClientEntry<TClient = unknown> {
  readonly canonicalSimKey: string;
  readonly client: TClient;
  readonly state: ClientLifecycleState;
  readonly registeredAt: number;
}

class ActiveClientRegistryService {
  private readonly clients = new Map<string, RegisteredClientEntry>();
  private readonly inflightBoots = new Map<string, Promise<unknown>>();

  /**
   * Resolves `rawKey` to `canonicalSimKey` and returns the existing entry if registered.
   */
  public get<TClient = unknown>(
    rawKey: string,
    masterPhone?: string | null,
  ): RegisteredClientEntry<TClient> | undefined {
    const { canonicalSimKey } = resolveCanonicalIdentity(rawKey, masterPhone);
    return this.clients.get(canonicalSimKey) as RegisteredClientEntry<TClient> | undefined;
  }

  /**
   * Returns true if a client is already registered (initializing or active) for `rawKey`.
   */
  public has(rawKey: string, masterPhone?: string | null): boolean {
    const { canonicalSimKey } = resolveCanonicalIdentity(rawKey, masterPhone);
    return this.clients.has(canonicalSimKey);
  }

  /**
   * Registers a client for `rawKey`. Throws if an active/initializing client already exists.
   */
  public register<TClient = unknown>(
    rawKey: string,
    client: TClient,
    state: ClientLifecycleState = 'initializing',
    masterPhone?: string | null,
  ): RegisteredClientEntry<TClient> {
    const { canonicalSimKey } = resolveCanonicalIdentity(rawKey, masterPhone);
    const existing = this.clients.get(canonicalSimKey);
    if (existing && existing.client !== client) {
      throw new Error(
        `Duplicate WhatsApp Client blocked for ${canonicalSimKey} (existing state: ${existing.state})`,
      );
    }
    const entry: RegisteredClientEntry<TClient> = {
      canonicalSimKey,
      client,
      state,
      registeredAt: Date.now(),
    };
    this.clients.set(canonicalSimKey, entry);
    return entry;
  }

  /**
   * Updates the lifecycle state of an already-registered client.
   */
  public setState(rawKey: string, state: ClientLifecycleState, masterPhone?: string | null): void {
    const { canonicalSimKey } = resolveCanonicalIdentity(rawKey, masterPhone);
    const existing = this.clients.get(canonicalSimKey);
    if (!existing) {
      return;
    }
    this.clients.set(canonicalSimKey, { ...existing, state });
  }

  /**
   * Coalesces concurrent boot promises for the same `canonicalSimKey` onto a single execution.
   */
  public async coalesceBoot<T>(
    rawKey: string,
    factory: () => Promise<T>,
    masterPhone?: string | null,
  ): Promise<T> {
    const { canonicalSimKey } = resolveCanonicalIdentity(rawKey, masterPhone);
    const inflight = this.inflightBoots.get(canonicalSimKey);
    if (inflight) {
      return inflight as Promise<T>;
    }
    const promise = factory().finally(() => {
      this.inflightBoots.delete(canonicalSimKey);
    });
    this.inflightBoots.set(canonicalSimKey, promise);
    return promise;
  }

  /**
   * Unregisters a client by `rawKey`.
   */
  public unregister(rawKey: string, masterPhone?: string | null): boolean {
    const { canonicalSimKey } = resolveCanonicalIdentity(rawKey, masterPhone);
    this.inflightBoots.delete(canonicalSimKey);
    return this.clients.delete(canonicalSimKey);
  }

  /**
   * Lists all currently registered client entries.
   */
  public list(): RegisteredClientEntry[] {
    return Array.from(this.clients.values());
  }

  /**
   * Clears all entries (for tests or graceful shutdown).
   */
  public clear(): void {
    this.clients.clear();
    this.inflightBoots.clear();
  }
}

export const activeClientRegistry = new ActiveClientRegistryService();
