import mongoose, { Schema, type Document } from "mongoose";

export interface IDoctor extends Document {
  operatorId: mongoose.Types.ObjectId;
  name: string;
  department: string;
  specialization: string;
  licenseNumber: string;
  city: string;
  clinicName: string;
  experienceYears: number;
  fee: number;
  rating: number;
  reviewCount: number;
  // Real patient-feedback aggregates, recalculated from rated Appointments
  avgRating: number;
  ratingCount: number;
  avatarUrl?: string;
  licenseDocumentUrl?: string;
  verificationStatus: "PENDING" | "APPROVED" | "REJECTED";
  isVerified: boolean;
  isSuspended: boolean;
}

const doctorSchema = new Schema<IDoctor>(
  {
    operatorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    specialization: { type: String, required: true, trim: true },
    licenseNumber: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    clinicName: { type: String, required: true, trim: true },
    experienceYears: { type: Number, default: 0 },
    fee: { type: Number, required: true, min: 0 },
    rating: { type: Number, default: 0 },
    reviewCount: { type: Number, default: 0 },
    avgRating: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    avatarUrl: { type: String, default: "" },
    licenseDocumentUrl: { type: String, default: "" },
    verificationStatus: {
      type: String,
      enum: ["PENDING", "APPROVED", "REJECTED"],
      default: "PENDING",
    },
    isVerified: { type: Boolean, default: false },
    isSuspended: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Compound index for Challenge 4 (department, city, fee filters + verified/active gate)
doctorSchema.index({ isVerified: 1, isSuspended: 1, department: 1, city: 1, fee: 1 });

export const Doctor = mongoose.model<IDoctor>("Doctor", doctorSchema);