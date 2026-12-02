import mongoose from 'mongoose';

const { Schema } = mongoose;

const businessSchema = new Schema(
  {
    ownerId: { type: String, required: true, index: true }, // Clerk user id
    memberIds: { type: [String], default: [], index: true }, // other Clerk users who can use the inbox
    name: { type: String, required: true },
    currency: { type: String, default: 'NGN' },
    timezone: { type: String, default: 'Africa/Lagos' },

    agent: {
      enabled: { type: Boolean, default: true },
      displayName: { type: String, default: 'Ada' },
      persona: {
        type: String,
        default: 'Warm, concise and professional. Uses simple English and can understand Nigerian Pidgin.',
      },
      instructions: { type: String, default: '' }, // business-specific rules: delivery areas, return policy, etc.
      handoffKeywords: { type: [String], default: ['manager', 'human', 'complain', 'refund'] },
      maxDiscountPercent: { type: Number, default: 0 },
    },

    channels: {
      whatsapp: {
        enabled: { type: Boolean, default: false },
        phoneNumberId: { type: String, index: true, sparse: true },
        businessAccountId: String,
        accessToken: { type: String, select: false },
        displayPhone: String,
      },
      instagram: {
        enabled: { type: Boolean, default: false },
        igUserId: { type: String, index: true, sparse: true }, // Instagram professional account id
        accessToken: { type: String, select: false },
        username: String,
      },
    },

    paystack: {
      secretKey: { type: String, select: false },
      callbackUrl: String,
    },
  },
  { timestamps: true }
);

businessSchema.methods.canAccess = function canAccess(userId) {
  return this.ownerId === userId || this.memberIds.includes(userId);
};

export const Business = mongoose.model('Business', businessSchema);
