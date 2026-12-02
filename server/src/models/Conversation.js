import mongoose from 'mongoose';

const { Schema } = mongoose;

const conversationSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    channel: { type: String, enum: ['whatsapp', 'instagram'], required: true },
    // ai = agent replies automatically; human = a person has taken over; closed = resolved
    mode: { type: String, enum: ['ai', 'human', 'closed'], default: 'ai', index: true },
    handoffReason: String,
    assignedTo: String, // Clerk user id
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastInboundAt: Date, // drives the 24-hour messaging window
    lastMessagePreview: String,
    unread: { type: Number, default: 0 },
  },
  { timestamps: true }
);

conversationSchema.index({ business: 1, customer: 1, channel: 1 }, { unique: true });

const DAY = 24 * 60 * 60 * 1000;

/** Can a free-form message be sent right now? Both channels: 24h after the customer's last message. */
conversationSchema.methods.windowOpen = function windowOpen(now = Date.now()) {
  return Boolean(this.lastInboundAt) && now - this.lastInboundAt.getTime() < DAY;
};

/** Instagram allows a human (not the bot) to reply for 7 days using the HUMAN_AGENT tag. */
conversationSchema.methods.humanAgentWindowOpen = function humanAgentWindowOpen(now = Date.now()) {
  return this.channel === 'instagram' && Boolean(this.lastInboundAt) && now - this.lastInboundAt.getTime() < 7 * DAY;
};

export const Conversation = mongoose.model('Conversation', conversationSchema);
