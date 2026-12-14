import mongoose from 'mongoose';
import { secretField } from '../utils/crypto.js';

const { Schema } = mongoose;

export const TRIAL_DAYS = 14; // keep in step with client/src/lib/plans.js

const businessSchema = new Schema(
  {
    ownerId: { type: String, required: true, index: true }, // Clerk user id
    memberIds: { type: [String], default: [], index: true }, // other Clerk users who can use the inbox
    name: { type: String, required: true },
    // Brand logo as a small data URL (the app crops and shrinks it to 256×256 before upload; the
    // API caps it at ~300KB). Fine for one logo; move to file storage if more images are added.
    logo: String,
    currency: { type: String, default: 'NGN' },
    timezone: { type: String, default: 'Africa/Lagos' },
    // Where to send the daily Money Brief on WhatsApp, and which approved template to use.
    ownerWhatsApp: { type: String, default: '' },
    briefTemplateName: { type: String, default: '' },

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
      tone: { type: String, enum: ['formal', 'warm', 'playful', 'pidgin'], default: 'warm' },
      autoPaymentLinks: { type: Boolean, default: true }, // send payment requests without asking the team first
      requireApproval: { type: Boolean, default: false }, // draft AI replies for a human to approve before sending
      // Saved from Settings and used in the system prompt (bigOrder is also enforced server-side).
      handoffWhen: {
        upset: { type: Boolean, default: true },
        bigOrder: { type: Boolean, default: false },
        asksHuman: { type: Boolean, default: true },
      },
      handoffOrderOver: { type: Number, default: 100000, min: 0 },
      followUpsEnabled: { type: Boolean, default: true }, // one gentle reminder for unpaid payment links
      followUpAfterHours: { type: Number, default: 4, min: 1, max: 168 },
      birthdayEnabled: { type: Boolean, default: false }, // WhatsApp template greeting once a year
      birthdayTemplate: { type: String, default: '' }, // approved template name (empty = env default)
    },

    // Subscription. Billing isn't wired yet: every new business starts a trial of the Growth plan.
    plan: {
      id: { type: String, enum: ['starter', 'growth', 'pro'], default: 'growth' },
      status: { type: String, enum: ['trialing', 'active', 'past_due', 'cancelled'], default: 'trialing' },
      trialEndsAt: { type: Date, default: () => new Date(Date.now() + TRIAL_DAYS * 86400000) },
    },

    // Secrets (tokens, PIN, Paystack key) use secretField: hidden from queries, encrypted at rest.
    channels: {
      // Connected through Meta's Embedded Signup (see services/channels/connect.js).
      whatsapp: {
        enabled: { type: Boolean, default: false },
        phoneNumberId: { type: String, index: true, sparse: true },
        businessAccountId: String, // WABA / Messaging account id
        metaBusinessId: String, // the customer's business portfolio
        accessToken: secretField(), // business token from the code exchange
        pin: secretField(), // two-step verification PIN we set when registering the number
        displayPhone: String,
        verifiedName: String,
        quality: { type: String, enum: ['high', 'medium', 'low', 'unknown'], default: 'unknown' },
        // connected = ready; needs_attention = token saved but a setup step failed (see lastError)
        status: { type: String, enum: ['disconnected', 'connected', 'needs_attention'], default: 'disconnected' },
        lastError: { step: String, message: String, at: Date },
        connectedAt: Date,
        provider: { type: String, enum: ['live', 'sandbox'], default: 'live' }, // sandbox = prototype without Meta
      },
      // Connected through Facebook Login for Business: the Page token serves Instagram too.
      instagram: {
        enabled: { type: Boolean, default: false },
        igUserId: { type: String, index: true, sparse: true }, // Instagram professional account id
        accessToken: secretField(), // Page token (or a legacy Instagram-login token)
        username: String,
        pageId: String, // the Facebook Page it's linked to
        connectedVia: { type: String, enum: ['facebook', 'instagram_login'], default: 'facebook' },
        // messages_blocked = linked, but "Allow access to messages" is off in the Instagram app
        status: { type: String, enum: ['connected', 'messages_blocked'], default: 'connected' },
        connectedAt: Date,
        provider: { type: String, enum: ['live', 'sandbox'], default: 'live' },
      },
      messenger: {
        enabled: { type: Boolean, default: false },
        pageId: { type: String, index: true, sparse: true },
        pageName: String,
        accessToken: secretField(), // Page token
        connectedAt: Date,
        provider: { type: String, enum: ['live', 'sandbox'], default: 'live' },
      },
      // Connected through TikTok's login (services/channels/tiktok.js). Access tokens last ~1 day
      // and are refreshed automatically; when the refresh token also lapses, the owner reconnects.
      tiktok: {
        enabled: { type: Boolean, default: false },
        businessId: { type: String, index: true, sparse: true }, // TikTok open_id of the business account
        username: String,
        displayName: String,
        accessToken: secretField(),
        refreshToken: secretField(),
        expiresAt: Date,
        refreshExpiresAt: Date,
        status: { type: String, enum: ['connected', 'needs_reauth'], default: 'connected' },
        connectedAt: Date,
        provider: { type: String, enum: ['live', 'sandbox'], default: 'live' },
      },
    },

    // The Facebook user token from Facebook Login, kept only to list Pages when picking one.
    meta: {
      userToken: secretField(),
      userTokenAt: Date,
    },

    paystack: {
      secretKey: secretField(),
      callbackUrl: String,
    },

    bankTransfer: {
      bankName: String,
      accountName: String,
      accountNumber: String,
    },
  },
  { timestamps: true }
);

businessSchema.methods.canAccess = function canAccess(userId) {
  return this.ownerId === userId || this.memberIds.includes(userId);
};

export const Business = mongoose.model('Business', businessSchema);
