import mongoose from 'mongoose';
import { validateMonitorUrl } from '../utils/urlValidation.js';

/**
 * Monitor — a website/API registered for scheduled checking.
 */
const monitorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      maxlength: [120, 'Name cannot exceed 120 characters'],
    },
    url: {
      type: String,
      required: [true, 'URL is required'],
      trim: true,
      validate: {
        validator(value) {
          return validateMonitorUrl(value).ok;
        },
        message: 'URL must be a public http/https URL (localhost and private IPs are blocked)',
      },
    },
    intervalMs: {
      type: Number,
      default: 60000,
      min: [10000, 'Minimum interval is 10 seconds'],
      max: [3600000, 'Maximum interval is 1 hour'],
    },
    active: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: ['UP', 'DOWN', 'UNKNOWN'],
      default: 'UNKNOWN',
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    lastResponseTimeMs: {
      type: Number,
      default: null,
    },
    lastHttpStatus: {
      type: Number,
      default: null,
    },
    uptime30d: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

monitorSchema.index({ active: 1, status: 1 });
monitorSchema.index({ createdBy: 1, createdAt: -1 });

export default mongoose.model('Monitor', monitorSchema);
