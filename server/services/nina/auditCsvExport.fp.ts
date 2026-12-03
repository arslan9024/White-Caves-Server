export interface AuditExportRow {
  phone: string;
  cluster: string;
  status: string;
  lastMessageAt: string;
}

export function exportAuditFindingsToCsv(rows: AuditExportRow[]): string {
  const header = 'phone,cluster,status,lastMessageAt';
  const body = rows.map((r: any) =>
    [r.phone, r.cluster, r.status, r.lastMessageAt]
      .map((v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`)
      .join(','),
  );
  return [header, ...body].join('\n');
}
