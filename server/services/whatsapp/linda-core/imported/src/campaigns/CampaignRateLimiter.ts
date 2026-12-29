import { campaignService } from './CampaignService.js';
import { DailyLimit } from '../database/schemas/CampaignSchema.js';
import { Logger } from '../core/Logger.js';
import { workingHoursConfig, isWithinWorkingHours as isInsideWorkingHours } from './WorkingHours.js';

const logger = new Logger('CampaignRateLimiter');

/**
 * CampaignRateLimiter - Enforce rate limits for campaigns
 * 
 * WhatsApp Rate Limits:
 * - 45 messages per day per account (hard limit to avoid banning)
 * - Campaign-specific limits (typically 10/day)
 * 
 * This service ensures we never exceed these limits
 */
class CampaignRateLimiter {
  
  // Global rate limit constants
  WHATSAPP_DAILY_LIMIT = 45;          // WhatsApp's hard limit
  CHECK_INTERVAL = 1000;              // Check rate limit every 1 second
  RESET_HOUR_UTC = 0;                 // Reset at midnight UTC
  
  accountLimits: any;
  campaignLimits: any;
  recentFailures: any;
  failureThreshold: any;
  failureWindowMs: any;
  cooldownMs: any;

  constructor() {
    this.accountLimits = new Map();    // Track per-account limits
    this.campaignLimits = new Map();   // Track per-campaign limits
    this.recentFailures = new Map();
    this.failureThreshold = 5;
    this.failureWindowMs = 10 * 60 * 1000;
    this.cooldownMs = 5 * 60 * 1000;
  }
  
  /**
   * Check if we can send a message for a campaign
   * Returns detailed permission with reasons
   */
  async canSendMessage(campaignId: any, accountPhone: any, messagesPerDayLimit = 10) {
    try {
      if (!campaignId || !accountPhone) {
        return {
          allowed: false,
          reason: 'Missing required parameters'
        };
      }

      const failures = this._getRecentFailures(accountPhone);
      if (failures.length >= this.failureThreshold) {
        const retryAt = failures[failures.length - 1] + this.cooldownMs;
        if (retryAt > Date.now()) {
          return {
            allowed: false,
            reason: 'Account circuit breaker is open after repeated send failures.',
            retryAt: new Date(retryAt)
          };
        }
        this.recentFailures.delete(accountPhone);
      }
      
      // Check campaign daily limit
      const campaignCheck = await this._checkCampaignLimit(campaignId, accountPhone, messagesPerDayLimit);
      if (!campaignCheck.allowed) {
        return campaignCheck;
      }

      // Check account daily limit (WhatsApp global limit)
      const accountCheck = await this._checkAccountLimit(accountPhone);
      if (!accountCheck.allowed) {
        return accountCheck;
      }
      
      return {
        allowed: true,
        reason: 'Message can be sent',
        campaignRemaining: campaignCheck.remaining,
        accountRemaining: accountCheck.remaining,
        nextResetAt: campaignCheck.nextResetAt
      };
    } catch (error: any) {
      logger.error(`Rate limit check failed: ${error.message}`);
      return {
        allowed: false,
        reason: `Rate limit check failed: ${error.message}`
      };
    }
  }

  _getRecentFailures(accountPhone: any) {
    const cutoff = Date.now() - this.failureWindowMs;
    const recent = (this.recentFailures.get(accountPhone) || []).filter((time: any) => time >= cutoff);
    this.recentFailures.set(accountPhone, recent);
    return recent;
  }

  recordOutcome(accountPhone: any, succeeded: any) {
    if (!accountPhone) return;
    if (succeeded) {
      this.recentFailures.delete(accountPhone);
      return;
    }
    const failures = this._getRecentFailures(accountPhone);
    failures.push(Date.now());
    this.recentFailures.set(accountPhone, failures);
  }
  
  /**
   * Check campaign-specific daily limit
   * @private
   */
  async _checkCampaignLimit(campaignId: any, accountPhone: any, limit: any) {
    try {
      const result = await campaignService.getOrCreateDailyLimit(campaignId, accountPhone);
      
      if (!result.success) {
        return {
          allowed: false,
          reason: 'Failed to retrieve daily limit'
        };
      }
      
      const dailyLimit = result.dailyLimit;
      const remaining = limit - dailyLimit.sentCount;
      const allowed = dailyLimit.canSendMessage(limit);
      
      if (!allowed) {
        return {
          allowed: false,
          reason: `Campaign daily limit reached (${dailyLimit.sentCount}/${limit})`,
          sent: dailyLimit.sentCount,
          limit,
          remaining: 0,
          nextResetAt: dailyLimit.resetAt
        };
      }
      
      return {
        allowed: true,
        sent: dailyLimit.sentCount,
        limit,
        remaining,
        nextResetAt: dailyLimit.resetAt
      };
    } catch (error: any) {
      logger.error(`Campaign limit check failed: ${error.message}`);
      return {
        allowed: false,
        reason: error.message
      };
    }
  }
  
