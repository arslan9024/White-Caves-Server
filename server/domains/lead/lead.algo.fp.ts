// server/domains/lead/lead.algo.fp.ts (< 350 lines | Google Contacts Importer)
export interface GoogleContactRow {
  readonly name: string;
  readonly phone: string;
  readonly notes?: string;
}

export interface ImportedLeadCandidate {
  readonly fullName: string;
  readonly canonicalE164: string;
  readonly sourceTag: 'GORAHA_BOT_2021_PRESENT';
}

export function importGorahaBotContacts(
  rows: readonly GoogleContactRow[]
): readonly ImportedLeadCandidate[] {
  const seen = new Set<string>();
  const results: ImportedLeadCandidate[] = [];

  for (const row of rows) {
    const digits = row.phone.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) continue;
    const e164 = `+${digits}`;
    if (seen.has(e164)) continue;
    seen.add(e164);
    results.push(
      Object.freeze({
        fullName: row.name.trim() || 'Unknown Contact',
        canonicalE164: e164,
        sourceTag: 'GORAHA_BOT_2021_PRESENT',
      })
    );
  }

  return Object.freeze(results);
}
