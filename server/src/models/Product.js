import mongoose from 'mongoose';

const { Schema } = mongoose;

const productSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    name: { type: String, required: true },
    sku: String,
    description: String,
    price: { type: Number, required: true, min: 0 }, // major units (naira)
    stock: { type: Number, default: null, min: 0 }, // null = not tracked
    leadTimeDays: { type: Number, min: 0 }, // made to order: days to make it
    category: String,
    imageUrl: String,
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

productSchema.index({ name: 'text', description: 'text', category: 'text', sku: 'text' });

export const Product = mongoose.model('Product', productSchema);
