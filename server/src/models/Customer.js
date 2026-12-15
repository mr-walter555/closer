import mongoose from 'mongoose';

const { Schema } = mongoose;

const factSchema = new Schema(
  {
    key: { type: String, required: true }, // e.g. "birthday", "preferred_size", "delivery_area"
    value: { type: String, required: true },
    source: { type: String, enum: ['ai', 'agent'], default: 'ai' },
  },
  { _id: false, timestamps: { createdAt: false, updatedAt: true } }
);

const customerSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: String,
    email: String,
    phone: String,
    identities: {
      whatsapp: String, // wa_id (phone in international format, no +)
      instagram: String, // IGSID (Instagram-scoped user id)
      messenger: String, // PSID (Page-scoped user id)
      tiktok: String, // TikTok user id (from_user.id)
    },
    birthday: String, // "MM-DD", "YYYY-MM-DD" or "14 Mar"
    lastBirthdayGreetedYear: Number, // prevents sending the same customer two greetings in one year
    facts: { type: [factSchema], default: [] },
    tags: { type: [String], default: [] },
    notes: String,
    totalSpent: { type: Number, default: 0 }, // in major units (naira)
    ordersCount: { type: Number, default: 0 },
    lastSeenAt: Date,
  },
  { timestamps: true }
);

// partialFilterExpression (not sparse): `business` is always set, so sparse would still index missing ids as null.
customerSchema.index(
  { business: 1, 'identities.whatsapp': 1 },
  { unique: true, partialFilterExpression: { 'identities.whatsapp': { $type: 'string' } } }
);
customerSchema.index(
  { business: 1, 'identities.instagram': 1 },
  { unique: true, partialFilterExpression: { 'identities.instagram': { $type: 'string' } } }
);
customerSchema.index(
  { business: 1, 'identities.messenger': 1 },
  { unique: true, partialFilterExpression: { 'identities.messenger': { $type: 'string' } } }
);
customerSchema.index(
  { business: 1, 'identities.tiktok': 1 },
  { unique: true, partialFilterExpression: { 'identities.tiktok': { $type: 'string' } } }
);

customerSchema.index({ business: 1, lastSeenAt: -1 }); // the customer list

customerSchema.methods.setFact = function setFact(key, value, source = 'ai') {
  const k = key.trim().toLowerCase().replace(/\s+/g, '_');
  if (k === 'birthday') this.birthday = value;
  if (k === 'name' && !this.name) this.name = value;
  if (k === 'email') this.email = value;
  const existing = this.facts.find((f) => f.key === k);
  if (existing) {
    existing.value = value;
    existing.source = source;
  } else {
    this.facts.push({ key: k, value, source });
  }
};

export const Customer = mongoose.model('Customer', customerSchema);
