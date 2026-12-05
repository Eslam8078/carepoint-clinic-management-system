import { Schema, model } from 'mongoose';
const specialtySchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  nameAr: { type: String, trim: true, maxlength: 100 },
  description: { type: String, trim: true, maxlength: 1000 },
  descriptionAr: { type: String, trim: true, maxlength: 1000 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false });
specialtySchema.index({ clinicId: 1, name: 1 }, { unique: true });
export const Specialty = model('Specialty', specialtySchema);
