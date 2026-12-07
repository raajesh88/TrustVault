import mongoose from 'mongoose';

const documentSchema = new mongoose.Schema(
  {
    originalName: {
      type: String,
      required: [true, 'Original filename is required'],
      trim: true,
      maxlength: [255, 'Filename cannot exceed 255 characters'],
    },
    storageKey: {
      type: String,
      required: [true, 'Storage key is required'],
      unique: true,
      select: false,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner ID is required'],
      index: true,
    },
    mimeType: {
      type: String,
      required: [true, 'MIME type is required'],
    },
    size: {
      type: Number,
      required: [true, 'File size is required'],
      min: [1, 'File size must be greater than 0'],
    },
    status: {
      type: String,
      enum: ['active', 'deleted'],
      default: 'active',
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      immutable: true,
    },
  },
  {
    versionKey: false,
  }
);

documentSchema.index({ ownerId: 1, status: 1, createdAt: -1 });

documentSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    originalName: this.originalName,
    ownerId: this.ownerId?._id ? this.ownerId._id.toString() : this.ownerId?.toString(),
    mimeType: this.mimeType,
    size: this.size,
    status: this.status,
    createdAt: this.createdAt,
  };
};

const Document = mongoose.model('Document', documentSchema);
export default Document;
