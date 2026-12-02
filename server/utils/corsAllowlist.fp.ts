export const PRODUCTION_CORS_ALLOWLIST = [
  'https://whitecaves.ae',
  'https://www.whitecaves.ae',
  'https://crm.whitecaves.ae',
] as const;

export function isOriginAllowed(
  origin: string | undefined,
  allowlist: readonly string[] = PRODUCTION_CORS_ALLOWLIST,
): boolean {
  if (!origin) return false;
  return allowlist.includes(origin.trim());
}
