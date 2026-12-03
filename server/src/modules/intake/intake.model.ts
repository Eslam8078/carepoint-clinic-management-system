import { Schema, model } from 'mongoose';
/** A multiple-choice question a clinic asks patients when they book a doctor of a given specialty. */
const intakeQuestionSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  specialtyId: { type: Schema.Types.ObjectId, ref: 'Specialty', required: true },
  text: { type: String, required: true, trim: true, maxlength: 300 },
  options: { type: [{ type: String, trim: true, maxlength: 120 }], validate: (v: string[]) => v.length >= 2 && v.length <= 10 },
  /** Options that should alert the doctor (a subset of options). */
  redFlagOptions: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
  allowMultiple: { type: Boolean, default: false },
  required: { type: Boolean, default: false },
  order: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false });
intakeQuestionSchema.index({ clinicId: 1, specialtyId: 1, isActive: 1, order: 1 });
export const IntakeQuestion = model('IntakeQuestion', intakeQuestionSchema);
