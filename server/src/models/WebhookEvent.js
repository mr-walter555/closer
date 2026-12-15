import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * A webhook as received (Meta, TikTok, Paystack), saved before we answer 200 so a crash or deploy
 * can't lose it. services/webhookInbox.js processes it and retries ones left behind.
 * Bodies hold customer messages and payment details, so they expire (see expireAt).
 */
const webhookEventSchema = new Schema(
  {
    source: { type: String, enum: ['meta', 'tiktok', 'paystack'], required: true },
    body: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ['pending', 'processing', 'done', 'failed'], default: 'pending' },
    attempts: { type: Number, default: 0 },
    claimedAt: Date,
    lastError: String,
    processedAt: Date,
    expireAt: Date, // set when finished: done → 7 days, failed → 30 days
  },
  { timestamps: true, minimize: false }
);

webhookEventSchema.index({ status: 1, updatedAt: 1 });
webhookEventSchema.index({ expireAt: 1 }, { expireAfterSeconds: 0 });

export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);
