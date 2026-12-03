/**
 * Advanced Conversation Features
 * Intelligent conversation management with context, memory, and adaptive responses
 * 
 * Features:
 * - Conversation context tracking
 * - Multi-turn conversation memory
 * - Intent recognition
 * - Sentiment analysis
 * - Intelligent response generation
 * - Conversation flow control
 */

import fs from 'fs';
import getSafeLogger from '../core/SafeLogger.js';

const logger = getSafeLogger('AdvancedConversationFeatures');

class AdvancedConversationFeatures {
  conversationPath: any;
  contextWindow: any;
  activeConversations: any;
  conversationTemplates: any;
  intents: any;
  sentimentKeywords: any;

  constructor(config: Record<string, any> = {}) {
    this.conversationPath = config.conversationPath || './data/app/conversations.json';
    this.contextWindow = config.contextWindow || 5; // previous messages

    this.activeConversations = new Map(); // userId → conversation
    this.conversationTemplates = {
      greeting: ['Hi there! 👋', 'Hello! How can I help?', 'Welcome! What can I do for you?'],
      clarification: ['Could you clarify that?', 'I didn\'t quite understand. Can you rephrase?', 'Help me understand better...'],
      suggestion: ['Would you like to...?', 'I suggest trying...', 'You might want to consider...'],
      confirmation: ['Did that help?', 'Is there anything else?', 'Would you like more information?']
    };

    this.intents = {
      greeting: ['hi', 'hello', 'hey', 'good morning', 'good afternoon'],
      property_query: ['property', 'real estate', 'apartment', 'villa', 'rent', 'buy', 'sell'],
      help: ['help', 'assist', 'support', 'question', 'how to', 'guide'],
      complaint: ['problem', 'issue', 'broken', 'error', 'not working', 'complain'],
      feedback: ['feedback', 'suggestion', 'improve', 'better', 'comment'],
      goodbye: ['bye', 'goodbye', 'see you', 'done', 'exit', 'quit']
    };

    this.sentimentKeywords = {
      positive: ['great', 'good', 'excellent', 'happy', 'satisfied', 'perfect'],
      negative: ['bad', 'awful', 'terrible', 'angry', 'frustrated', 'hate'],
      neutral: ['ok', 'fine', 'neutral', 'okay', 'alright']
    };
  }

  /**
   * Initialize conversation features
   */
  async initialize() {
    try {
      if (fs.existsSync(this.conversationPath)) {
        const data = JSON.parse(fs.readFileSync(this.conversationPath, 'utf8'));
        if (data.conversations) {
          for (const [userId, conv] of Object.entries(data.conversations)) {
            this.activeConversations.set(userId, conv);
          }
        }
      }
      logger.info('✅ Advanced Conversation Features initialized');
      return true;
    } catch (error: any) {
      logger.error(`❌ Failed to initialize AdvancedConversationFeatures: ${error.message}`);
      return false;
    }
  }

