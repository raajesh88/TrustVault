import mongoose from 'mongoose';

export const AUDIT_ACTIONS = Object.freeze({
  LOGIN_SUCCESS: 'LOGIN_SUCCESS',
  DOCUMENT_UPLOAD: 'DOCUMENT_UPLOAD',
  DOCUMENT_SHARE: 'DOCUMENT_SHARE',
  DOCUMENT_REVOKE: 'DOCUMENT_REVOKE',
  DOCUMENT_VIEW: 'DOCUMENT_VIEW',
  DOCUMENT_DOWNLOAD: 'DOCUMENT_DOWNLOAD',
  DOCUMENT_DELETE: 'DOCUMENT_DELETE',
  ADMIN_ACTION: 'ADMIN_ACTION',
});

const auditLogSchema = new mongoose.Schema(
  {
    sequence: {
      type: Number,
      required: true,
      unique: true,
      immutable: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
      immutable: true,
    },
    action: {
      type: String,
      enum: Object.values(AUDIT_ACTIONS),
      required: true,
      index: true,
      immutable: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      default: null,
      index: true,
      immutable: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
      immutable: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
      immutable: true,
    },
    previousHash: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
      immutable: true,
    },
    currentHash: {
      type: String,
      required: true,
      unique: true,
      match: /^[a-f0-9]{64}$/,
      immutable: true,
    },
  },
  {
    versionKey: false,
  }
);

auditLogSchema.index({ documentId: 1, timestamp: -1 });
auditLogSchema.index({ actorId: 1, timestamp: -1 });

// Enforce append-only semantics at the Mongoose middleware layer
function blockMutation() {
  throw new Error('Audit logs are immutable and cannot be modified or deleted.');
}

const blockedOps = [
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
];

for (const op of blockedOps) {
  auditLogSchema.pre(op, blockMutation);
}

const AuditLog = mongoose.model('AuditLog', auditLogSchema);
export default AuditLog;
