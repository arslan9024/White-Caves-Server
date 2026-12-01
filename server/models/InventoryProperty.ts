// @ts-nocheck
/**
 * @deprecated PRISMA MIGRATION � This Mongoose model is scheduled for removal.
 * Replacement: prisma/schema.prisma + src/lib/prisma.ts
 * Do NOT add new fields here. Use Prisma schema instead.
 */
import mongoose from 'mongoose';

import { attachInventoryPropertyMethods } from './inventoryPropertyMethods.js';
const InventoryPropertySchema = new mongoose.Schema(
  {
    pNumber: {
      type: String,
      index: true,
    },
    area: {
      type: String,
      required: true,
      index: true,
    },
    project: {
      type: String,
      required: true,
    },
    masterProject: String,
    cluster: String,
    plotNumber: String,
    building: String,
    unitNumber: String,
    floor: Number,
    layout: String,
    viewType: String,
    propertyType: {
      type: String,
      enum: ['villa', 'townhouse', 'apartment', 'plot', 'penthouse', 'duplex', 'studio', 'other'],
      default: 'villa',
    },
    rooms: Number,
    actualArea: Number,
    areaUnit: {
      type: String,
      default: 'sqft',
    },
    // LEGACY - Kept for backward compatibility
    status: {
      type: String,
      enum: ['available', 'rented', 'sold', 'reserved', 'off_market', 'under_renovation'],
      default: 'available',
      index: true,
    },

    // NEW MULTI-DIMENSIONAL STATUS SYSTEM
    // Allows tracking multiple status dimensions simultaneously
    constructionStage: {
      type: String,
      enum: ['under_construction', 'handed_over', 'ready_for_occupancy'],
      default: 'handed_over',
      index: true,
    },

    occupancyStatus: {
      type: String,
      enum: ['occupied_by_tenant', 'occupied_by_owner', 'vacant', 'undergoing_renovation'],
      default: 'vacant',
      index: true,
    },

    marketAvailability: {
      type: String,
      enum: [
        'available_for_rent',
        'available_for_sale',
        'available_for_both',
        'not_available',
        'blocked_from_dld',
      ],
      default: 'available_for_both',
      index: true,
    },

    furnishingLevel: {
      type: String,
      enum: ['unfurnished', 'semi_furnished', 'furnished'],
      default: 'unfurnished',
      index: true,
    },

    legalStatus: {
      type: String,
      enum: [
        'registered_with_dld',
        'awaiting_registration',
        'off_plan',
        'subject_to_mortgage',
        'clear_title',
      ],
      default: 'clear_title',
      index: true,
    },

    // Compliance and regulatory metadata
    reraLicenseNumber: String,
    mortgageRestrictions: [String],
    offPlanExpiryDate: Date,
    dldBlockReasonCode: String,

    purpose: {
      type: String,
      enum: ['sale', 'rent', 'both'],
      default: 'rent',
    },
    askingPrice: Number,
    currency: {
      type: String,
      default: 'AED',
    },
    registration: String,
    municipalityNo: String,
    dewaPremiseNumber: String,
    otpDubaiRest: String,
    sdNumber: String,
    owners: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Owner',
      },
    ],
    primaryOwner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Owner',
    },

    // Occupancy and tenant tracking
    currentTenant: {
      id: String,
      name: String,
      phone: String,
      email: String,
    },
    leaseStartDate: Date,
    leaseEndDate: Date,
    leaseRentAmount: Number,
    leaseRentCurrency: { type: String, default: 'AED' },

    agent: {
      id: String,
      name: String,
    },
    images: [String],
    documents: [
      {
        type: { type: String },
        url: String,
        name: String,
        uploadedAt: Date,
      },
    ],
    notes: String,
    tags: [String],
    featured: {
      type: Boolean,
      default: false,
    },
    views: {
      type: Number,
      default: 0,
    },
    inquiries: {
      type: Number,
      default: 0,
    },
    lastMaintenanceDate: Date,
    source: {
      type: String,
      enum: [
        'excel_import',
        'manual',
        'api',
        'migration',
        'whatsapp_conversation',
        'broker',
        'direct_contact',
      ],
      default: 'manual',
    },
    sourceFileId: String,
    importBatch: String,

    // NEW: Sourcing Metadata (for properties sourced from WhatsApp conversations)
    sourcingMetadata: {
      opportunityId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'PropertyOpportunity',
      },
      ownerRelationshipId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'OwnerRelationship',
      },
      sourceConversationId: String, // WhatsApp conversation ID where property was found
      sourceMessage: String, // Original message from owner
      extractedAt: Date, // When property was extracted from conversation
      extractedBy: String, // Agent or system name that extracted
      discoveredVia: {
        type: String,
        enum: ['conversation_analysis', 'manual_follow_up', 'owner_provided'],
        sparse: true,
      },
      verificationCompletedAt: Date,
      verificationCompletedBy: String,
      initialConfidenceScore: Number, // Confidence when first detected
      finalConfidenceScore: Number, // Confidence when verified
      dayToVerification: Number, // How many days from detection to verification
    },

    // NEW: Owner Information (for directly sourced properties)
    ownerContact: {
      whatsappNumber: String,
      alternatePhone: String,
      ownerEmail: String,
      ownerName: String,
      ownerVerified: Boolean,
      ownerVerifiedAt: Date,
      ownerRelationshipStatus: {
        type: String,
        enum: ['prospect', 'active', 'inactive'],
        sparse: true,
      },
    },

    // NEW: Property Sourcing Status Workflow
    sourcingStatus: {
      stage: {
        type: String,
        enum: [
          'opportunity_detected', // Found in conversation, awaiting details
          'details_requested', // Asked owner for more info
          'details_received', // Owner provided details
          'partially_verified', // Some info confirmed
          'fully_verified', // All info confirmed
          'ready_for_listing', // Ready to show to agents
          'listed_in_inventory', // Now in live inventory
          'deal_in_progress', // Deal/viewing scheduled
          'deal_closed', // Property rented or sold
        ],
        default: 'listed_in_inventory',
      },
      stageUpdatedAt: Date,
      stageUpdatedBy: String,
      daysInCurrentStage: Number,
    },

    // NEW: Sourcing Performance Metrics
    sourcingMetrics: {
      leadsReceived: { type: Number, default: 0 },
      viewingsScheduled: { type: Number, default: 0 },
      offersReceived: { type: Number, default: 0 },
      dealsClosedCount: { type: Number, default: 0 },
      daysToDeal: Number, // Days from listing to deal closed
      dealType: {
        // First deal for this property
        type: String,
        enum: ['rental', 'sale'],
        sparse: true,
      },
      dealValue: Number, // AED
      successScore: {
        // 1-10, how quickly/easily did this property close
        type: Number,
        min: 1,
        max: 10,
      },
    },

    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: String,
    updatedBy: String,
  },
  {
    timestamps: true,
  }
);


attachInventoryPropertyMethods(InventoryPropertySchema);

const InventoryProperty = mongoose.model('InventoryProperty', InventoryPropertySchema) as any;
export default InventoryProperty;

