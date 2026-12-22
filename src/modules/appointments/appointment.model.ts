import mongoose, { Schema, type Document } from "mongoose";

export interface IAppointment extends Document {
  patientId: mongoose.Types.ObjectId;
  operatorId: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  slotId: mongoose.Types.ObjectId;
  doctorName: string;
  patientName: string;
  department: string;
  date: string; // YYYY-MM-DD
  appointmentDate: Date;
  startMinutes: number;
  endMinutes: number;
  fee: number;
  mode: "IN_PERSON" | "ONLINE";
  status: "PENDING_PAYMENT" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  paymentStatus: "UNPAID" | "PAID" | "REFUNDED";
  tranId?: string;
  symptoms?: string;
  prescription?: string;
  consultationNotes?: string;
  attended: boolean;
  rating?: number | null;
  review: string;
  ratedAt?: Date | null;
  holdExpiresAt?: Date;
}

const appointmentSchema = new Schema<IAppointment>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    operatorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true },
    slotId: { type: Schema.Types.ObjectId, ref: "DoctorSlot", required: true },
    doctorName: { type: String, required: true },
    patientName: { type: String, required: true },
    department: { type: String, required: true },
    date: { type: String, required: true },
    appointmentDate: { type: Date, required: true },
    startMinutes: { type: Number, required: true },
    endMinutes: { type: Number, required: true },
    fee: { type: Number, required: true, min: 0 },
    mode: { type: String, enum: ["IN_PERSON", "ONLINE"], default: "ONLINE" },
    status: {
      type: String,
      enum: ["PENDING_PAYMENT", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
      default: "PENDING_PAYMENT",
    },
    paymentStatus: { type: String, enum: ["UNPAID", "PAID", "REFUNDED"], default: "UNPAID" },
    tranId: { type: String },
    symptoms: { type: String, default: "" },
    prescription: { type: String, default: "" },
    consultationNotes: { type: String, default: "" },
    attended: { type: Boolean, default: false },
    rating: { type: Number, min: 1, max: 5, default: null },
    review: { type: String, trim: true, maxlength: 500, default: "" },
    ratedAt: { type: Date, default: null },
    holdExpiresAt: { type: Date },
  },
  { timestamps: true }
);

// Blocks duplicate active bookings for the same doctor, date, and start time
appointmentSchema.index(
  { operatorId: 1, date: 1, startMinutes: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ["CONFIRMED", "IN_PROGRESS"] },
    },
  }
);

export const Appointment = mongoose.model<IAppointment>("Appointment", appointmentSchema);