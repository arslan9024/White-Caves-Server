import { prisma } from '../database.js';
import {
  LEAD_SLA_HOURS,
  LEAD_MANAGER_ESCALATION_HOURS,
  LEAD_SLA_COOLDOWN_HOURS,
  type LeadTaskLead,
  type LeadActivity,
  type LeadViewing,
  type TimelineEntryType,
  type LeadTimelineEntry,
  type CockpitLead,
  getLeadHoursOpen,
} from './leadWorkflowTypes.js';
export {
  LEAD_SLA_HOURS,
  LEAD_MANAGER_ESCALATION_HOURS,
  LEAD_SLA_COOLDOWN_HOURS,
  type LeadTimelineEntry,
  type CockpitLead,
};
export { runLeadSlaEscalationTick } from './leadSlaEscalation.js';

const TASK_COLUMN_KEYS = ['overdue', 'today', 'upcoming'] as const;
type TaskColumnKey = (typeof TASK_COLUMN_KEYS)[number];

function getLeadSlaRisk(lead: LeadTaskLead, now: Date): CockpitLead['slaRisk'] {
  const hoursOpen = getLeadHoursOpen(lead, now);
  const awaitingFirstResponse = ['new', 'contacted'].includes(lead.status);
  if (awaitingFirstResponse && hoursOpen >= LEAD_SLA_HOURS) return 'breached';
  if (awaitingFirstResponse && hoursOpen >= Math.max(1, LEAD_SLA_HOURS / 2)) return 'at_risk';
  return 'healthy';
}

function getStatusWeight(status: string): number {
  switch (status) {
    case 'viewing':
      return 40;
    case 'qualified':
      return 32;
    case 'contacted':
      return 24;
    case 'new':
      return 18;
    case 'offered':
      return 16;
    default:
      return 10;
  }
}

function getNextAction(status: string, slaRisk: CockpitLead['slaRisk']): string {
  if (slaRisk === 'breached') return 'Respond immediately';
  if (slaRisk === 'at_risk') return 'Contact before SLA';
  if (status === 'qualified') return 'Confirm qualification';
  if (status === 'viewing') return 'Prepare viewing';
  return 'Advance follow-up';
}

function getTaskColumn(lead: LeadTaskLead, now: Date): TaskColumnKey {
  const slaRisk = getLeadSlaRisk(lead, now);
  if (slaRisk === 'breached') return 'overdue';
  if (lead.createdAt.toDateString() === now.toDateString() || ['qualified', 'viewing'].includes(lead.status)) {
    return 'today';
  }
  return 'upcoming';
}

function mapCockpitLead(lead: LeadTaskLead, now: Date): CockpitLead {
  const hoursOpen = getLeadHoursOpen(lead, now);
  const slaRisk = getLeadSlaRisk(lead, now);
  const priorityBonus = slaRisk === 'breached' ? 80 : slaRisk === 'at_risk' ? 35 : 0;
  const priorityScore =
    priorityBonus +
    getStatusWeight(lead.status) +
    Math.round(hoursOpen * 3) +
    Math.round((lead.score ?? 0) * 0.4);

  return {
    id: lead.id,
    name: lead.name,
    phone: lead.phone ?? 'No phone',
    email: lead.email ?? null,
    status: lead.status,
    source: lead.source ?? 'direct',
    score: lead.score ?? 0,
    createdAt: lead.createdAt.toISOString(),
    lastContact: lead.lastContact?.toISOString() ?? null,
    assignedToId: lead.assignedToId ?? null,
    assignedToName: lead.assignedTo?.name ?? 'Unassigned',
    propertyTitle: lead.property?.title ?? null,
    propertyLocation: lead.property?.location ?? null,
    hoursOpen,
    slaRisk,
    priorityScore,
    priorityRank: 0,
    nextAction: getNextAction(lead.status, slaRisk),
  };
}

