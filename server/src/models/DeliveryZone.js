import mongoose from 'mongoose';

const { Schema } = mongoose;

/**
 * Where a business delivers, what it costs and how long it takes. The agent quotes the active
 * zones to customers. A `pickup` zone is a place customers collect from (fee usually 0).
 */
const deliveryZoneSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    type: { type: String, enum: ['delivery', 'pickup'], default: 'delivery' },
    areas: { type: [String], default: [] }, // towns / neighbourhoods, or the pickup address
    fee: { type: Number, default: 0, min: 0 }, // major units (naira)
    minDays: { type: Number, default: 0, min: 0 },
    maxDays: { type: Number, default: 0, min: 0 },
    hours: { type: String, trim: true, maxlength: 80 }, // pickup only, e.g. "Mon–Sat"
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

deliveryZoneSchema.pre('validate', function keepDaysInOrder() {
  if (this.maxDays < this.minDays) this.maxDays = this.minDays;
  this.areas = (this.areas || [])
    .map((a) => String(a).trim())
    .filter(Boolean)
    .slice(0, 50);
});

export const DeliveryZone = mongoose.model('DeliveryZone', deliveryZoneSchema);
