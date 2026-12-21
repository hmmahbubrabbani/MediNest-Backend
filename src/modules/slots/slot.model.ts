import mongoose, { Schema, type Document } from "mongoose";

export interface IDoctorSlot extends Document {
  operatorId: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  doctorName: string;
  clinicName: string;
  date: string; // YYYY-MM-DD
  startMinutes: number;
  endMinutes: number;
  fee: number;
  mode: "IN_PERSON" | "ONLINE";
  status: "OPEN" | "LOCKED" | "BOOKED";
}

const doctorSlotSchema = new Schema<IDoctorSlot>(
  {
    operatorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "Doctor", required: true, index: true },
    doctorName: { type: String, required: true },
    clinicName: { type: String, required: true },
    date: { type: String, required: true, index: true },
    startMinutes: { type: Number, required: true, min: 0, max: 1439 },
    endMinutes: { type: Number, required: true, min: 1, max: 1440 },
    fee: { type: Number, required: true, min: 0 },
    mode: { type: String, enum: ["IN_PERSON", "ONLINE"], default: "ONLINE" },
    status: { type: String, enum: ["OPEN", "LOCKED", "BOOKED"], default: "OPEN" },
  },
  { timestamps: true }
);

export const DoctorSlot = mongoose.model<IDoctorSlot>("DoctorSlot", doctorSlotSchema);