  /**
   * Process message with full conversation context
   */
  processMessage(userId: any, messageBody: any) {
    try {
      // Get or create conversation
      let conversation = this.activeConversations.get(userId);
      if (!conversation) {
        conversation = this._createConversation(userId);
      }

      // Detect intent
      const intent = this._detectIntent(messageBody);

      // Analyze sentiment
      const sentiment = this._analyzeSentiment(messageBody);

      // Extract entities
      const entities = this._extractEntities(messageBody);

      // Add to conversation history
      const messageEntry = {
        timestamp: new Date().toISOString(),
        content: messageBody,
        intent,
        sentiment,
        entities
      };

      conversation.messages.push(messageEntry);
      conversation.lastMessageTime = new Date().toISOString();
      conversation.messageCount++;

      // Update conversation state
      this._updateConversationState(conversation, intent, sentiment);

      this.activeConversations.set(userId, conversation);

      return {
        conversationId: conversation.id,
        intent,
        sentiment,
        entities,
        context: this._getConversationContext(conversation),
        suggestedResponses: this._generateSuggestedResponses(conversation, intent)
      };
    } catch (error: any) {
      logger.error(`❌ Error processing message: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * Generate intelligent responses based on context
   */
  generateResponse(userId: any, messageBody: any, responseType = 'auto') {
    try {
      const conversation = this.activeConversations.get(userId);
      if (!conversation) {
        return this._getTemplate('greeting')[0];
      }

      const messageData = this.processMessage(userId, messageBody);
      const intent = messageData.intent;

      let response = '';

      if (responseType === 'auto') {
        // Generate response based on intent
        switch (intent) {
          case 'greeting':
            response = this._getTemplate('greeting');
            break;
          case 'help':
            response = this._generateHelpResponse(conversation);
            break;
          case 'property_query':
            response = this._generatePropertyResponse(conversation, messageData.entities);
            break;
          case 'feedback':
            response = this._generateFeedbackAck();
            break;
          case 'goodbye':
            response = 'Goodbye! Feel free to reach out anytime. 👋';
            break;
          default:
            response = this._generateSmartResponse(conversation, messageData);
        }
      }

      // Store response in conversation
      conversation.responses.push({
        timestamp: new Date().toISOString(),
        content: response,
        intent
      });

      return Array.isArray(response) ? response[0] : response;
    } catch (error: any) {
      logger.error(`❌ Error generating response: ${error.message}`);
      return 'I apologize, I encountered an error. Please try again.';
    }
  }

  /**
   * Get conversation summary
   */
  getConversationSummary(userId: any) {
    try {
      const conversation = this.activeConversations.get(userId);
      if (!conversation) return null;

      const recentMessages = conversation.messages.slice(-this.contextWindow);
      const intents: Record<string, any> = {};
      const sentiments: Record<string, any> = {};

      for (const msg of conversation.messages) {
        intents[msg.intent] = (intents[msg.intent] || 0) + 1;
        sentiments[msg.sentiment] = (sentiments[msg.sentiment] || 0) + 1;
      }

      return {
        userId,
        conversationId: conversation.id,
        startTime: conversation.startTime,
        lastMessageTime: conversation.lastMessageTime,
        messageCount: conversation.messageCount,
        intents,
        sentiments,
        state: conversation.state,
        recentMessages: recentMessages.map((m: any) => ({
          content: m.content,
          intent: m.intent,
          sentiment: m.sentiment
        })),
        suggestedAction: this._suggestNextAction(conversation)
      };
    } catch (error: any) {
      logger.error(`❌ Error getting conversation summary: ${error.message}`);
      return null;
    }
  }

  /**
   * End conversation and archive
   */
  endConversation(userId: any) {
    try {
      const conversation = this.activeConversations.get(userId);
      if (!conversation) return { success: false, error: 'No active conversation' };

      conversation.endTime = new Date().toISOString();
      conversation.archived = true;

      // Persist before removing
      this._persistConversations();

      this.activeConversations.delete(userId);

      logger.info(`✅ Conversation ended for user ${userId}`);
      return { success: true, conversationId: conversation.id };
    } catch (error: any) {
      logger.error(`❌ Error ending conversation: ${error.message}`);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get conversation history
   */
  getConversationHistory(userId: any, limit = 50) {
    try {
      const conversation = this.activeConversations.get(userId);
      if (!conversation) return [];

      return conversation.messages.slice(-limit).map((msg: any) => ({
        timestamp: msg.timestamp,
        content: msg.content,
        intent: msg.intent,
        sentiment: msg.sentiment
      }));
    } catch (error: any) {
      logger.error(`❌ Error getting conversation history: ${error.message}`);
      return [];
    }
  }

  /**
   * Persist conversations to storage
   */
  async _persistConversations() {
    try {
      const data: Record<string, any> = {
        conversations: {},
        lastUpdated: new Date().toISOString()
      };

      for (const [userId, conversation] of this.activeConversations) {
        data.conversations[userId] = conversation;
      }

      fs.writeFileSync(this.conversationPath, JSON.stringify(data, null, 2));
    } catch (error: any) {
      logger.error(`❌ Failed to persist conversations: ${error.message}`);
    }
  }

  // ===== PRIVATE HELPER METHODS =====

  _createConversation(userId: any) {
    return {
      id: `conv-${Date.now()}`,
      userId,
      startTime: new Date().toISOString(),
      lastMessageTime: new Date().toISOString(),
      messageCount: 0,
      messages: [],
      responses: [],
      state: 'greeting_pending'
    };
  }

  _detectIntent(messageBody: any) {
    const text = messageBody.toLowerCase();

    for (const [intent, keywords] of Object.entries<any>(this.intents)) {
      if (keywords.some((keyword: any) => text.includes(keyword))) {
        return intent;
      }
    }

    return 'general_inquiry';
  }

  _analyzeSentiment(messageBody: any) {
    const text = messageBody.toLowerCase();
    let sentiment = 'neutral';

    for (const [sent, keywords] of Object.entries<any>(this.sentimentKeywords)) {
      if (keywords.some((keyword: any) => text.includes(keyword))) {
        sentiment = sent;
        break;
      }
    }

    return sentiment;
  }

  _extractEntities(messageBody: any) {
    const entities: any = {
      locations: [],
      propertyTypes: [],
      prices: [],
      dateReferences: []
    };

    // Extract property types
    const propertyKeywords = ['apartment', 'villa', 'townhouse', 'penthouse', 'flat', 'condo'];
    propertyKeywords.forEach((prop: any) => {
      if (messageBody.toLowerCase().includes(prop)) {
        entities.propertyTypes.push(prop);
      }
    });

    // Extract price references
    const priceMatch = messageBody.match(/(\d+,?\d*)\s*(k|m|aed|dhs)?/gi);
    if (priceMatch) {
      entities.prices = priceMatch;
    }

    return entities;
  }

  _updateConversationState(conversation: any, intent: any, sentiment: any) {
    if (sentiment === 'negative') {
      conversation.state = 'needs_assistance';
    } else if (intent === 'property_query') {
      conversation.state = 'showing_interest';
    } else if (intent === 'greeting') {
      conversation.state = 'interacting';
    }
  }

  _getConversationContext(conversation: any) {
    const recentMessages = conversation.messages.slice(-this.contextWindow);
    return {
      previousMessagesCount: conversation.messages.length,
      recent: recentMessages.map((m: any) => ({ content: m.content, intent: m.intent })),
      totalSentiment: this._calculateOverallSentiment(conversation)
    };
  }

  _calculateOverallSentiment(conversation: any) {
    const sentiments = conversation.messages.map((m: any) => m.sentiment);
    const positive = sentiments.filter((s: any) => s === 'positive').length;
    const negative = sentiments.filter((s: any) => s === 'negative').length;

    if (positive > negative) return 'positive';
    if (negative > positive) return 'negative';
    return 'neutral';
  }

  _generateSuggestedResponses(conversation: any, intent: any) {
    const suggestions: any[] = [];

    if (intent === 'property_query') {
      suggestions.push('Would you like to see available properties?');
      suggestions.push('What is your budget range?');
      suggestions.push('When are you looking to move?');
    } else if (intent === 'help') {
      suggestions.push('I can help with property searches.');
      suggestions.push('Would you like to schedule a viewing?');
    }

    return suggestions;
  }

  _generateSmartResponse(conversation: any, messageData: any) {
    const state = conversation.state;

    if (state === 'needs_assistance') {
      return 'I apologize for any inconvenience. How can I assist you better?';
    }

    if (messageData.entities.propertyTypes.length > 0) {
      return `Great! I found several ${messageData.entities.propertyTypes[0]}s available. Would you like to know more?`;
    }

    return this._getTemplate('clarification')[0];
  }

  _generateHelpResponse(conversation: any) {
    return `I can help you with:\n1. Finding properties\n2. Scheduling viewings\n3. Getting information\n\nWhat would you like to do?`;
  }

  _generatePropertyResponse(conversation: any, entities: any) {
    let response = 'Let me help you find the perfect property';

    if (entities.propertyTypes.length > 0) {
      response += ` (${entities.propertyTypes.join(', ')})`;
    }

    response += '. ';

    if (entities.prices.length > 0) {
      response += `In your budget range? Let me search...`;
    } else {
      response += 'What is your budget?';
    }

    return response;
  }

  _generateFeedbackAck() {
    return 'Thank you for your feedback! We appreciate your input and will work to improve.';
  }

  _suggestNextAction(conversation: any) {
    const lastMessage = conversation.messages[conversation.messages.length - 1];

    if (lastMessage.intent === 'property_query') {
      return 'Schedule a property viewing';
    } else if (lastMessage.intent === 'feedback') {
      return 'Review feedback and improve';
    } else if (lastMessage.intent === 'complaint') {
      return 'Escalate to support team';
    }

    return 'Continue conversation';
  }

  _getTemplate(type: any) {
    return this.conversationTemplates[type] || ['How can I help?'];
  }
}

export default AdvancedConversationFeatures;
