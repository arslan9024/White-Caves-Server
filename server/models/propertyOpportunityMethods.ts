export function attachPropertyOpportunityMethods(PropertyOpportunitySchema: any) {
// Indexes for efficient querying
PropertyOpportunitySchema.index({ 'sourceReference.conversationId': 1 });
PropertyOpportunitySchema.index({ 'ownerInfo.whatsappNumber': 1 });
PropertyOpportunitySchema.index({ 'propertyDetails.location.area': 1 });
PropertyOpportunitySchema.index({ 'verificationStatus.status': 1 });
PropertyOpportunitySchema.index({ 'confidenceScore.overall': 1 });
PropertyOpportunitySchema.index({ 'assignedAgent.agentId': 1 });
PropertyOpportunitySchema.index({ createdAt: -1 });
PropertyOpportunitySchema.index({ 'verificationChecklist.allRequiredFieldsComplete': 1 });

// Static Methods

/**
 * Find opportunities by area
 */
PropertyOpportunitySchema.statics.findByArea = function (this: any, area: any) {
  return this.find({
    'propertyDetails.location.area': area,
    isActive: true,
    archived: false,
  });
};

/**
 * Find high-confidence opportunities ready for quick-add
 */
PropertyOpportunitySchema.statics.findHighConfidenceOpportunities = function (this: any, minConfidence = 80) {
  return this.find({
    'confidenceScore.overall': { $gte: minConfidence },
    'verificationChecklist.allRequiredFieldsComplete': true,
    isActive: true,
    archived: false,
  }).sort({ 'confidenceScore.overall': -1 });
};

/**
 * Find opportunities needing follow-up
 */
PropertyOpportunitySchema.statics.findNeedingFollowUp = function (this: any) {
  return this.find({
    'verificationStatus.status': {
      $in: ['initial_detection', 'waiting_for_photos', 'waiting_for_details'],
    },
    isActive: true,
    archived: false,
  }).sort({ createdAt: 1 });
};

/**
 * Find opportunities by owner phone
 */
PropertyOpportunitySchema.statics.findByOwnerPhone = function (this: any, phone: any) {
  return this.findOne({ 'ownerInfo.whatsappNumber': phone });
};

/**
 * Get verification statistics
 */
PropertyOpportunitySchema.statics.getVerificationStats = async function (this: any) {
  return this.aggregate([
    { $match: { isActive: true, archived: false } },
    {
      $group: {
        _id: '$verificationStatus.status',
        count: { $sum: 1 },
        avgConfidence: { $avg: '$confidenceScore.overall' },
      },
    },
  ]);
};

/**
 * Calculate overall confidence score
 */
PropertyOpportunitySchema.methods.calculateConfidenceScore = function (this: any) {
  const weights = {
    propertyMentioned: 0.25,
    ownerIdentified: 0.25,
    detailsComplete: 0.25,
    priceConfirmed: 0.25,
  };

  const weighted =
    (this.confidenceScore.components.propertyMentioned || 0) * weights.propertyMentioned +
    (this.confidenceScore.components.ownerIdentified || 0) * weights.ownerIdentified +
    (this.confidenceScore.components.detailsComplete || 0) * weights.detailsComplete +
    (this.confidenceScore.components.priceConfirmed || 0) * weights.priceConfirmed;

  this.confidenceScore.overall = Math.round(weighted);
  this.confidenceScore.calculatedAt = new Date();

  return this.confidenceScore.overall;
};

/**
 * Check if all required fields are complete
 */
PropertyOpportunitySchema.methods.checkCompleteness = function (this: any) {
  const required = [
    this.propertyDetails.type,
    this.propertyDetails.location.area,
    this.ownerInfo.name,
    this.ownerInfo.whatsappNumber,
  ];

  const allComplete = required.every((field: any) => field !== null && field !== undefined);

  this.verificationChecklist.allRequiredFieldsComplete = allComplete;

  return allComplete;
};

/**
 * Mark as fully verified and ready for inventory
 */
PropertyOpportunitySchema.methods.markFullyVerified = async function (this: any, verifiedBy: any) {
  this.verificationStatus.status = 'fully_verified';
  this.verificationStatus.statusUpdatedAt = new Date();
  this.verificationStatus.statusUpdatedBy = verifiedBy;

  return this.save();
};

}