export function buildLeadTaskCockpit(leads: LeadTaskLead[], now = new Date()) {
  const columnByLeadId = new Map<string, TaskColumnKey>(
    leads.map((lead: any) => [lead.id, getTaskColumn(lead, now)])
  );
  const sorted = leads
    .map((lead: any) => mapCockpitLead(lead, now))
    .sort((a: any, b: any) => b.priorityScore - a.priorityScore || b.score - a.score || a.hoursOpen - b.hoursOpen)
    .map((lead: any, index: any) => ({ ...lead, priorityRank: index + 1 }));

  const columns: Record<TaskColumnKey, CockpitLead[]> = {
    overdue: [],
    today: [],
    upcoming: [],
  };
  sorted.forEach((lead: any) => {
    columns[columnByLeadId.get(lead.id) ?? 'upcoming'].push(lead);
  });

  return {
    summary: {
      total: sorted.length,
      overdue: columns.overdue.length,
      today: columns.today.length,
      upcoming: columns.upcoming.length,
      breached: sorted.filter((lead: any) => lead.slaRisk === 'breached').length,
    },
    columns,
    leads: sorted,
  };
}

function getTimelineType(action: string): TimelineEntryType {
  if (action.includes('whatsapp')) return 'whatsapp';
  if (action.includes('call')) return 'call';
  if (action.includes('offer')) return 'offer';
  if (action.includes('task') || action.includes('sla') || action.includes('reminder') || action.includes('bulk_action')) {
    return 'task';
  }
  return 'note';
}

function getTimelineTitle(type: TimelineEntryType): string {
  switch (type) {
    case 'inquiry':
      return 'Inquiry captured';
    case 'call':
      return 'Call logged';
    case 'whatsapp':
      return 'WhatsApp touchpoint';
    case 'task':
      return 'Task update';
    case 'viewing':
      return 'Viewing milestone';
    case 'offer':
      return 'Offer activity';
    default:
      return 'CRM note';
  }
}

export function buildLeadTimeline(input: {
  lead: LeadTaskLead;
  activities: LeadActivity[];
  viewings: LeadViewing[];
}): LeadTimelineEntry[] {
  const inquiryEntry: LeadTimelineEntry = {
    id: `lead-${input.lead.id}-created`,
    type: 'inquiry',
    title: 'Inquiry captured',
    description:
      input.lead.source === 'homepage_search'
        ? 'Web search inquiry captured and routed into CRM.'
        : `Lead entered CRM from ${input.lead.source ?? 'direct'} source.`,
    createdAt: input.lead.createdAt.toISOString(),
    userName: input.lead.assignedTo?.name ?? 'White Caves',
    metadata: {
      source: input.lead.source ?? 'direct',
      propertyTitle: input.lead.property?.title ?? null,
    },
  };

  const activityEntries = input.activities.map((activity: any) => {
    const type = getTimelineType(activity.action);
    return {
      id: activity.id,
      type,
      title: getTimelineTitle(type),
      description: activity.description,
      createdAt: activity.createdAt.toISOString(),
      userName: activity.user?.name ?? 'System',
      metadata: (activity.metadata as Record<string, unknown> | null) ?? undefined,
    } satisfies LeadTimelineEntry;
  });

  const viewingEntries = input.viewings.map((viewing: any) => ({
    id: `viewing-${viewing.id}`,
    type: 'viewing' as const,
    title: 'Viewing milestone',
    description: `${viewing.status === 'completed' ? 'Completed' : 'Scheduled'} ${viewing.type ?? 'in-person'} viewing${viewing.property?.title ? ` for ${viewing.property.title}` : ''}`,
    createdAt: (viewing.createdAt ?? viewing.scheduledAt).toISOString(),
    userName: viewing.agent?.name ?? 'Viewing desk',
    metadata: {
      scheduledAt: viewing.scheduledAt.toISOString(),
      status: viewing.status,
      notes: viewing.notes ?? null,
    },
  }));

  return [inquiryEntry, ...activityEntries, ...viewingEntries].sort(
    (a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}
