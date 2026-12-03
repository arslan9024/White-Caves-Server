/**
 * @deprecated PRISMA MIGRATION � This Mongoose model is scheduled for removal.
 * Replacement: prisma/schema.prisma + src/lib/prisma.ts
 * Do NOT add new fields here. Use Prisma schema instead.
 */
import { prisma } from '../database.js';

export class ApplicationModel {
  static async create(data: any) {
    return prisma.application.create({
      data: {
        candidate_id: data.candidate_id,
        job_id: data.job_id,
        status: data.status || 'applied',
        notes: data.notes
      },
      include: {
        candidate: true,
        job: true
      }
    });
  }

  static async findById(id: any) {
    return prisma.application.findUnique({
      where: { id },
      include: {
        candidate: true,
        job: true
      }
    });
  }

  static async findByJobAndCandidate(jobId: any, candidateId: any) {
    return prisma.application.findFirst({
      where: {
        job_id: jobId,
        candidate_id: candidateId
      }
    });
  }

  static async findAll(filters: Record<string, any> = {}) {
    return prisma.application.findMany({
      where: filters,
      include: {
        candidate: true,
        job: true
      },
      orderBy: { applied_at: 'desc' }
    });
  }

  static async findByJobId(jobId: any) {
    return prisma.application.findMany({
      where: { job_id: jobId },
      include: {
        candidate: true
      },
      orderBy: { applied_at: 'desc' }
    });
  }

  static async findByCandidateId(candidateId: any) {
    return prisma.application.findMany({
      where: { candidate_id: candidateId },
      include: {
        job: true
      },
      orderBy: { applied_at: 'desc' }
    });
  }

  static async updateStatus(id: any, status: any) {
    return prisma.application.update({
      where: { id },
      data: { status }
    });
  }

  static async updateWhatsAppStatus(id: any, msgId: any) {
    return prisma.application.update({
      where: { id },
      data: {
        whatsapp_sent: true,
        whatsapp_msg_id: msgId
      }
    });
  }

  static async update(id: any, data: any) {
    return prisma.application.update({
      where: { id },
      data: {
        status: data.status,
        notes: data.notes,
        whatsapp_sent: data.whatsapp_sent,
        whatsapp_msg_id: data.whatsapp_msg_id
      }
    });
  }

  static async delete(id: any) {
    return prisma.application.delete({
      where: { id }
    });
  }

  static async getApplicationsByStatus(status: any) {
    return prisma.application.findMany({
      where: { status },
      include: {
        candidate: true,
        job: true
      }
    });
  }

  static async countByStatus(status: any) {
    return prisma.application.count({
      where: { status }
    });
  }
}

export default ApplicationModel;
