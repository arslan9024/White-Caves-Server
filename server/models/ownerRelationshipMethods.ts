export function attachOwnerRelationshipMethods(OwnerRelationshipSchema: any) {
// Indexes for efficient querying
OwnerRelationshipSchema.index({ 'engagementStatus.status': 1 });
OwnerRelationshipSchema.index({ 'metrics.totalPropertiesListed': -1 });
OwnerRelationshipSchema.index({ 'reliabilityRating.overallScore': -1 });
OwnerRelationshipSchema.index({ 'sourceInfo.discoveredAt': -1 });
OwnerRelationshipSchema.index({ 'assignedAgent.agentId': 1 });
OwnerRelationshipSchema.index({ createdAt: -1 });

// Static Methods

/**
 * Find owner by WhatsApp number
 */
OwnerRelationshipSchema.statics.findByWhatsappNumber = function (this: any, number: any) {
  return this.findOne({ 'ownerProfile.whatsappNumber': number });
};

/**
 * Find all active owners
 */
OwnerRelationshipSchema.statics.findActiveOwners = function (this: any) {
  return this.find({
    'engagementStatus.status': 'active',
    isActive: true,
  }).sort({ 'metrics.totalPropertiesListed': -1 });
};

/**
 * Find recently discovered owners
 */
OwnerRelationshipSchema.statics.findRecentlyDiscovered = function (this: any, daysAgo = 7) {
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - daysAgo);

  return this.find({
    'sourceInfo.discoveredAt': { $gte: startDate },
    isActive: true,
  }).sort({ 'sourceInfo.discoveredAt': -1 });
};

/**
 * Find high-quality owners (good rating)
 */
OwnerRelationshipSchema.statics.findHighQualityOwners = function (this: any, minScore = 7) {
  return this.find({
    'reliabilityRating.overallScore': { $gte: minScore },
    'engagementStatus.status': { $in: ['active', 'prospect'] },
    isActive: true,
  }).sort({ 'reliabilityRating.overallScore': -1 });
};

/**
 * Find owners with properties in specific area
 */
OwnerRelationshipSchema.statics.findByLocation = function (this: any, location: any) {
  return this.find({
    'specializations.locations': location,
    isActive: true,
  });
};

/**
 * Find owners specializing in specific property type
 */
OwnerRelationshipSchema.statics.findByPropertyType = function (this: any, propertyType: any) {
  return this.find({
    'specializations.propertyTypes': propertyType,
    isActive: true,
  });
};

/**
 * Find owners needing follow-up
 */
OwnerRelationshipSchema.statics.findNeedingFollowUp = function (this: any) {
  return this.find({
    'contactInfo.nextFollowUpDate': { $lte: new Date() },
    'engagementStatus.status': { $in: ['prospect', 'active'] },
    isActive: true,
  }).sort({ 'contactInfo.nextFollowUpDate': 1 });
};

/**
 * Get top performing owners
 */
OwnerRelationshipSchema.statics.getTopPerformers = function (this: any, limit = 10) {
  return this.find({ isActive: true }).sort({ 'metrics.totalDealsValue': -1 }).limit(limit);
};

/**
 * Get owner statistics
 */
OwnerRelationshipSchema.statics.getOwnerStats = async function (this: any) {
  return this.aggregate([
    { $match: { isActive: true } },
    {
      $group: {
        _id: '$engagementStatus.status',
        count: { $sum: 1 },
        totalDealsValue: { $sum: '$metrics.totalDealsValue' },
        avgReliabilityScore: { $avg: '$reliabilityRating.overallScore' },
      },
    },
  ]);
};

// Instance Methods

/**
 * Add a property owned by this owner
 */
OwnerRelationshipSchema.methods.addProperty = async function (this: any, propertyId: any, propertyData: any) {
  this.properties.push({
    propertyId,
    propertyType: propertyData.type,
    location: propertyData.location,
    addedToInventoryAt: new Date(),
  });

  // Update specializations
  if (!this.specializations.propertyTypes.includes(propertyData.type)) {
    this.specializations.propertyTypes.push(propertyData.type);
  }

  if (!this.specializations.locations.includes(propertyData.location)) {
    this.specializations.locations.push(propertyData.location);
  }

  this.metrics.totalPropertiesOffered += 1;
  this.metrics.totalPropertiesListed += 1;

  return this.save();
};

/**
 * Update reliability rating based on recent deals
 */
OwnerRelationshipSchema.methods.updateReliabilityRating = async function (this: any, deal: any) {
  if (!this.reliabilityRating.overallScore) {
    this.reliabilityRating.overallScore = 5;
  }

  // Adjust score based on deal outcome
  if (deal.successful) {
    this.reliabilityRating.overallScore = Math.min(10, this.reliabilityRating.overallScore + 0.5);
  } else {
    this.reliabilityRating.overallScore = Math.max(1, this.reliabilityRating.overallScore - 0.5);
  }

  this.reliabilityRating.lastUpdatedAt = new Date();
  return this.save();
};

/**
 * Schedule next follow-up
 */
OwnerRelationshipSchema.methods.scheduleFollowUp = async function (this: any, daysFromNow = 7) {
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + daysFromNow);

  this.contactInfo.nextFollowUpDate = nextDate;
  return this.save();
};

/**
 * Mark as active owner
 */
OwnerRelationshipSchema.methods.markActive = async function (this: any, updatedBy: any) {
  this.engagementStatus.status = 'active';
  this.engagementStatus.statusChangedAt = new Date();
  this.engagementStatus.statusChangedBy = updatedBy;
  return this.save();
};

/**
 * Calculate deal closure rate
 */
OwnerRelationshipSchema.methods.calculateDealClosureRate = function (this: any) {
  if (this.metrics.totalPropertiesListed === 0) return 0;

  const closed = this.metrics.totalPropertiesRented + this.metrics.totalPropertiesSold;
  return Math.round((closed / this.metrics.totalPropertiesListed) * 100);
};

}
