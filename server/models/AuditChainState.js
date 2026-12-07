import mongoose from 'mongoose';

/**
 * Singleton state document used to serialize hash-chain appends atomically
 * via findOneAndUpdate / transaction locks.
 */
const auditChainStateSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
    },
    lastSequence: {
      type: Number,
      required: true,
      default: 0,
    },
    lastHash: {
      type: String,
      required: true,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
  },
  {
    versionKey: false,
  }
);

const AuditChainState = mongoose.model('AuditChainState', auditChainStateSchema);
export default AuditChainState;
