/**
 * ============================================
 * MESSAGE PERSISTENCE SERVICE (Phase 17)
 * ============================================
 * 
 * Saves WhatsApp messages to MongoDB with automatic retry,
 * deduplication, and graceful fallback to in-memory cache.
 */

import {
  Message,
  Conversation,
  MessageAction,
} from '../database/schemas/MessageSchema.js';
import crypto from 'crypto';
import { logger } from '../core/Logger.js';

export class MessagePersistenceService {
  batchQueue: any;
  maxBatchSize: any;
  flushIntervalMs: any;
  isConnected: any;
  fallbackCache: any;
  maxCacheSize: any;
  retryAttempts: any;
  retryDelayMs: any;

  constructor() {
    this.batchQueue = [];
    this.maxBatchSize = 50;
    this.flushIntervalMs = 5000;
    this.isConnected = false;
    this.fallbackCache = new Map();
    this.maxCacheSize = 10000;
    this.retryAttempts = 3;
    this.retryDelayMs = 1000;
  }

  /**
   * Initialize persistence service
   */
  async initialize() {
    try {
      if ((global as unknown as Record<string, any>).mongooseConnection && (global as unknown as Record<string, any>).mongooseConnection.readyState === 1) {
        this.isConnected = true;
        console.log('✅ MessagePersistenceService initialized (MongoDB connected)');
      } else {
        logger.warn('⚠️ MessagePersistenceService: MongoDB not available, using fallback cache');
      }
      
      this.startBatchFlush();
      return true;
    } catch (error: any) {
      logger.error('❌ MessagePersistenceService init error:', error.message);
      return false;
    }
  }

  /**
   * Save a single message
   */
  async saveMessage(msgObj: any) {
    try {
      if (!msgObj.messageId || !msgObj.fromNumber || !msgObj.timestamp) {
        logger.warn('⚠️ Invalid message object for persistence');
        return { success: false, reason: 'invalid_message' };
      }

      if (this.isConnected) {
        this.batchQueue.push(msgObj);
        
        if (this.batchQueue.length >= this.maxBatchSize) {
          await this.flushBatch();
        }
        
        return { success: true, persisted: 'mongodb' };
      } else {
        const cacheKey = msgObj.fromNumber;
        if (!this.fallbackCache.has(cacheKey)) {
          this.fallbackCache.set(cacheKey, []);
        }
        this.fallbackCache.get(cacheKey).push(msgObj);
        
        if (this.fallbackCache.size > this.maxCacheSize) {
          await this.pruneFallbackCache();
        }
        
        return { success: true, persisted: 'memory' };
      }
    } catch (error: any) {
      logger.error('❌ Error saving message:', error.message);
      return { success: false, reason: error.message };
    }
  }

  /**
   * Batch insert messages
   */
  async flushBatch() {
    if (this.batchQueue.length === 0) return;

    const messages = [...this.batchQueue];
    this.batchQueue = [];

    for (let attempt = 0; attempt < this.retryAttempts; attempt++) {
      try {
        const result = await Message.insertMany(messages, { ordered: false });
        console.log(`✅ Batch persisted: ${result.length} messages`);
        
        await this.updateConversationMetadata(messages);
        return true;
      } catch (error: any) {
        if (attempt < this.retryAttempts - 1) {
          logger.warn(`⚠️ Batch save attempt ${attempt + 1} failed, retrying...`);
          await this.sleep(this.retryDelayMs * (attempt + 1));
        } else {
          logger.error('❌ Batch save failed after retries:', error.message);
          this.batchQueue.push(...messages);
          return false;
        }
      }
    }
  }

  /**
   * Get conversation history
   */
  async getConversationHistory(phoneNumber: any, limit = 100) {
    try {
      if (this.isConnected) {
        const messages = await Message.find({
          fromNumber: phoneNumber,
        })
          .sort({ timestamp: -1 })
          .limit(limit)
          .lean<Record<string, unknown>[]>();
        return messages.reverse();
      } else {
        const cached = this.fallbackCache.get(phoneNumber) || [];
        return cached.slice(-limit).reverse();
      }
    } catch (error: any) {
      logger.error('❌ Error fetching conversation history:', error.message);
      return [];
    }
  }

