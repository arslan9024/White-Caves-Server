// @ts-nocheck
/**
 * @deprecated PRISMA MIGRATION � This Mongoose model is scheduled for removal.
 * Replacement: prisma/schema.prisma + src/lib/prisma.ts
 * Do NOT add new fields here. Use Prisma schema instead.
 */
import mongoose from 'mongoose';

import { attachOwnerRelationshipMethods } from './ownerRelationshipMethods.js';
/**
 * OwnerRelationship Model
 * Tracks relationships with property owners sourced from WhatsApp conversations
 * Manages communication history, properties owned, and engagement metrics
 */

const OwnerRelationshipSchema = new mongoose.Schema(
  {
    // Unique identifier
    relationshipId: {
      type: String,
      unique: true,
      required: true,
    },

    // Owner Identification
    ownerProfile: {
      name: {
        type: String,
        required: true,
        index: true,
      },
      whatsappNumber: {
        type: String,
        required: true,
        unique: true,
      },
      alternatePhone: String,
      email: String,
      emiratesId: String,
      tradeLicense: String,
      companyName: String,
      companyRegistration: String,
    },

    // Contact Information
    contactInfo: {
      preferredChannel: {
        type: String,
        enum: ['whatsapp', 'email', 'phone', 'meeting'],
        default: 'whatsapp',
      },
      communicationHistory: [
        {
          channel: String,
          date: Date,
          initiatedBy: { type: String, enum: ['owner', 'agent'] },
          subject: String,
          notes: String,
        },
      ],
      lastContactDate: Date,
      nextFollowUpDate: Date,
      responseTimeAverage: Number, // in hours
      responseRate: { type: Number, min: 0, max: 100 }, // percentage
    },

    // Relationship Metrics
    metrics: {
      totalPropertiesOffered: { type: Number, default: 0 },
      totalPropertiesListed: { type: Number, default: 0 },
      totalPropertiesRented: { type: Number, default: 0 },
      totalPropertiesSold: { type: Number, default: 0 },
      totalDealsValue: { type: Number, default: 0 }, // AED
      totalCommissionEarned: { type: Number, default: 0 }, // AED
      averageLeadResponseTime: Number, // in hours
      dealClosureRate: { type: Number, min: 0, max: 100 }, // percentage
      customerSatisfactionScore: { type: Number, min: 1, max: 5 },
    },

    // Owner Reliability Rating
    reliabilityRating: {
      overallScore: { type: Number, min: 1, max: 10, default: 5 },
      responsiveness: { type: Number, min: 1, max: 10 }, // How quickly they respond
      propertyQuality: { type: Number, min: 1, max: 10 }, // Quality of properties offered
      trustworthiness: { type: Number, min: 1, max: 10 }, // Do they deliver as promised
      communicationClarity: { type: Number, min: 1, max: 10 }, // Clear property information
      lastUpdatedAt: Date,
      updatedBy: String,
    },

    // Properties Owned / Managed by This Owner
    properties: [
      {
        propertyId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'InventoryProperty',
        },
        opportunityId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'PropertyOpportunity',
        },
        propertyType: String,
        location: String,
        addedToInventoryAt: Date,
        status: {
          type: String,
          enum: ['listed', 'rented', 'sold', 'delisted'],
          default: 'listed',
        },
      },
    ],

    // Specializations (What type of properties does this owner have?)
    specializations: {
      propertyTypes: [String], // ['villa', 'apartment', 'townhouse', etc]
      locations: [String], // Areas where they have properties
      priceRange: {
        min: Number,
        max: Number,
      },
      bedroomRange: {
        min: Number,
        max: Number,
      },
    },

    // Engagement Status
    engagementStatus: {
      status: {
        type: String,
        enum: ['active', 'inactive', 'prospect', 'blocked', 'archived'],
        default: 'prospect',
      },
      statusChangedAt: Date,
      statusChangedBy: String,
      reason: String,
    },

    // Source Information
    sourceInfo: {
      discoveredAt: { type: Date, default: Date.now },
      discoveredThrough: {
        type: String,
        enum: ['whatsapp_conversation', 'direct_inquiry', 'referral', 'manual_entry'],
        default: 'whatsapp_conversation',
      },
      discoveredByAgent: String,
      firstPropertyConversationId: String,
    },

    // Agreement & Terms
    agreement: {
      hasAgreedToTerms: { type: Boolean, default: false },
      termsAcceptedAt: Date,
      commissionRate: Number, // percentage
      commissionCurrency: { type: String, default: 'AED' },
      specialTerms: String,
      exclusivityPeriod: String, // e.g., "3 months", "6 months"
      exclusivityEndDate: Date,
    },

    // Notes and Observations
    notes: String,
    internalNotes: [
      {
        date: Date,
        addedBy: String,
        note: String,
        category: { type: String, enum: ['observation', 'warning', 'opportunity', 'feedback'] },
      },
    ],

    // Assignment
    assignedAgent: {
      agentId: String,
      agentName: String,
      assignedAt: Date,
      isExclusiveAssignment: { type: Boolean, default: false },
    },

    // Verification Status
    verification: {
      verified: { type: Boolean, default: false },
      verifiedAt: Date,
      verifiedBy: String,
      verificationDocuments: [String], // URLs to ID, license, etc
      verificationNotes: String,
    },

    // Preferences
    preferences: {
      communicationLanguage: { type: String, default: 'Arabic' },
      preferredDocuments: [String], // Document types they prefer
      marketPreference: String, // 'rent', 'sale', 'both'
      priceTransparency: Boolean, // Willing to share prices
      photoQuality: String, // 'professional', 'standard', 'basic'
    },

    // Tags
    tags: [String],

    // System Fields
    isActive: { type: Boolean, default: true, index: true },
    archived: { type: Boolean, default: false },
    createdBy: String,
    updatedBy: String,
  },
  { timestamps: true }
);


attachOwnerRelationshipMethods(OwnerRelationshipSchema);

export default mongoose.model('OwnerRelationship', OwnerRelationshipSchema);
