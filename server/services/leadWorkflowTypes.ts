import { prisma } from '../database.js';
import { notificationService } from './NotificationService.js';

export const LEAD_SLA_HOURS = 4;
export const LEAD_MANAGER_ESCALATION_HOURS = 8;
export const LEAD_SLA_COOLDOWN_HOURS = 24;

export type LeadTaskLead = {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  status: string;
  source?: string | null;
  score?: number | null;
  createdAt: Date;
  lastContact?: Date | null;
  assignedToId?: string | null;
  createdById?: string | null;
  assignedTo?: { id: string; name?: string | null; email?: string | null } | null;
  property?: { id: string; title?: string | null; location?: string | null } | null;
};

export type LeadActivity = {
  id: string;
  action: string;
  description: string;
  createdAt: Date;
  user?: { id?: string | null; name?: string | null } | null;
  metadata?: unknown;
};

export type LeadViewing = {
  id: string;
  status: string;
  type?: string | null;
  scheduledAt: Date;
  createdAt?: Date;
  notes?: string | null;
  property?: { title?: string | null; location?: string | null } | null;
  agent?: { id?: string | null; name?: string | null } | null;
};

export type TimelineEntryType = 'inquiry' | 'call' | 'whatsapp' | 'task' | 'viewing' | 'offer' | 'note';

export type LeadTimelineEntry = {
  id: string;
  type: TimelineEntryType;
  title: string;
  description: string;
  createdAt: string;
  userName: string;
  metadata?: Record<string, unknown>;
};

export type CockpitLead = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  status: string;
  source: string;
  score: number;
  createdAt: string;
  lastContact: string | null;
  assignedToId: string | null;
  assignedToName: string;
  propertyTitle: string | null;
  propertyLocation: string | null;
  hoursOpen: number;
  slaRisk: 'breached' | 'at_risk' | 'healthy';
  priorityScore: number;
  priorityRank: number;
  nextAction: string;
};

export type TickDependencies = {
  prismaClient?: typeof prisma;
  notifications?: Pick<typeof notificationService, 'pushToUser'>;
  now?: Date;
};

export function getLeadHoursOpen(lead: LeadTaskLead, now: Date): number {
  return Math.max(0, Math.round(((now.getTime() - lead.createdAt.getTime()) / 36e5) * 10) / 10);
}
