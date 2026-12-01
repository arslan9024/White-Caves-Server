export interface PortalXmlUnit {
  id: string;
  cluster: string;
  bedrooms: number;
  rentAed: number;
  trakheesiNo: string;
  trakheesiExpired: boolean;
}

export function buildPortalXmlFeed(units: PortalXmlUnit[]): string {
  const active = units.filter((u) => !u.trakheesiExpired && Boolean(u.trakheesiNo));
  const items = active
    .map(
      (u) =>
        `  <unit id="${u.id}"><cluster>${u.cluster}</cluster><bedrooms>${u.bedrooms}</bedrooms><rentAed>${u.rentAed}</rentAed><trakheesi>${u.trakheesiNo}</trakheesi></unit>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<whiteCavesPortalFeed supervisor="SUP-06-1-02-1">\n${items}\n</whiteCavesPortalFeed>`;
}
