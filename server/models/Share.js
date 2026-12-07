import mongoose from 'mongoose';

export const SHARE_PERMISSIONS = Object.freeze({
  VIEW: 'VIEW',
  DOWNLOAD: 'DOWNLOAD',
});

const shareSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: [true, 'Document ID is required'],
      index: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner ID is required'],
      index: true,
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient ID is required'],
      index: true,
    },
    permission: {
      type: String,
      enum: Object.values(SHARE_PERMISSIONS),
      required: [true, 'Permission level is required'],
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    versionKey: false,
  }
);

// Prevent duplicate active sharing records for the same document & recipient
shareSchema.index(
  { documentId: 1, recipientId: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
  }
);

shareSchema.index({ recipientId: 1, isActive: 1, createdAt: -1 });
shareSchema.index({ ownerId: 1, isActive: 1, createdAt: -1 });

shareSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    documentId: this.documentId?._id ? this.documentId._id.toString() : this.documentId?.toString(),
    ownerId: this.ownerId?._id ? this.ownerId._id.toString() : this.ownerId?.toString(),
    recipientId: this.recipientId?._id
      ? this.recipientId._id.toString()
      : this.recipientId?.toString(),
    permission: this.permission,
    isActive: this.isActive,
    createdAt: this.createdAt,
    revokedAt: this.revokedAt,
  };
};

const Share = mongoose.model('Share', shareSchema);
export default Share;
