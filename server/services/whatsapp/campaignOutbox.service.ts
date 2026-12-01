import mongoose, { Schema, type Model } from 'mongoose';

export interface OutboxEntry {
  campaignId: string;
  recipientPhone: string;
  status: 'pending' | 'leased' | 'sent' | 'failed' | 'dnc_suppressed';
  leaseOwner?: string;
  leasedUntil?: Date;
  sentAt?: Date;
  messageId?: string;
}

const outboxSchema = new Schema<OutboxEntry>(
  {
    campaignId: { type: String, required: true, index: true },
    recipientPhone: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['pending', 'leased', 'sent', 'failed', 'dnc_suppressed'],
      default: 'pending',
      index: true,
    },
    leaseOwner: { type: String },
    leasedUntil: { type: Date, index: true },
    sentAt: { type: Date },
    messageId: { type: String },
  },
  { timestamps: true }
);

outboxSchema.index({ campaignId: 1, recipientPhone: 1 }, { unique: true });

const memoryOutbox = new Map<string, OutboxEntry>();

function getOutboxModel(): Model<OutboxEntry> | null {
  if (mongoose.connection.readyState !== 1) return null;
  return (
    (mongoose.models.CampaignOutbox as Model<OutboxEntry> | undefined) ||
    mongoose.model<OutboxEntry>('CampaignOutbox', outboxSchema)
  );
}

/**
 * Atomically acquires a lease on a campaign recipient so crash-resume never double-sends.
 */
export async function acquireOutboxLease(
  campaignId: string,
  recipientPhone: string,
  leaseOwner: string,
  leaseDurationMs = 120_000
): Promise<boolean> {
  const now = new Date();
  const leasedUntil = new Date(now.getTime() + leaseDurationMs);
  const model = getOutboxModel();

  if (model) {
    const existing = await model.findOne({ campaignId, recipientPhone }).lean();
    if (existing && (existing.status === 'sent' || existing.status === 'dnc_suppressed')) {
      return false;
    }
    const doc = await model.findOneAndUpdate(
      {
        campaignId,
        recipientPhone,
        $or: [
          { status: 'pending' },
          { status: 'failed' },
          { status: 'leased', leasedUntil: { $lt: now } },
        ],
      },
      { $set: { status: 'leased', leaseOwner, leasedUntil } },
      { upsert: true, new: true }
    );
    return doc?.leaseOwner === leaseOwner;
  }

  const key = `${campaignId}::${recipientPhone}`;
  const current = memoryOutbox.get(key);
  if (current && (current.status === 'sent' || current.status === 'dnc_suppressed')) {
    return false;
  }
  if (current && current.status === 'leased' && current.leasedUntil && current.leasedUntil > now) {
    return false;
  }
  memoryOutbox.set(key, {
    campaignId,
    recipientPhone,
    status: 'leased',
    leaseOwner,
    leasedUntil,
  });
  return true;
}

export async function markOutboxSent(
  campaignId: string,
  recipientPhone: string,
  messageId?: string
): Promise<void> {
  const model = getOutboxModel();
  if (model) {
    await model.updateOne(
      { campaignId, recipientPhone },
      { $set: { status: 'sent', sentAt: new Date(), messageId } }
    );
    return;
  }
  const key = `${campaignId}::${recipientPhone}`;
  const current = memoryOutbox.get(key);
  if (current) {
    memoryOutbox.set(key, { ...current, status: 'sent', sentAt: new Date(), messageId });
  }
}

export async function markOutboxStatus(
  campaignId: string,
  recipientPhone: string,
  status: 'failed' | 'dnc_suppressed'
): Promise<void> {
  const model = getOutboxModel();
  if (model) {
    await model.updateOne({ campaignId, recipientPhone }, { $set: { status } });
    return;
  }
  const key = `${campaignId}::${recipientPhone}`;
  const current = memoryOutbox.get(key);
  if (current) {
    memoryOutbox.set(key, { ...current, status });
  }
}
