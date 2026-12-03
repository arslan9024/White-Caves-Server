export async function dispatchWithDisconnectRecovery<T>(
  sendFn: () => Promise<T>,
  reconnectFn: () => Promise<void>,
): Promise<{ ok: boolean; recovered: boolean; result?: T; error?: string }> {
  try {
    const result = await sendFn();
    return { ok: true, recovered: false, result };
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/disconnect|socket|closed/i.test(msg)) {
      return { ok: false, recovered: false, error: msg };
    }
    await reconnectFn();
    const result = await sendFn();
    return { ok: true, recovered: true, result };
  }
}
