import fs from 'node:fs';
import path from 'node:path';
import { google, people_v1 } from 'googleapis';
import { stitchCrossChannelMemory } from './predictive/crossChannelMemoryStitcher.fp.js';

export type NinaRoleLabel = 'Buyer' | 'Seller' | 'Landlord' | 'Tenant' | 'Agent' | 'Security';
export type NinaAreaLabel = 'D2';
export type NinaContactLabel = NinaRoleLabel | NinaAreaLabel;

export const NINA_ALL_LABELS: readonly NinaContactLabel[] = [
  'Buyer',
  'Seller',
  'Landlord',
  'Tenant',
  'Agent',
  'Security',
  'D2',
] as const;

export interface ContactLabelProposal {
  resourceName: string;
  displayName: string;
  phones: string[];
  detectedLabels: NinaContactLabel[];
  existingGroupLabels: string[];
  labelsToAdd: NinaContactLabel[];
}

export interface LabelSyncResult {
  dryRun: boolean;
  totalContactsScanned: number;
  matchedContacts: number;
  proposals: ContactLabelProposal[];
  appliedCount: number;
  createdGroups: string[];
  errors: string[];
}

const LABEL_PATTERNS: ReadonlyArray<{ label: NinaContactLabel; patterns: RegExp[] }> = [
  { label: 'D2', patterns: [/\bD2\b/i, /\bDH2\b/i, /damac\s*hills\s*2/i, /\bakoya\b/i] },
  { label: 'Security', patterns: [/\bsecurity\b/i, /\bguard\b/i, /\bgate\b/i, /\bwatchman\b/i] },
  { label: 'Agent', patterns: [/\bagent\b/i, /\bbroker\b/i, /\brealtor\b/i, /\bcobroke\b/i, /\bco-broke\b/i] },
  { label: 'Buyer', patterns: [/\bbuyer\b/i, /\bbuy\b/i, /\bpurchaser\b/i] },
  { label: 'Seller', patterns: [/\bseller\b/i, /\bsell\b/i, /\bvendor\b/i] },
  { label: 'Landlord', patterns: [/\blandlord\b/i, /\bowner\b/i, /\bll\b/i] },
  { label: 'Tenant', patterns: [/\btenant\b/i, /\brenter\b/i, /\blessee\b/i] },
];

/**
 * Classify a Google Contact's name and optional notes into multi-label role & area tags.
 * D2 (DAMAC Hills 2) is kept as a separate area label alongside role labels.
 */
export function classifyContactNameAndNotes(name: string, notes = ''): NinaContactLabel[] {
  const haystack = `${name} ${notes}`.trim();
  if (!haystack) return [];

  const matched = new Set<NinaContactLabel>();
  for (const rule of LABEL_PATTERNS) {
    if (rule.patterns.some((rx) => rx.test(haystack))) {
      matched.add(rule.label);
    }
  }
  return Array.from(matched);
}

function resolveSecretsDir(): string {
  return path.resolve(process.cwd(), '..', 'secrets');
}

function createPeopleClient(): people_v1.People {
  const secretsDir = resolveSecretsDir();
  const appPath = path.join(secretsDir, 'goraha-bot-people-app.json');
  const tokenPath = path.join(secretsDir, 'goraha-contacts-token.json');

  if (!fs.existsSync(appPath)) {
    throw new Error(`Missing OAuth app credentials at ${appPath}`);
  }
  if (!fs.existsSync(tokenPath)) {
    throw new Error(`Missing OAuth token file at ${tokenPath}`);
  }

  const appJson = JSON.parse(fs.readFileSync(appPath, 'utf8'));
  const creds = appJson.installed || appJson.web || appJson;
  const tokenJson = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));
  const tokens = tokenJson.tokens || tokenJson;

  const oauth2Client = new google.auth.OAuth2(
    creds.client_id,
    creds.client_secret,
    Array.isArray(creds.redirect_uris) ? creds.redirect_uris[0] : undefined
  );
  oauth2Client.setCredentials(tokens);

  return google.people({ version: 'v1', auth: oauth2Client });
}