  /**
   * Check account-level WhatsApp limit (45/day)
   * @private
   */
  async _checkAccountLimit(accountPhone: any) {
    try {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      
      // Get all campaign daily limits for this account today
      const accountLimits = await DailyLimit.find({
        accountNumber: accountPhone,
        date: today
      });
      
      const totalSentToday = accountLimits.reduce((sum: any, limit: any) => sum + limit.sentCount, 0);
      const remaining = this.WHATSAPP_DAILY_LIMIT - totalSentToday;
      const allowed = totalSentToday < this.WHATSAPP_DAILY_LIMIT;
      
      if (!allowed) {
        return {
          allowed: false,
          reason: `WhatsApp daily account limit reached (${totalSentToday}/${this.WHATSAPP_DAILY_LIMIT})`,
          sent: totalSentToday,
          limit: this.WHATSAPP_DAILY_LIMIT,
          remaining: 0
        };
      }
      
      return {
        allowed: true,
        sent: totalSentToday,
        limit: this.WHATSAPP_DAILY_LIMIT,
        remaining
      };
    } catch (error: any) {
      logger.error(`Account limit check failed: ${error.message}`);
      return {
        allowed: false,
        reason: error.message
      };
    }
  }
  
  /**
   * Record a message as sent and increment counters
   */
  async recordSend(campaignId: any, accountPhone: any, contactPhone: any) {
    try {
      const result = await campaignService.recordMessageSent(
        campaignId,
        contactPhone,
        null,      // contactName (can be fetched later if needed)
        '',        // messageText (recorded separately in executor)
        accountPhone
      );
      
      return result;
    } catch (error: any) {
      logger.error(`Failed to record send: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Get remaining quota for a campaign today
   */
  async getRemainingQuota(campaignId: any, accountPhone: any, limit = 10) {
    try {
      const result = await this._checkCampaignLimit(campaignId, accountPhone, limit);
      
      return {
        success: true,
        remaining: result.remaining || 0,
        sent: result.sent || 0,
        limit,
        resetAt: result.nextResetAt
      };
    } catch (error: any) {
      logger.error(`Failed to get remaining quota: ${error.message}`);
      return {
        success: false,
        error: error.message
      };
    }
  }
  
  /**
   * Get account-level statistics
   */
  async getAccountLimitsStats(accountPhone: any) {
    try {
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      
      const limits: Array<{ sentCount: number; failedCount: number }> = await DailyLimit.find({
        accountNumber: accountPhone,
        date: today
      }).lean();
      
      const totalSent = limits.reduce((sum: number, l) => sum + l.sentCount, 0);
      const totalFailed = limits.reduce((sum: number, l) => sum + l.failedCount, 0);
      const remaining = this.WHATSAPP_DAILY_LIMIT - totalSent;
      
      return {
        success: true,
        accountPhone,
        date: today,
        totalSent,
        totalFailed,
        remaining,
        limit: this.WHATSAPP_DAILY_LIMIT,
        percentageUsed: (totalSent / this.WHATSAPP_DAILY_LIMIT * 100).toFixed(2),
        campaigns: limits.map((l: any) => ({
          campaignId: l.campaignId,
          sent: l.sentCount,
          failed: l.failedCount
        }))
      };
    } catch (error: any) {
      logger.error(`Failed to get account stats: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Reset all daily counters (called at midnight)
   * This is an additional safety reset beyond MongoDB TTL
   */
  async resetDaily() {
    try {
      logger.info('Running daily rate limit reset...');
      
      const result = await campaignService.resetDailyCounters();
      
      if (result.success) {
        logger.info(`Daily reset complete: ${result.resetCount} records reset`);
      }
      
      return result;
    } catch (error: any) {
      logger.error(`Failed to reset daily limits: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  
  /**
   * Check if a specific time is within working hours
   * (Helps avoid sending at night or on non-business days)
   */
  isWithinWorkingHours(timezone: any) {
    try {
      const config = workingHoursConfig();
      if (timezone) config.timezone = timezone;
      const hour = Number(new Intl.DateTimeFormat('en-US', {
        timeZone: config.timezone,
        hour: 'numeric',
        hourCycle: 'h23'
      }).format(new Date()));
      return { inWorkingHours: isInsideWorkingHours(config), hour };
    } catch (error: any) {
      logger.warn(`Failed to check working hours: ${error.message}`);
      return { inWorkingHours: false, hour: -1 }; // Fail closed: never send when the window is unknown
    }
  }
  
  /**
   * Get next available send time for a campaign
   * Useful for UI notifications
   */
  getNextAvailableSendTime(campaignId: any, accountPhone: any, scheduledTime = '09:00') {
    try {
      const now = new Date();
      const [hours, minutes] = scheduledTime.split(':').map(Number);
      
      const nextSend = new Date(now);
      nextSend.setHours(hours, minutes, 0, 0);
      
      // If the time has already passed today, schedule for tomorrow
      if (nextSend <= now) {
        nextSend.setDate(nextSend.getDate() + 1);
      }
      
      return {
        nextAvailableAt: nextSend,
        secondsUntilAvailable: Math.max(0, Math.floor((nextSend.getTime() - now.getTime()) / 1000)),
        isSoon: (nextSend.getTime() - now.getTime()) < 300000 // Less than 5 minutes
      };
    } catch (error: any) {
      logger.error(`Failed to calculate next send time: ${error.message}`);
      return { nextAvailableAt: null, secondsUntilAvailable: -1 };
    }
  }
}

export const campaignRateLimiter = new CampaignRateLimiter();
export default CampaignRateLimiter;
