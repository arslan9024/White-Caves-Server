/**
 * Pure functional helpers for Linda Worker RPC action parsing and error formatting.
 */

export function extractRpcAction(body?: Record<string, unknown> | null): string {
  return String(body?.action ?? body?.type ?? '').trim();
}

export function formatRpcKeys(body?: Record<string, unknown> | null): string {
  return Object.keys(body ?? {}).join(',');
}

export function formatUnknownRpcActionError(
  action: string,
  body?: Record<string, unknown> | null
): string {
  return `Unknown worker RPC action: "${action}" (keys: ${formatRpcKeys(body)})`;
}
