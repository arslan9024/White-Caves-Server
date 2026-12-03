/**
 * Daily snapshots of the owners sheet (git-ignored, contain phone numbers) and
 * the difference to the previous day: new owners, removed owners, added numbers,
 * property status changes and new do-not-contact flags.
 *
 * Owners are matched by any shared number, because the owner key is the
 * owner's first number and can change when numbers are added.
 */

import fs from 'fs';
import path from 'path';

const FILE = /^owners-(\d{4}-\d{2}-\d{2})\.json$/;

export function compactOwners(owners: any) {
  return owners.map((owner: any) => ({
    key: owner.key,
    name: owner.name || '',
    projects: owner.projects || [],
    numbers: (owner.numbers || []).map((number: any) => number.digits),
    status: owner.status || '',
    flagged: Boolean(owner.flagged),
  }));
}

/** Changes from `before` to `after` (compact owner lists). */
export function diffOwners(before: any, after: any) {
  const byNumber = new Map();
  for (const owner of before) for (const number of owner.numbers) byNumber.set(number, owner);
  const matched = new Set();
  const diff: any = { added: [], removed: [], numbersAdded: [], statusChanged: [], newlyFlagged: [] };
  for (const owner of after) {
    const previous = owner.numbers.map((number: any) => byNumber.get(number)).find(Boolean);
    if (!previous) {
      diff.added.push(owner);
      continue;
    }
    matched.add(previous);
    const extra = owner.numbers.filter((number: any) => !previous.numbers.includes(number));
    if (extra.length) diff.numbersAdded.push({ owner, numbers: extra });
    if (previous.status !== owner.status) diff.statusChanged.push({ owner, from: previous.status, to: owner.status });
    if (owner.flagged && !previous.flagged) diff.newlyFlagged.push(owner);
  }
  diff.removed = before.filter((owner: any) => !matched.has(owner));
  return diff;
}

export function diffSummary(diff: any, previousDay: any) {
  if (!previousDay) return 'First owners snapshot saved; changes are reported from the next day.';
  const parts = [
    `${diff.added.length} new owner(s)`,
    `${diff.removed.length} removed`,
    `${diff.numbersAdded.length} with new numbers`,
    `${diff.statusChanged.length} status change(s)`,
    `${diff.newlyFlagged.length} newly do-not-contact`,
  ];
  return `Owners sheet since ${previousDay}: ${parts.join(', ')}.`;
}

export class OwnerSnapshotStore {
    directory: any;
  keep: any;
constructor({ directory = path.resolve('data', 'outreach', 'snapshots'), keep = 60 }: Record<string, any> = {}) {
    this.directory = directory;
    this.keep = keep;
  }

  days() {
    try {
      return fs.readdirSync(this.directory).map((name: any) => FILE.exec(name)?.[1]).filter(Boolean).sort();
    } catch (error: any) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  read(day: any) {
    const data = JSON.parse(fs.readFileSync(path.join(this.directory, `owners-${day}.json`), 'utf8'));
    return Array.isArray(data?.owners) ? data.owners : [];
  }

  /** Saves today's snapshot and returns the diff to the latest earlier day. */
  record(owners: any, day: any, { title = '' }: Record<string, any> = {}) {
    const compact = compactOwners(owners);
    const previousDay = this.days().filter((item: any) => item < day).pop() || null;
    const diff = previousDay ? diffOwners(this.read(previousDay), compact) : null;
    fs.mkdirSync(this.directory, { recursive: true });
    const file = path.join(this.directory, `owners-${day}.json`);
    fs.writeFileSync(file, JSON.stringify({ version: 1, day, title, owners: compact }));
    for (const old of this.days().slice(0, -this.keep)) {
      fs.rmSync(path.join(this.directory, `owners-${old}.json`), { force: true });
    }
    return { day, previousDay, diff, file, summary: diffSummary(diff, previousDay) };
  }
}
