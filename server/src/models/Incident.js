import mongoose from 'mongoose';

/**
 * Investigation note embedded on an Incident.
 * Kept in the same document to avoid a separate collection for a simple activity log.
 */
const noteSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    text: {
      type: String,
      required: [true, 'Note text is required'],
      trim: true,
      maxlength: [2000, 'Note cannot exceed 2000 characters'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

/**
 * Incident — created automatically when a monitor goes DOWN, manually by admins,
 * or via public problem reports.
 */
const incidentSchema = new mongoose.Schema(
  {
    monitor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Monitor',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    severity: {
      type: String,
      enum: ['Low', 'Medium', 'High', 'Critical'],
      default: 'Medium',
    },
    status: {
      type: String,
      enum: ['Open', 'In Progress', 'Resolved'],
      default: 'Open',
    },
    source: {
      type: String,
      enum: ['auto', 'manual', 'report'],
      default: 'auto',
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    openedAt: {
      type: Date,
      default: Date.now,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolution: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    notes: {
      type: [noteSchema],
      default: [],
    },
    // Public-report contact details. Stored privately — never selected by
    // the public status endpoint (which exposes only title/status/severity).
    reporterName: {
      type: String,
      default: null,
      maxlength: 100,
    },
    reporterEmail: {
      type: String,
      default: null,
      maxlength: 200,
    },
  },
  { timestamps: true }
);

incidentSchema.index({ status: 1, openedAt: -1 });
incidentSchema.index({ assignedTo: 1, status: 1, openedAt: -1 });
incidentSchema.index({ monitor: 1, status: 1, openedAt: -1 });

export default mongoose.model('Incident', incidentSchema);
