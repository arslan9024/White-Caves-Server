/**
 * Turns the owners workbook (all tabs as 2-D value arrays) into deduplicated
 * owners with their projects, valid mobile numbers and contact flags.
 *
 * Owners are the connected components of "numbers that appear on the same
 * row" (union-find), so one person listed in Sheet1 and in cluster tabs, or
 * with a primary and a secondary mobile, is one owner.
 */

import { DO_NOT_CONTACT, normalizeOwnerPhone } from './OwnerPhoneNormalizer.js';

export const UNKNOWN_PROJECT = 'UNKNOWN';
export const DEFAULT_SKIP_TABS = ['D2Magic', 'Contracts', 'Agents Deals', 'ProjectsInD2', 'PropertyStatus', 'LayoutsInD2', 'TempCheck'];

const ROLE_RANK = { mobile: 0, secondary: 1, phone: 2, cell: 3 };
const STATUS_RANK = [
  [/available/i, 0],
  [/^\s*vacant/i, 1],
  [/looks\s*vacant/i, 2],
  [/rented|occupied/i, 4],
];

/** "Vardon @ Akoya Oxygen" → "VARDON"; "DAMAC HILLS (2) - CAMELIA" → "CAMELIA"; "." / "0" / "" → UNKNOWN. */
export function canonicalProject(value: any) {
  let text = String(value ?? '').split('@')[0].trim().toUpperCase().replace(/\s+/g, ' ');
  if (text.includes(' - ')) text = (text.split(' - ').pop() || '').trim();
  return /[A-Z]/.test(text) ? text : UNKNOWN_PROJECT;
}

export function statusRank(status: any) {
  const text = String(status ?? '');
  if (!text.trim()) return 3;
  const match = STATUS_RANK.find(([pattern]: any) => pattern.test(text));
  return match ? match[1] : 3;
}

/** Project names and abbreviations from a "Project | Code | Abbreviate" tab (ProjectsInD2). */
export function projectAliases(tabs: any) {
  const aliases = new Map();
  const isProjectTable = (tab: any) => /^project$/i.test(String(tab.values?.[0]?.[0] ?? '').trim()) && tab.values.length > 1;
  const abbreviationColumn = (tab: any) => (tab.values?.[0] || []).findIndex((cell: any) => /^abbreviat/i.test(String(cell ?? '').trim()));
  const table = tabs.find((tab: any) => isProjectTable(tab) && abbreviationColumn(tab) >= 0) ||
    tabs.find((tab: any) => /^projectsind2$/i.test(String(tab.title ?? '').trim()) && isProjectTable(tab));
  const column = table ? abbreviationColumn(table) : -1;
  for (const row of table?.values?.slice(1) || []) {
    const project = canonicalProject(row[0]);
    if (project === UNKNOWN_PROJECT) continue;
    aliases.set(project, project);
    const alias = column >= 0 ? row[column] : row[2];
    if (alias) aliases.set(String(alias).trim().toUpperCase(), project);
  }
  return aliases;
}

/** Project for a cluster tab title, e.g. "JNP ALL" → JUNIPER, "R2-M Zinnia" → ZINNIA; otherwise UNKNOWN. */
export function projectForTab(title: any, aliases: any) {
  const tokens = String(title).toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
  for (const token of tokens) if (aliases.has(token)) return aliases.get(token);
  return UNKNOWN_PROJECT;
}

function headerIndex(header: any) {
  const names = header.map((cell: any) => String(cell ?? '').trim().toLowerCase().replace(/\s+/g, ' '));
  const find = (...patterns: any[]) => names.findIndex((name: any) => patterns.some((pattern: any) => pattern.test(name)));
  return {
    project: find(/^project$/),
    name: find(/^name$/, /^nameen$/, /^owner name$/),
    phone: find(/^phone$/),
    mobile: find(/^mobile$/),
    secondary: find(/^secondary mobile$/),
    status: find(/^propertystatus$/, /^property status$/),
    responses: find(/^responses status$/, /^response status$/),
    plot: find(/^plot number$/),
    pNumber: find(/^p-number$/),
  };
}

const cellAt = (row: any, index: any) => (index >= 0 ? String(row[index] ?? '').trim() : '');

function numbersFrom(entries: any, rejected: any) {
  const numbers: any[] = [];
  for (const [raw, role] of entries) {
    if (!String(raw ?? '').trim()) continue;
    const result = normalizeOwnerPhone(raw);
    if (result.ok) {
      if (!numbers.some((number: any) => number.digits === result.digits)) numbers.push({ digits: result.digits, role, country: result.country });
    } else if (result.reason && result.reason !== 'empty') {
      rejected[result.reason] = (rejected[result.reason] || 0) + 1;
    }
  }
  return numbers;
}

