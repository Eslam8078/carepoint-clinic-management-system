import { Schema, model } from 'mongoose';

/** One row per issued refresh token. Tokens are stored only as SHA-256 hashes. A "family" is one login session. */
const refreshSessionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  familyId: { type: String, required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  usedAt: Date,        // set when rotated; presenting a used token again is reuse
  revokedAt: Date,     // set on logout / reuse detection / password change
  userAgent: { type: String, maxlength: 300 },
  ipAddress: { type: String, maxlength: 80 },
}, { timestamps: true, versionKey: false });
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

const passwordResetSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
  usedAt: Date,
}, { timestamps: true, versionKey: false });
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 });

export const RefreshSession = model('RefreshSession', refreshSessionSchema);
export const PasswordReset = model('PasswordReset', passwordResetSchema);