async function fetchAllConnections(people: people_v1.People): Promise<people_v1.Schema$Person[]> {
  const all: people_v1.Schema$Person[] = [];
  let pageToken: string | undefined;

  do {
    const res = await people.people.connections.list({
      resourceName: 'people/me',
      pageSize: 500,
      personFields: 'names,phoneNumbers,biographies,memberships',
      pageToken,
    });
    if (res.data.connections) {
      all.push(...res.data.connections);
    }
    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken);

  return all;
}

async function fetchContactGroupsMap(people: people_v1.People): Promise<Map<string, string>> {
  const res = await people.contactGroups.list({ pageSize: 200 });
  const map = new Map<string, string>();
  for (const g of res.data.contactGroups || []) {
    if (g.resourceName && g.name) {
      map.set(g.name.toLowerCase(), g.resourceName);
    }
  }
  return map;
}

export async function runNinaGoogleContactsLabelSync(options: {
  dryRun?: boolean;
  syncWhatsAppList?: (phone: string, labels: NinaContactLabel[]) => Promise<void>;
} = {}): Promise<LabelSyncResult> {
  const dryRun = options.dryRun !== false;
  const people = createPeopleClient();

  const [connections, groupNameToResource] = await Promise.all([
    fetchAllConnections(people),
    fetchContactGroupsMap(people),
  ]);

  const resourceToGroupName = new Map<string, string>();
  for (const [name, resName] of groupNameToResource.entries()) {
    resourceToGroupName.set(resName, name);
  }

  const proposals: ContactLabelProposal[] = [];
  for (const person of connections) {
    const resourceName = person.resourceName || '';
    const displayName = person.names?.[0]?.displayName || '';
    const notes = person.biographies?.[0]?.value || '';
    const phones = (person.phoneNumbers || [])
      .map((p) => p.canonicalForm || p.value || '')
      .filter(Boolean);

    const detectedLabels = classifyContactNameAndNotes(displayName, notes);
    if (detectedLabels.length === 0) continue;

    const existingGroupLabels = (person.memberships || [])
      .map((m) => m.contactGroupMembership?.contactGroupResourceName)
      .filter((rn): rn is string => Boolean(rn))
      .map((rn) => resourceToGroupName.get(rn) || rn);

    const existingLower = new Set(existingGroupLabels.map((l) => l.toLowerCase()));
    const labelsToAdd = detectedLabels.filter((l) => !existingLower.has(l.toLowerCase()));

    proposals.push({
      resourceName,
      displayName,
      phones,
      detectedLabels,
      existingGroupLabels,
      labelsToAdd,
    });
  }

  const createdGroups: string[] = [];
  const errors: string[] = [];
  let appliedCount = 0;

  if (!dryRun) {
    for (const label of NINA_ALL_LABELS) {
      if (!groupNameToResource.has(label.toLowerCase())) {
        const created = await people.contactGroups.create({
          requestBody: { contactGroup: { name: label } },
        });
        if (created.data.resourceName) {
          groupNameToResource.set(label.toLowerCase(), created.data.resourceName);
          createdGroups.push(label);
        }
      }
    }

    const labelToContacts = new Map<NinaContactLabel, string[]>();
    for (const p of proposals) {
      for (const lbl of p.labelsToAdd) {
        const list = labelToContacts.get(lbl) || [];
        list.push(p.resourceName);
        labelToContacts.set(lbl, list);
      }
      if (options.syncWhatsAppList && p.phones.length > 0) {
        try {
          await options.syncWhatsAppList(p.phones[0], p.detectedLabels);
        } catch (err: any) {
          errors.push(`WhatsApp list sync failed for ${p.displayName}: ${err.message}`);
        }
      }
    }

    const BATCH_SIZE = 500;
    for (const [label, resourceNames] of labelToContacts.entries()) {
      const groupRes = groupNameToResource.get(label.toLowerCase());
      if (!groupRes || resourceNames.length === 0) continue;
      for (let i = 0; i < resourceNames.length; i += BATCH_SIZE) {
        const chunk = resourceNames.slice(i, i + BATCH_SIZE);
        try {
          await people.contactGroups.members.modify({
            resourceName: groupRes,
            requestBody: { resourceNamesToAdd: chunk },
          });
          appliedCount += chunk.length;
        } catch (err: any) {
          errors.push(`Google group ${label} batch ${Math.floor(i / BATCH_SIZE) + 1} update failed: ${err.message}`);
        }
      }
    }
  }

  return {
    dryRun,
    totalContactsScanned: connections.length,
    matchedContacts: proposals.length,
    proposals,
    appliedCount,
    createdGroups,
    errors,
  };
}

