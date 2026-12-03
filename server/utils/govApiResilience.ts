export const GOV_API_TIMEOUT_MS = 1500;

export async function callGovApiWithTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs: number = GOV_API_TIMEOUT_MS,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<never>((_: any, reject: any) => {
        timer = setTimeout(() => reject(new Error(`GOV_API_TIMEOUT_${timeoutMs}MS`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