  /**
   * Query messages by criteria
   */
  async queryMessages(criteria: any, options: Record<string, any> = {}) {
    try {
      if (!this.isConnected) {
        logger.warn('⚠️ MongoDB not available, cannot query');
        return [];
      }

      const limit = options.limit || 100;
      const skip = options.skip || 0;

      const query = Message.find(criteria)
        .sort({ timestamp: -1 })
        .limit(limit)
        .skip(skip)
        .lean<Record<string, unknown>[]>();

      return await query.exec();
    } catch (error: any) {
      logger.error('❌ Query error:', error.message);
      return [];
    }
  }

  /**
   * Update message properties
   */
  async updateMessage(messageId: any, updates: any) {
    try {
      if (!this.isConnected) {
        logger.warn('⚠️ MongoDB not available, cannot update');
        return false;
      }

      const result = await Message.updateOne(
        { messageId },
        { $set: { ...updates, updatedAt: new Date() } }
      );

      return result.modifiedCount > 0;
    } catch (error: any) {
      logger.error('❌ Update message error:', error.message);
      return false;
    }
  }

  /**
   * Save message action (reaction, edit, delete, etc)
   */
  async saveAction(actionObj: any) {
    try {
      if (!this.isConnected) {
        logger.warn('⚠️ MongoDB not available, cannot save action');
        return false;
      }

      const action = new MessageAction(actionObj);
      await action.save();
      
      return true;
    } catch (error: any) {
      logger.error('❌ Error saving action:', error.message);
      return false;
    }
  }

  /**
   * Get actions for a message
   */
  async getMessageActions(messageId: any) {
    try {
      if (!this.isConnected) return [];

      return await MessageAction.find({
        messageId,
      }).sort({ timestamp: -1 }).lean<Record<string, unknown>[]>();
    } catch (error: any) {
      logger.error('❌ Error fetching actions:', error.message);
      return [];
    }
  }

  /**
   * Start automatic batch flush interval
   */
  startBatchFlush() {
    setInterval(async () => {
      if (this.batchQueue.length > 0) {
        await this.flushBatch();
      }
    }, this.flushIntervalMs);
  }

  /**
   * Update conversation metadata based on messages
   */
  async updateConversationMetadata(messages: any) {
    try {
      if (!this.isConnected) return;

      const convs = new Map();
      messages.forEach((msg: any) => {
        if (!convs.has(msg.conversationId)) {
          convs.set(msg.conversationId, {
            conversationId: msg.conversationId,
            phoneNumber: msg.fromNumber,
            lastMessageAt: msg.timestamp,
            messageCount: 0,
          });
        }
        const conv = convs.get(msg.conversationId);
        conv.messageCount += 1;
      });

      for (const [, convData] of convs) {
        await Conversation.updateOne(
          { conversationId: convData.conversationId },
          {
            $set: {
              lastMessageAt: convData.lastMessageAt,
              updatedAt: new Date(),
            },
            $inc: { messageCount: convData.messageCount },
          },
          { upsert: true }
        );
      }
    } catch (error: any) {
      logger.error('❌ Error updating conversation metadata:', error.message);
    }
  }

  /**
   * Prune fallback cache to prevent memory overflow
   */
  async pruneFallbackCache() {
    try {
      for (const [phoneNumber, messages] of this.fallbackCache) {
        if (messages.length > 5000) {
          this.fallbackCache.set(
            phoneNumber,
            messages.slice(-5000)
          );
        }
      }
      console.log('✅ Fallback cache pruned');
    } catch (error: any) {
      logger.error('❌ Error pruning cache:', error.message);
    }
  }

  /**
   * Get persistence statistics
   */
  getStats() {
    return {
      isConnected: this.isConnected,
      batchQueueSize: this.batchQueue.length,
      fallbackCacheSize: this.fallbackCache.size,
      fallbackMessagesCount: Array.from(this.fallbackCache.values())
        .reduce((sum: any, msgs: any) => sum + msgs.length, 0),
    };
  }

  /**
   * Utility: sleep
   */
  sleep(ms: any) {
    return new Promise((resolve: any) => setTimeout(resolve, ms));
  }
}

// Export singleton instance
export const messagePersistenceService = new MessagePersistenceService();

export function clearManagedInterval(timer: ReturnType<typeof setInterval> | null | undefined): void {
  if (timer) clearInterval(timer);
}
