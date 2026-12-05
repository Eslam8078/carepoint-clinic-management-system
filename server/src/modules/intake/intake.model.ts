import { Schema, model } from 'mongoose';
/** A multiple-choice question a clinic asks patients when they book a doctor of a given specialty. */
const intakeQuestionSchema = new Schema({
  clinicId: { type: Schema.Types.ObjectId, ref: 'Clinic', required: true, index: true },
  specialtyId: { type: Schema.Types.ObjectId, ref: 'Specialty', required: true },
  text: { type: String, required: true, trim: true, maxlength: 300 },
  /** The same question in Arabic; the patient sees this one when the interface is Arabic. */
  textAr: { type: String, trim: true, maxlength: 300 },
  /** single = one answer, multi = several answers, text = the patient writes the answer. */
  type: { type: String, enum: ['single', 'multi', 'text'], default: 'single' },
  options: {
    type: [{ type: String, trim: true, maxlength: 120 }],
    default: [],
    validate: {
      validator: function (this: { type?: string }, v: string[]) {
        if ((this.type ?? 'single') === 'text') return !v || v.length === 0;
        return v.length >= 2 && v.length <= 10;
      },
      message: 'Provide 2 to 10 answer options',
    },
  },
  /** Options that should alert the doctor (a subset of options). */
  redFlagOptions: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
  /** Arabic labels for the answer options, position for position with `options`. */
  optionsAr: { type: [{ type: String, trim: true, maxlength: 120 }], default: [] },
  allowMultiple: { type: Boolean, default: false },
  required: { type: Boolean, default: false },
  order: { type: Number, default: 0 },
  isActive: { type: Boolean, default: true },
}, { timestamps: true, versionKey: false });
intakeQuestionSchema.index({ clinicId: 1, specialtyId: 1, isActive: 1, order: 1 });
export const IntakeQuestion = model('IntakeQuestion', intakeQuestionSchema);
