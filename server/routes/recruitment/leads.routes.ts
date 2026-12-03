/**
 * leads.routes.js — Lead listing, status transitions & funnel analytics endpoints
 * Extracted from recruitment.js (Single Purpose File decomposition)
 */
import express from 'express';
import { ctx } from './recruitment.context.js';
import { LeadScoringIntegration } from '../../utils/LeadScoringIntegration.js';

const router = express.Router();

/**
 * GET /recruitment/leads?temperature=hot|warm|cold&jobId=?&limit=20
 * List qualified leads by temperature tier
 */
router.get('/leads', async (req: any, res: any) => {
  try {
    const { temperature, jobId, limit = 20 } = req.query;
    const parsedLimit = Math.min(parseInt(limit) || 20, 100);

    let query: Record<string, any> = {};
    if (temperature) {
      query.lead_temperature = temperature.toUpperCase();
    }
    if (jobId) {
      query.jobId = jobId;
    }

    // Try to fetch from database
    let leads: any[] = [];
    try {
      leads = await (ctx.prisma.leadScore as any).findMany({
        where: query,
        take: parsedLimit,
        orderBy: { overall_score: 'desc' },
        include: {
          candidate: {
            select: {
              id: true,
              email: true,
              first_name: true,
              lastName: true,
              phone: true,
              location: true,
            },
          },
        },
      });
    } catch (dbError: any) {
      console.warn('Could not query database:', dbError.message);
    }

    // Format response
    const formattedLeads = leads.map((lead: any) => ({
      candidate_id: lead.candidate_id,
      candidate: lead.candidate,
      overall_score: lead.overall_score,
      temperature: lead.lead_temperature,
      qualification: lead.qualificationLevel,
      recommendations: lead.recommendations,
      scoredAt: lead.createdAt,
    }));

    // Get temperature breakdown
    const breakdown = {
      HOT: formattedLeads.filter((l: any) => l.temperature === 'HOT').length,
      WARM: formattedLeads.filter((l: any) => l.temperature === 'WARM').length,
      COLD: formattedLeads.filter((l: any) => l.temperature === 'COLD').length,
    };

    return res.json({
      success: true,
      filters: { temperature, jobId, limit: parsedLimit },
      leadsCount: formattedLeads.length,
      breakdown,
      leads: formattedLeads,
    });
  } catch (error: any) {
    console.error('Lead listing error:', error);
    return res.status(500).json({
      error: 'Failed to list leads',
      details: error.message,
    });
  }
});

/**
 * PATCH /recruitment/leads/:candidate_id/status
 * Update lead status and trigger recommended actions
 */
router.patch('/leads/:candidate_id/status', async (req: any, res: any) => {
  try {
    const { candidate_id } = req.params;
    const { newStatus, jobId, notes } = req.body;

    if (!newStatus) {
      return res.status(400).json({
        error: 'newStatus is required',
        validStatuses: [
          'hot_interview_scheduled',
          'warm_under_review',
          'cold_archived',
          'nurture_sequence',
        ],
      });
    }

    // Fetch lead data
    let leadData: any = null;
    try {
      leadData = await (ctx.prisma.leadScore as any).findFirst({
        where: { candidate_id, jobId: jobId || null },
        orderBy: { createdAt: 'desc' },
      });
    } catch (e: any) {
      console.warn('Could not fetch lead data');
    }

    // Get integration insights
    const integrationResult = LeadScoringIntegration.integrateWithInterviewScheduling(
      { candidate_id, leadScore: leadData, resumeScore: leadData?.score_breakdown?.resumeScore || 0 },
      null // Passing null for service - would be actual service in production
    );

    // Log the status update
    const updateLog = {
      candidate_id,
      jobId,
      oldStatus: leadData?.lead_temperature,
      newStatus,
      notes,
      updatedAt: new Date(),
      integrationDecision: integrationResult.decision,
    };

    try {
      await ctx.prisma.candidate.update({
        where: { id: candidate_id },
        data: {
          lead_temperature: newStatus.split('_')[0].toUpperCase(),
          updatedAt: new Date(),
        },
      });
    } catch (dbError: any) {
      console.warn('Could not update candidate record');
    }

    return res.json({
      success: true,
      candidate_id,
      updated: {
        status: newStatus,
        notes,
        integrationActions: integrationResult.decision?.autoActions || [],
        timestamp: new Date(),
      },
    });
  } catch (error: any) {
    console.error('Lead status update error:', error);
    return res.status(500).json({
      error: 'Failed to update lead status',
      details: error.message,
    });
  }
});

/**
 * GET /recruitment/analytics/lead-funnel?jobId=?
 * Analytics on lead quality distribution and KPIs
 */