export interface LeadContactInput {
  name?: string;
  phone?: string;
  email?: string;
  notes?: string;
  labels?: NinaContactLabel[];
}

export interface LeadContactUpsertResult {
  action: 'found' | 'updated' | 'created';
  resourceName: string;
  displayName: string;
  phones: string[];
  emails: string[];
}

/**
 * Jen Wang's shared helper for Linda, Diana, and Nina:
 * Look up a lead by phone or email in Google Contacts, or create/update the contact.
 */
export async function findOrUpsertLeadContact(
  input: LeadContactInput
): Promise<LeadContactUpsertResult> {
  const query = (input.phone || input.email || input.name || '').trim();
  if (!query) {
    throw new Error('At least one of phone, email, or name is required');
  }

  if (input.notes && input.notes.trim()) {
    stitchCrossChannelMemory(query, [
      {
        id: `gcontact-note-${Date.now()}`,
        channel: 'EMAIL',
        direction: 'OUTBOUND',
        body: input.notes.trim(),
        timestamp: new Date(),
        actorName: 'GoogleContacts',
      },
    ]);
  }

  const people = createPeopleClient();
  const searchRes = await people.people.searchContacts({
    query,
    readMask: 'names,phoneNumbers,emailAddresses,memberships',
    pageSize: 5,
  });

  const existing = searchRes.data.results?.[0]?.person;
  if (!existing?.resourceName) {
    const created = await people.people.createContact({
      requestBody: {
        names: input.name ? [{ givenName: input.name }] : undefined,
        phoneNumbers: input.phone ? [{ value: input.phone }] : undefined,
        emailAddresses: input.email ? [{ value: input.email }] : undefined,
      },
    });
    const person = created.data;
    return {
      action: 'created',
      resourceName: person.resourceName || '',
      displayName: person.names?.[0]?.displayName || input.name || '',
      phones: (person.phoneNumbers || []).map((p) => p.value || '').filter(Boolean),
      emails: (person.emailAddresses || []).map((e) => e.value || '').filter(Boolean),
    };
  }

  const existingPhones = (existing.phoneNumbers || []).map((p) => p.value || '').filter(Boolean);
  const existingEmails = (existing.emailAddresses || []).map((e) => e.value || '').filter(Boolean);
  const needsPhone = Boolean(input.phone && !existingPhones.includes(input.phone));
  const needsEmail = Boolean(input.email && !existingEmails.some((e) => e.toLowerCase() === input.email!.toLowerCase()));

  if (needsPhone || needsEmail) {
    const updated = await people.people.updateContact({
      resourceName: existing.resourceName,
      updatePersonFields: [needsPhone ? 'phoneNumbers' : '', needsEmail ? 'emailAddresses' : '']
        .filter(Boolean)
        .join(','),
      requestBody: {
        etag: existing.etag,
        phoneNumbers: needsPhone
          ? [...(existing.phoneNumbers || []), { value: input.phone! }]
          : existing.phoneNumbers,
        emailAddresses: needsEmail
          ? [...(existing.emailAddresses || []), { value: input.email! }]
          : existing.emailAddresses,
      },
    });
    const person = updated.data;
    return {
      action: 'updated',
      resourceName: person.resourceName || existing.resourceName,
      displayName: person.names?.[0]?.displayName || input.name || '',
      phones: (person.phoneNumbers || []).map((p) => p.value || '').filter(Boolean),
      emails: (person.emailAddresses || []).map((e) => e.value || '').filter(Boolean),
    };
  }

  return {
    action: 'found',
    resourceName: existing.resourceName,
    displayName: existing.names?.[0]?.displayName || input.name || '',
    phones: existingPhones,
    emails: existingEmails,
  };
}
