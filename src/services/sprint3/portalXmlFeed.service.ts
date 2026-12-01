export interface PortalXmlUnit {
  id: string;
  cluster: string;
  bedrooms: number;
  rentAed: number;
  trakheesiNo: string;
  trakheesiExpired: boolean;
  trakheesiExpiresAt?: string | Date;
}

const TRAKHEESI_24H_BUFFER_MS = 24 * 60 * 60 * 1000;

export function isTrakheesiValid24h(unit: PortalXmlUnit, asOf = new Date()): boolean {
  if (unit.trakheesiExpired || !unit.trakheesiNo) return false;
  if (!unit.trakheesiExpiresAt) return true;
  const expiresMs = new Date(unit.trakheesiExpiresAt).getTime();
  return Number.isFinite(expiresMs) && expiresMs - asOf.getTime() > TRAKHEESI_24H_BUFFER_MS;
}

export function buildPortalXmlFeed(units: PortalXmlUnit[], asOf = new Date()): string {
  const active = units.filter((u) => isTrakheesiValid24h(u, asOf));
  const items = active
    .map(
      (u) =>
        `  <unit id="${u.id}"><cluster>${u.cluster}</cluster><bedrooms>${u.bedrooms}</bedrooms><rentAed>${u.rentAed}</rentAed><trakheesi>${u.trakheesiNo}</trakheesi></unit>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<whiteCavesPortalFeed supervisor="SUP-06-1-02-1">\n${items}\n</whiteCavesPortalFeed>`;
}
