import mongoose from 'mongoose';

/**
 * CheckResult — one recorded health-check attempt.
 * Stored separately to avoid bloating the Monitor document and to allow analytics queries.
 */
const checkResultSchema = new mongoose.Schema(
  {
    monitor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Monitor',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['UP', 'DOWN'],
      required: true,
    },
    httpStatus: {
      type: Number,
      default: null,
    },
    responseTimeMs: {
      type: Number,
      default: null,
    },
    error: {
      type: String,
      default: null,
      maxlength: 1000,
    },
    checkedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

checkResultSchema.index({ monitor: 1, checkedAt: -1 });
checkResultSchema.index({ checkedAt: -1 });

export default mongoose.model('CheckResult', checkResultSchema);
