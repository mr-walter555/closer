import mongoose from 'mongoose';

const { Schema } = mongoose;

const messageSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    direction: { type: String, enum: ['inbound', 'outbound'], required: true },
    sender: { type: String, enum: ['customer', 'ai', 'agent', 'system'], required: true },
    agentId: String, // Clerk user id when sender = agent
    type: { type: String, default: 'text' }, // text | image | audio | payment_link | note ...
    text: String,
    mediaUrl: String,
    externalId: { type: String, index: true, sparse: true }, // wamid / IG mid, for dedupe + status
    status: {
      type: String,
      enum: ['draft', 'received', 'queued', 'sent', 'delivered', 'read', 'failed'],
      default: 'sent',
    },
    error: String,
    meta: Schema.Types.Mixed,
  },
  { timestamps: true }
);

messageSchema.index({ conversation: 1, createdAt: 1 });
// One stored copy per platform message id per business: webhook retries that race past the
// early duplicate check are refused here (see handleInbound / handleEcho).
messageSchema.index(
  { business: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } }
);

/** True for MongoDB's duplicate-key error (E11000). */
export const isDuplicateKeyError = (err) => err?.code === 11000;

export const Message = mongoose.model('Message', messageSchema);
