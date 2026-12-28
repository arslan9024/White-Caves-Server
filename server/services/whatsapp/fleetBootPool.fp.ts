/**
 * Pure bounded-concurrency pool helper for Master-First SIM fleet boot.
 * SequenceIndex: 1
 */
export async function runBoundedFleetBootPool<T>(
  items: readonly T[],
  poolSize: number,
  staggerMs: number,
  sleep: (ms: number) => Promise<void>,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  if (items.length === 0) return;
  let cursor = 0;
  const count = Math.min(Math.max(1, poolSize), items.length);
  const runWorker = async (workerIdx: number): Promise<void> => {
    if (workerIdx > 0 && staggerMs > 0) await sleep(staggerMs);
    while (cursor < items.length) {
      const item = items[cursor++];
      await worker(item);
      if (cursor < items.length && staggerMs > 0) await sleep(staggerMs);
    }
  };
  await Promise.all(Array.from({ length: count }, (_, idx) => runWorker(idx)));
}
