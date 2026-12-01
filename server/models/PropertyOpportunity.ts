// @ts-nocheck
/**
 * @deprecated PRISMA MIGRATION � This Mongoose model is scheduled for removal.
 * Replacement: prisma/schema.prisma + src/lib/prisma.ts
 * Do NOT add new fields here. Use Prisma schema instead.
 */
import mongoose from 'mongoose';

import { attachPropertyOpportunityMethods } from './propertyOpportunityMethods.js';
/**
 * PropertyOpportunity Model
 * Tracks property opportunities found through WhatsApp conversation analysis
 * Before they are verified and added to main InventoryProperty collection
 */

const PropertyOpportunitySchema = new mongoose.Schema(
  {
    // Unique identifier
    opportunityId: {
      type: String,
      unique: true,
      required: true,
    },

    // Source Information
    sourceType: {
      type: String,
      enum: ['whatsapp_conversation', 'manual_entry', 'api', 'other'],
      default: 'whatsapp_conversation',
      required: true,
    },

    sourceReference: {
      conversationId: String,
      messageId: String,
      whatsappChatId: String,
      extractedAt: { type: Date, default: Date.now },
      extractedBy: String, // 'nina_bot' or agent name
    },

    // Owner Information
    ownerInfo: {
      name: String,
      whatsappNumber: String,
      email: String,
      alternatePhone: String,
      ownershipType: {
        type: String,
        enum: ['direct_owner', 'property_manager', 'broker', 'uncertain'],
        default: 'uncertain',
      },
    },

    // Property Details (Extracted from conversation)
    propertyDetails: {
      type: {
        type: String,
        enum: ['villa', 'apartment', 'townhouse', 'penthouse', 'duplex', 'studio', 'plot', 'other'],
        required: true,
      },
      location: {
        area: String,
        coordinates: {
          latitude: Number,
          longitude: Number,
        },
        nearbyLandmarks: [String],
      },
      size: {
        rooms: Number,
        sqft: Number,
        sqm: Number,
      },
      furnishing: {
        type: String,
        enum: ['unfurnished', 'semi_furnished', 'furnished', 'unknown'],
        default: 'unknown',
      },
      features: [String], // ['pool', 'gym', 'parking', 'garden', etc]
      yearBuilt: Number,
      bedroomDetails: {
        masterbedroom: { sqft: Number },
        bedrooms: [{ name: String, sqft: Number }],
      },
    },

    // Availability Information
    availability: {
      forRent: {
        available: Boolean,
        monthlyPrice: Number,
        currency: { type: String, default: 'AED' },
        minimumLease: String, // '1 year', '6 months', etc
        availableFrom: Date,
      },
      forSale: {
        available: Boolean,
        askingPrice: Number,
        currency: { type: String, default: 'AED' },
        pricePerSqft: Number,
        negotiable: Boolean,
      },
    },

    // Confidence & Verification Status
    confidenceScore: {
      overall: { type: Number, min: 0, max: 100, default: 0 }, // 0-100%
      components: {
        propertyMentioned: { type: Number, min: 0, max: 100, default: 0 },
        ownerIdentified: { type: Number, min: 0, max: 100, default: 0 },
        detailsComplete: { type: Number, min: 0, max: 100, default: 0 },
        priceConfirmed: { type: Number, min: 0, max: 100, default: 0 },
      },
      calculatedAt: Date,
      reasoning: String, // Why this confidence score
    },

    // Verification Workflow Status
    verificationStatus: {
      status: {
        type: String,
        enum: [
          'initial_detection', // Just found in conversation
          'waiting_for_photos', // Asked for photos, awaiting response
          'waiting_for_details', // Asked for additional details
          'partially_verified', // Some details confirmed
          'fully_verified', // All critical details confirmed
          'rejected', // Owner didn't confirm
          'duplicate', // Same property found elsewhere
        ],
        default: 'initial_detection',
      },
      statusUpdatedAt: Date,
      statusUpdatedBy: String, // Agent name or system
      notes: String,
    },

    // Verification Checklist
    verificationChecklist: {
      propertyTypeConfirmed: { status: Boolean, confirmedAt: Date, confirmedBy: String },
      locationConfirmed: { status: Boolean, confirmedAt: Date, confirmedBy: String },
      ownershipConfirmed: { status: Boolean, confirmedAt: Date, confirmedBy: String },
      photosReceived: {
        status: Boolean,
        count: Number,
        urls: [String],
        confirmedAt: Date,
        confirmedBy: String,
      },
      priceConfirmed: { status: Boolean, confirmedAt: Date, confirmedBy: String },
      furnishingConfirmed: { status: Boolean, confirmedAt: Date, confirmedBy: String },
      legalStatusConfirmed: { status: Boolean, confirmedAt: Date, confirmedBy: String },
      allRequiredFieldsComplete: {
        type: Boolean,
        default: false,
      },
    },

    // Conversation History & Follow-ups
    conversationHistory: [
      {
        messageId: String,
        sender: { type: String, enum: ['owner', 'agent', 'nina_bot'] },
        senderName: String,
        content: String,
        timestamp: Date,
        relevantToProperty: Boolean,
        extractedEntities: {
          keywords: [String],
          entities: [String],
        },
      },
    ],

    // Follow-up Actions
    followUpActions: [
      {
        actionType: {
          type: String,
          enum: [
            'ask_for_photos',
            'ask_for_price',
            'ask_for_location',
            'verify_ownership',
            'request_lease_terms',
          ],
        },
        actionCreatedAt: Date,
        actionCreatedBy: String,
        actionText: String,
        sentAt: Date,
        responseReceived: Boolean,
        responseMessage: String,
        responseReceivedAt: Date,
        priority: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
      },
    ],

    // Link to Final Property (Once verified and added to inventory)
    linkedInventoryPropertyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'InventoryProperty',
      sparse: true,
    },

    // Assignment
    assignedAgent: {
      agentId: String,
      agentName: String,
      assignedAt: Date,
    },

    // Quality & Performance Metrics
    metrics: {
      viewedByAgents: Number,
      timesFollowedUp: Number,
      daysToVerification: Number,
      daysToListingInInventory: Number,
      leadInterestCount: Number,
      viewingsScheduled: Number,
      dealsClosedFromThisProperty: Number,
    },

    // Tags and Categories
    tags: [String],
    priority: {
      type: String,
      enum: ['high', 'medium', 'low'],
      default: 'medium',
      index: true,
    },

    // System Fields
    isActive: { type: Boolean, default: true, index: true },
    archived: { type: Boolean, default: false },
    archivedReason: String,
    archivedAt: Date,
    createdBy: String,
    updatedBy: String,
  },
  { timestamps: true }
);


attachPropertyOpportunityMethods(PropertyOpportunitySchema);

export default mongoose.model('PropertyOpportunity', PropertyOpportunitySchema);
