/**
 * @deprecated PRISMA MIGRATION � This Mongoose model is scheduled for removal.
 * Replacement: prisma/schema.prisma + src/lib/prisma.ts
 * Do NOT add new fields here. Use Prisma schema instead.
 */
import { prisma } from '../database.js';

export class CandidateModel {
  static async create(data: any) {
    return prisma.candidate.create({
      data: {
        email: data.email,
        phone: data.phone,
        first_name: data.first_name,
        last_name: data.last_name,
        location: data.location,
        linkedin_url: data.linkedin_url,
        resume_url: data.resume_url,
        resume_text: data.resume_text,
        source: data.source || 'manual_upload',
        status: data.status || 'new',
        notes: data.notes
      }
    });
  }

  static async findById(id: any) {
    return prisma.candidate.findUnique({
      where: { id },
      include: {
        applications: true,
        scores: true,
        interviews: true
      }
    });
  }

  static async findByEmail(email: any) {
    return prisma.candidate.findUnique({
      where: { email }
    });
  }

  static async findAll(filters: Record<string, any> = {}) {
    return prisma.candidate.findMany({
      where: filters,
      include: {
        applications: true,
        scores: { orderBy: { scored_at: 'desc' }, take: 1 }
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  static async update(id: any, data: any) {
    return prisma.candidate.update({
      where: { id },
      data: {
        email: data.email,
        phone: data.phone,
        first_name: data.first_name,
        last_name: data.last_name,
        location: data.location,
        linkedin_url: data.linkedin_url,
        resume_url: data.resume_url,
        resume_text: data.resume_text,
        status: data.status,
        notes: data.notes
      }
    });
  }

  static async delete(id: any) {
    return prisma.candidate.delete({
      where: { id }
    });
  }

  static async updateStatus(id: any, status: any) {
    return prisma.candidate.update({
      where: { id },
      data: { status }
    });
  }

  static async getWithLatestScore(id: any) {
    return prisma.candidate.findUnique({
      where: { id },
      include: {
        scores: {
          orderBy: { scored_at: 'desc' },
          take: 1
        },
        applications: true,
        interviews: true
      }
    });
  }
}

export default CandidateModel;
