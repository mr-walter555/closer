import mongoose from 'mongoose';

const { Schema } = mongoose;

const briefSchema = new Schema(
  {
    business: { type: Schema.Types.ObjectId, ref: 'Business', required: true, index: true },
    date: { type: String, required: true }, // YYYY-MM-DD in the business timezone (the day being summarised)
    stats: Schema.Types.Mixed,
    summary: String, // Claude-written narrative
  },
  { timestamps: true }
);

briefSchema.index({ business: 1, date: 1 }, { unique: true });

export const Brief = mongoose.model('Brief', briefSchema);
