import mongoose from 'mongoose';

const { Schema } = mongoose;

const orderSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation' },
    items: [
      {
        product: { type: Schema.Types.ObjectId, ref: 'Product' },
        name: String,
        unitPrice: Number,
        quantity: { type: Number, default: 1 },
      },
    ],
    subtotal: Number,
    discount: { type: Number, default: 0 },
    deliveryFee: { type: Number, default: 0 },
    deliveryZoneName: String, // copied so old orders stay readable if the zone is deleted
    total: { type: Number, required: true }, // major units
    currency: { type: String, default: 'NGN' },
    status: {
      type: String,
      enum: ['pending_payment', 'paid', 'failed', 'cancelled', 'fulfilled'],
      default: 'pending_payment',
      index: true,
    },
    paymentMethod: { type: String, enum: ['paystack', 'bank_transfer'], default: 'paystack', index: true },
    bankTransfer: {
      bankName: String,
      accountName: String,
      accountNumber: String,
    },
    paymentConfirmedBy: String,
    paymentConfirmedAt: Date,
    paymentReference: { type: String, unique: true, sparse: true },
    paymentUrl: String,
    paidAt: Date,
    fulfilledAt: Date,
    createdBy: { type: String, enum: ['ai', 'agent'], default: 'ai' },
    followUpsSent: { type: Number, default: 0 }, // automated + manual reminders for unpaid links
    lastFollowUpAt: Date,
    note: String,
    deliveryZone: { type: Schema.Types.ObjectId, ref: 'DeliveryZone' }, // feeds the zone's order count
  },
  { timestamps: true }
);

orderSchema.index({ business: 1, createdAt: -1 }); // orders page, stats, briefs

export const Order = mongoose.model('Order', orderSchema);
