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
    total: { type: Number, required: true }, // major units
    currency: { type: String, default: 'NGN' },
    status: { type: String, enum: ['pending_payment', 'paid', 'failed', 'cancelled', 'fulfilled'], default: 'pending_payment', index: true },
    paymentReference: { type: String, unique: true, sparse: true },
    paymentUrl: String,
    paidAt: Date,
    createdBy: { type: String, enum: ['ai', 'agent'], default: 'ai' },
    note: String,
  },
  { timestamps: true }
);

export const Order = mongoose.model('Order', orderSchema);