router.get('/analytics/lead-funnel', async (req: any, res: any) => {
  try {
    const { jobId } = req.query;

    let query: Record<string, any> = {};
    if (jobId) {
      query.jobId = jobId;
    }

    // Fetch all lead scores
    let allLeads: any[] = [];
    try {
      allLeads = await (ctx.prisma.leadScore as any).findMany({
        where: query,
        select: {
          overall_score: true,
          lead_temperature: true,
          qualificationLevel: true,
          score_breakdown: true,
          createdAt: true,
        },
      });
    } catch (dbError: any) {
      console.warn('Could not fetch lead data from database');
    }

    // If no database data, return template analytics
    if (allLeads.length === 0) {
      return res.json({
        success: true,
        analytics: {
          totalLeads: 0,
          temperatureDistribution: {
            HOT: 0,
            WARM: 0,
            COLD: 0,
          },
          qualificationDistribution: {
            Excellent: 0,
            Good: 0,
            Fair: 0,
            Weak: 0,
            Poor: 0,
          },
          scoreDistribution: {
            '80-100': 0,
            '60-79': 0,
            '40-59': 0,
            '0-39': 0,
          },
          averageScores: {
            overall: 0,
            resume: 0,
            conversation: 0,
            engagement: 0,
          },
          kpis: {
            hotLeadPercentage: 0,
            averageQualification: 'Unknown',
            conversionPotential: 'Unknown',
          },
          jobId: jobId || 'all',
          generatedAt: new Date(),
        },
      });
    }

    // Calculate analytics
    const temperatureBreakdown = {
      HOT: allLeads.filter((l: any) => l.lead_temperature === 'HOT').length,
      WARM: allLeads.filter((l: any) => l.lead_temperature === 'WARM').length,
      COLD: allLeads.filter((l: any) => l.lead_temperature === 'COLD').length,
    };

    const qualificationBreakdown = {
      Excellent: allLeads.filter((l: any) => l.qualificationLevel === 'Excellent').length,
      Good: allLeads.filter((l: any) => l.qualificationLevel === 'Good').length,
      Fair: allLeads.filter((l: any) => l.qualificationLevel === 'Fair').length,
      Weak: allLeads.filter((l: any) => l.qualificationLevel === 'Weak').length,
      Poor: allLeads.filter((l: any) => l.qualificationLevel === 'Poor').length,
    };

    const scoreDistribution = {
      '80-100': allLeads.filter((l: any) => l.overall_score >= 80).length,
      '60-79': allLeads.filter((l: any) => l.overall_score >= 60 && l.overall_score < 80).length,
      '40-59': allLeads.filter((l: any) => l.overall_score >= 40 && l.overall_score < 60).length,
      '0-39': allLeads.filter((l: any) => l.overall_score < 40).length,
    };

    const avgoverall_score = (
      allLeads.reduce((sum: any, l: any) => sum + l.overall_score, 0) / allLeads.length
    ).toFixed(1);
    const avgResumeScore = (
      allLeads.reduce((sum: any, l: any) => sum + (l.score_breakdown?.resumeScore || 0), 0) / allLeads.length
    ).toFixed(1);
    const avgConversationScore = (
      allLeads.reduce((sum: any, l: any) => sum + (l.score_breakdown?.conversationScore || 0), 0) /
      allLeads.length
    ).toFixed(1);
    const avgEngagementScore = (
      allLeads.reduce((sum: any, l: any) => sum + (l.score_breakdown?.engagementVelocity || 0), 0) /
      allLeads.length
    ).toFixed(1);

    return res.json({
      success: true,
      analytics: {
        totalLeads: allLeads.length,
        temperatureDistribution: temperatureBreakdown,
        qualificationDistribution: qualificationBreakdown,
        scoreDistribution,
        averageScores: {
          overall: parseFloat(avgoverall_score),
          resume: parseFloat(avgResumeScore),
          conversation: parseFloat(avgConversationScore),
          engagement: parseFloat(avgEngagementScore),
        },
        kpis: {
          hotLeadPercentage: ((temperatureBreakdown.HOT / allLeads.length) * 100).toFixed(1),
          warmLeadPercentage: ((temperatureBreakdown.WARM / allLeads.length) * 100).toFixed(1),
          coldLeadPercentage: ((temperatureBreakdown.COLD / allLeads.length) * 100).toFixed(1),
          averageQualification: Object.keys(qualificationBreakdown).reduce((a: any, b: any) =>
            (qualificationBreakdown as Record<string, any>)[a] > (qualificationBreakdown as Record<string, any>)[b] ? a : b
          ),
          conversionPotential:
            parseFloat(avgoverall_score) > 70
              ? 'High'
              : parseFloat(avgoverall_score) > 50
                ? 'Medium'
                : 'Low',
        },
        jobId: jobId || 'all',
        generatedAt: new Date(),
      },
    });
  } catch (error: any) {
    console.error('Lead funnel analytics error:', error);
    return res.status(500).json({
      error: 'Failed to generate analytics',
      details: error.message,
    });
  }
});

export default router;
