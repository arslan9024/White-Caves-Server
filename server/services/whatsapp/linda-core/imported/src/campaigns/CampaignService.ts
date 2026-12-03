import { Campaign, DailyLimit, CampaignMessageLog } from '../database/schemas/CampaignSchema.js';
import { v4 as uuidv4 } from 'uuid';
import { Logger } from '../core/Logger.js';

const logger = new Logger('CampaignService');

/**
 * CampaignService - Main orchestration for campaign management
 * Handles:
 * - Campaign CRUD operations
 * - Daily limit tracking
 * - Contact target management
 * - Campaign statistics
 */
class CampaignService {
  [key: string]: any;
  _idempotencyIndexPromise = null;

  async _ensureIdempotencyIndex() {
    if (!this._idempotencyIndexPromise) {
      this._idempotencyIndexPromise = CampaignMessageLog.collection.createIndex(
        { idempotencyKey: 1 },
        { unique: true, sparse: true }
      );
    }
    return this._idempotencyIndexPromise;
  }
  
  /**
   * Create a new campaign
   */
  async createCampaign(campaignConfig: any) {
    try {
      logger.info(`Creating campaign: ${campaignConfig.name}`);
      
      // Validate required fields
      if (!campaignConfig.campaignId || !campaignConfig.name || !campaignConfig.messageTemplate) {
        throw new Error('Missing required fields: campaignId, name, messageTemplate');
      }
      
      const campaign = new Campaign({
        ...campaignConfig,
        createdAt: new Date(),
        updatedAt: new Date(),
        stats: {
          totalContacts: 0,
          sentCount: 0,
          failedCount: 0,
          deliveredCount: 0,
          readCount: 0,
          skippedCount: 0
        }
      });
      
      await campaign.save();
      logger.info(`Campaign created successfully: ${campaignConfig.campaignId}`);
      
      return {
        success: true,
        campaign
      };
    } catch (error: any) {
      logger.error(`Failed to create campaign: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }
  
  /**
   * Get campaign by ID
   */
  async getCampaignById(campaignId: any) {
    try {
      const campaign = await Campaign.findOne({ campaignId });
      
      if (!campaign) {
        return { success: false, error: 'Campaign not found' };
      }
      
      return { success: true, campaign };
    } catch (error: any) {
      logger.error(`Failed to get campaign: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * List all campaigns with optional filtering
   */
  async listCampaigns(filters: Record<string, any> = {}) {
    try {
      const query: Record<string, any> = {};
      
      if (filters.status) query.status = filters.status;
      if (filters.enabled !== undefined) query['schedule.enabled'] = filters.enabled;
      
      const campaigns = await Campaign.find(query)
        .sort({ createdAt: -1 })
        .limit(filters.limit || 100);
      
      return { success: true, campaigns, count: campaigns.length };
    } catch (error: any) {
      logger.error(`Failed to list campaigns: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Update campaign configuration
   */
  async updateCampaign(campaignId: any, updates: any) {
    try {
      const campaign = await Campaign.findOneAndUpdate(
        { campaignId },
        { $set: { ...updates, updatedAt: new Date() } },
        { new: true }
      );
      
      if (!campaign) {
        return { success: false, error: 'Campaign not found' };
      }
      
      logger.info(`Campaign updated: ${campaignId}`);
      return { success: true, campaign };
    } catch (error: any) {
      logger.error(`Failed to update campaign: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Delete campaign
   */
  async deleteCampaign(campaignId: any) {
    try {
      const result = await Campaign.deleteOne({ campaignId });
      
      if (result.deletedCount === 0) {
        return { success: false, error: 'Campaign not found' };
      }
      
      logger.info(`Campaign deleted: ${campaignId}`);
      return { success: true };
    } catch (error: any) {
      logger.error(`Failed to delete campaign: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Get or create daily limit tracker for a campaign
   */
  async getOrCreateDailyLimit(campaignId: any, accountNumber: any) {
    try {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      
      let dailyLimit = await DailyLimit.findOne({
        campaignId,
        accountNumber,
        date: today
      });
      
      if (!dailyLimit) {
        // Create new daily limit tracker
        const resetTime = new Date(today.getTime() + 24 * 60 * 60 * 1000);
        
        dailyLimit = new DailyLimit({
          campaignId,
          accountNumber,
          date: today,
          sentCount: 0,
          failedCount: 0,
          failedQueue: [],
          resetAt: resetTime
        });
        
        await dailyLimit.save();
        logger.debug(`Created daily limit tracker for ${campaignId} on ${accountNumber}`);
      }
      
      return { success: true, dailyLimit };
    } catch (error: any) {
      logger.error(`Failed to get/create daily limit: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Check if campaign can send another message today
   */
  async canSendMessage(campaignId: any, accountNumber: any, messagesPerDay: any) {
    try {
      const result = await this.getOrCreateDailyLimit(campaignId, accountNumber);
      
      if (!result.success) {
        return { success: false, error: result.error };
      }
      
      const dailyLimit = result.dailyLimit;
      const canSend = dailyLimit.sentCount < messagesPerDay;
      const remaining = messagesPerDay - dailyLimit.sentCount;
      
      return {
        success: true,
        canSend,
        sentToday: dailyLimit.sentCount,
        remaining: Math.max(0, remaining),
        dailyLimit: messagesPerDay
      };
    } catch (error: any) {
      logger.error(`Failed to check send permission: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Record a message as sent
   */
  async recordMessageSent(campaignId: any, contactPhone: any, contactName: any, messageText: any, agentPhone = null) {
    try {
      if (!campaignId || !contactPhone || !messageText) {
        throw new Error('Missing required fields: campaignId, contactPhone, messageText');
      }
      
      // Create message log entry
      const messageId = uuidv4();
      const messageLog = new CampaignMessageLog({
        messageId,
        campaignId,
        contactPhone,
        contactName,
        messageText,
        agentPhone,
        status: 'sent',
        sentAt: new Date(),
        createdAt: new Date()
      });
      
      await messageLog.save();
      
      // Increment campaign sent count
      await Campaign.updateOne(
        { campaignId },
        { 
          $inc: { 'stats.sentCount': 1 },
          updatedAt: new Date()
        }
      );
      
      // Update daily limit
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      
      await DailyLimit.updateOne(
        { campaignId, contactPhone, date: today },
        {
          $inc: { sentCount: 1 },
          $set: { updatedAt: new Date() }
        }
      );
      
      return { success: true, messageId, messageLog };
    } catch (error: any) {
      logger.error(`Failed to record sent message: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  async reserveCampaignMessage(campaignId: any, contactPhone: any, contactName: any, messageText: any, accountPhone: any, messagePart = '') {
    await this._ensureIdempotencyIndex();
    const utcDay = new Date().toISOString().slice(0, 10);
    const idempotencyKey = `${campaignId}:${utcDay}:${String(contactPhone).replace(/\D/g, '')}${messagePart ? `:${messagePart}` : ''}`;
    const existing = await CampaignMessageLog.findOne({ idempotencyKey });
    if (existing) return { success: true, duplicate: true, log: existing };

    const log = new CampaignMessageLog({
      messageId: uuidv4(),
      idempotencyKey,
      campaignId,
      contactPhone,
      contactName,
      messageText,
      agentPhone: accountPhone,
      status: 'queued',
      queuedAt: new Date()
    });

    try {
      await log.save();
      return { success: true, duplicate: false, log };
    } catch (error: any) {
      if (error.code === 11000) {
        const duplicate = await CampaignMessageLog.findOne({ idempotencyKey });
        if (duplicate) return { success: true, duplicate: true, log: duplicate };
      }
      throw error;
    }
  }

  async completeReservedCampaignMessage(messageId: any) {
    const log = await CampaignMessageLog.findOneAndUpdate(
      { messageId, status: 'queued' },
      { $set: { status: 'sent', sentAt: new Date() } },
      { new: true }
    );
    if (!log) return { success: false, error: 'Message reservation is not pending.' };

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    await Promise.all([
      Campaign.updateOne({ campaignId: log.campaignId }, { $inc: { 'stats.sentCount': 1 }, updatedAt: new Date() }),
      DailyLimit.updateOne(
        { campaignId: log.campaignId, accountNumber: log.agentPhone, date: today },
        { $inc: { sentCount: 1 }, $set: { updatedAt: new Date() } },
        { upsert: true }
      )
    ]);
    return { success: true, log };
  }

  async failReservedCampaignMessage(messageId: any, reason: any) {
    return CampaignMessageLog.updateOne(
      { messageId, status: 'queued' },
      { $set: { status: 'failed', failedAt: new Date(), errorReason: reason } }
    );
  }

  /**
   * Count a delivered message toward today's per-account cap for a non-campaign
   * sender (e.g. the API queue worker), using the same DailyLimit rows as campaigns.
   */
  async incrementDailySent(limitId: any, accountNumber: any) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    return DailyLimit.updateOne(
      { campaignId: limitId, accountNumber, date: today },
      {
        $inc: { sentCount: 1 },
        $set: { updatedAt: new Date() },
        $setOnInsert: { resetAt: new Date(today.getTime() + 24 * 60 * 60 * 1000) }
      },
      { upsert: true }
    );
  }
  
  /**
   * Record a message as failed for retry
   */
  async recordMessageFailed(campaignId: any, accountNumber: any, contactPhone: any, contactName: any, messageText: any, failureReason: any) {
    try {
      if (!campaignId || !contactPhone) {
        throw new Error('Missing required fields');
      }
      
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      
      // Add to failed queue for next day retry
      await DailyLimit.updateOne(
        { campaignId, accountNumber, date: today },
        {
          $push: {
            failedQueue: {
              contactPhone,
              contactName,
              messageText,
              failedAt: new Date(),
              failureReason,
              retryCount: 0
            }
          },
          $inc: { failedCount: 1 }
        },
        { upsert: true }
      );
      
      // Also update campaign stats
      await Campaign.updateOne(
        { campaignId },
        { 
          $inc: { 'stats.failedCount': 1 },
          updatedAt: new Date()
        }
      );
      
      return { success: true };
    } catch (error: any) {
      logger.error(`Failed to record failed message: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Get failed messages from previous day for retry
   */
  async getFailedMessagesForRetry(campaignId: any, accountNumber: any) {
    try {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
      
      const dailyLimit = await DailyLimit.findOne({
        campaignId,
        accountNumber,
        date: yesterday
      });
      
      if (!dailyLimit || !dailyLimit.failedQueue) {
        return { success: true, failedMessages: [] };
      }
      
      return {
        success: true,
        failedMessages: dailyLimit.failedQueue || []
      };
    } catch (error: any) {
      logger.error(`Failed to get retry messages: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Get campaign statistics
   */
  async getCampaignStats(campaignId: any) {
    try {
      const campaign = await Campaign.findOne({ campaignId });
      
      if (!campaign) {
        return { success: false, error: 'Campaign not found' };
      }
      
      // Get message logs for additional analytics
      const messageLogs = await CampaignMessageLog.find({ campaignId });
      const deliveredCount = messageLogs.filter((m: any) => m.status === 'delivered').length;
      const readCount = messageLogs.filter((m: any) => m.status === 'read').length;
      const failedCount = messageLogs.filter((m: any) => m.status === 'failed').length;
      
      return {
        success: true,
        stats: {
          campaignId,
          name: campaign.name,
          status: campaign.status,
          totalContacts: campaign.stats.totalContacts,
          sentCount: campaign.stats.sentCount,
          deliveredCount,
          readCount,
          failedCount,
          skippedCount: campaign.stats.skippedCount,
          successRate: campaign.getSuccessRate(),
          createdAt: campaign.createdAt,
          lastExecutionAt: campaign.stats.lastExecutionAt,
          nextExecutionAt: campaign.stats.nextExecutionAt
        }
      };
    } catch (error: any) {
      logger.error(`Failed to get campaign stats: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Get daily statistics for a campaign
   */
  async getDailyStats(campaignId: any, accountNumber: any) {
    try {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      
      const dailyLimit = await DailyLimit.findOne({
        campaignId,
        accountNumber,
        date: today
      });
      
      if (!dailyLimit) {
        return {
          success: true,
          dailyStats: {
            campaignId,
            accountNumber,
            date: today,
            sentCount: 0,
            failedCount: 0,
            remainingQuota: 0,
            failedQueue: []
          }
        };
      }
      
      return {
        success: true,
        dailyStats: {
          campaignId,
          accountNumber,
          date: today,
          sentCount: dailyLimit.sentCount,
          failedCount: dailyLimit.failedCount,
          remainingQuota: dailyLimit.getRemainingQuota(10), // Default 10/day
          failedQueue: dailyLimit.failedQueue || [],
          executionStarted: dailyLimit.executionStarted,
          executionCompleted: dailyLimit.executionCompleted,
          resetAt: dailyLimit.resetAt
        }
      };
    } catch (error: any) {
      logger.error(`Failed to get daily stats: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Reset daily counters (called at midnight)
   */
  async resetDailyCounters() {
    try {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      
      const result = await DailyLimit.updateMany(
        { resetAt: { $lte: new Date() } },
        {
          $set: {
            date: today,
            sentCount: 0,
            failedCount: 0,
            resetAt: new Date(today.getTime() + 24 * 60 * 60 * 1000),
            updatedAt: new Date()
          }
        }
      );
      
      logger.info(`Daily counters reset for ${result.modifiedCount} records`);
      
      return { success: true, resetCount: result.modifiedCount };
    } catch (error: any) {
      logger.error(`Failed to reset daily counters: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
}

export const campaignService = new CampaignService();
export default CampaignService;