/** Rows of one tab → records `{ tab, row, main, project, name, status, responses, numbers }`. */
export function recordsFromTab(tab: any, { main = false, aliases = new Map(), rejected = {} }: Record<string, any> = {}) {
  const values = tab.values || [];
  if (!values.length) return [];
  const header = headerIndex(values[0]);
  const structured = header.mobile >= 0 && (header.name >= 0 || header.project >= 0);
  const tabProject = main ? UNKNOWN_PROJECT : projectForTab(tab.title, aliases);
  const records: any[] = [];
  values.forEach((row: any, index: any) => {
    if (structured && index === 0) return;
    if (!Array.isArray(row) || !row.length) return;
    const project = structured && header.project >= 0 ? canonicalProject(row[header.project]) : UNKNOWN_PROJECT;
    const base = {
      tab: tab.title,
      row: index + 1,
      main,
      project: project === UNKNOWN_PROJECT ? tabProject : project,
      name: cellAt(row, header.name).replace(/\s+/g, ' '),
      status: cellAt(row, header.status),
      responses: cellAt(row, header.responses),
    };
    if (!structured) {
      // Headerless tabs often hold separate lists side by side; each cell is its own contact.
      for (const number of numbersFrom(row.map((cell: any) => [cell, 'cell']), rejected)) records.push({ ...base, numbers: [number] });
      return;
    }
    const entries = [[cellAt(row, header.mobile), 'mobile'], [cellAt(row, header.secondary), 'secondary'], [cellAt(row, header.phone), 'phone']];
    records.push({ ...base, numbers: numbersFrom(entries, rejected) });
  });
  return records;
}

class UnionFind {
  parent: any;

  constructor() { this.parent = new Map(); }
  find(key: any) {
    if (!this.parent.has(key)) this.parent.set(key, key);
    let root = key;
    while (this.parent.get(root) !== root) root = this.parent.get(root);
    while (this.parent.get(key) !== root) {
      const next = this.parent.get(key);
      this.parent.set(key, root);
      key = next;
    }
    return root;
  }
  union(a: any, b: any) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

/**
 * @param {Array<{title: string, values: any[][]}>} tabs
 * @returns {{ owners: object[], stats: object, aliases: Map<string,string> }}
 */
export function extractOwners(tabs: any, { mainTab = 'Sheet1', skipTabs = DEFAULT_SKIP_TABS }: Record<string, any> = {}) {
  const skip = new Set(skipTabs.map((name: any) => name.trim().toLowerCase()));
  const aliases = projectAliases(tabs);
  const rejected: Record<string, any> = {};
  const records: any[] = [];
  for (const tab of tabs) {
    const title = String(tab.title ?? '').trim();
    const main = title.toLowerCase() === mainTab.toLowerCase();
    if (!main && skip.has(title.toLowerCase())) continue;
    records.push(...recordsFromTab(tab, { main, aliases, rejected }));
  }

  const uf = new UnionFind();
  for (const record of records) {
    record.numbers.forEach((number: any) => uf.find(number.digits));
    for (let i = 1; i < record.numbers.length; i += 1) uf.union(record.numbers[0].digits, record.numbers[i].digits);
  }

  const groups = new Map();
  let rowsWithoutNumber = 0;
  records.forEach((record: any, order: any) => {
    if (!record.numbers.length) {
      if (record.main) rowsWithoutNumber += 1;
      return;
    }
    const root = uf.find(record.numbers[0].digits);
    if (!groups.has(root)) groups.set(root, { records: [], order });
    groups.get(root).records.push(record);
  });

  const owners = [...groups.values()].map(({ records: list, order }: any) => {
    const numbers = new Map();
    for (const record of list) {
      for (const number of record.numbers) {
        const rank = (record.main ? 0 : 10) + (ROLE_RANK as Record<string, any>)[number.role];
        const existing = numbers.get(number.digits);
        if (!existing || rank < existing.rank) numbers.set(number.digits, { ...number, rank });
      }
    }
    const sortedNumbers = [...numbers.values()].sort((a: any, b: any) => a.rank - b.rank).map(({ rank, ...number }: any) => number);
    const projects = [...new Set(list.map((record: any) => record.project).filter((project: any) => project !== UNKNOWN_PROJECT))];
    const flagRecord = list.find((record: any) => DO_NOT_CONTACT.test(record.responses));
    const named = list.find((record: any) => record.main && record.name) || list.find((record: any) => record.name);
    const status = list.map((record: any) => record.status).filter(Boolean).sort((a: any, b: any) => Number(statusRank(a)) - Number(statusRank(b)))[0] || '';
    return {
      key: sortedNumbers[0].digits,
      name: named?.name || '',
      numbers: sortedNumbers,
      bestNumber: sortedNumbers[0].digits,
      projects: projects.length ? projects : [UNKNOWN_PROJECT],
      status,
      statusRank: statusRank(status),
      inMain: list.some((record: any) => record.main),
      mainRows: [...new Set(list.filter((record: any) => record.main).map((record: any) => record.row))].sort((a: any, b: any) => a - b),
      flagged: Boolean(flagRecord),
      flagReason: flagRecord ? flagRecord.responses.slice(0, 80) : '',
      order,
    };
  });

  const projectCounts: Record<string, any> = {};
  for (const owner of owners) for (const project of owner.projects as string[]) projectCounts[project] = (projectCounts[project] || 0) + 1;
  return {
    owners,
    aliases,
    stats: {
      tabs: tabs.length,
      records: records.length,
      owners: owners.length,
      flagged: owners.filter((owner: any) => owner.flagged).length,
      mainRowsWithoutNumber: rowsWithoutNumber,
      rejected,
      projectCounts,
    },
  };
}

/** Owners that belong to any of `projects` (canonical names, case-insensitive). */
export function ownersForProjects(owners: any, projects: any) {
  const wanted = new Set(projects.map((project: any) => canonicalProject(project)));
  return owners.filter((owner: any) => owner.projects.some((project: any) => wanted.has(project)));
}
