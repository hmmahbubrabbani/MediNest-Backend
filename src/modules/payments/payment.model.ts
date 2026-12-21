import mongoose, { Schema, type Document } from "mongoose";

export type PaymentStatus = "PAID" | "UNPAID" | "FAILED" | "REFUNDED" | "CANCELLED";

export interface IPaymentTransaction extends Document {
  appointmentId: mongoose.Types.ObjectId;
  patientId: mongoose.Types.ObjectId;
  tranId: string;
  gateway: "SSLCOMMERZ" | "STRIPE";
  amount: number;
  currency: string;
  status: PaymentStatus;
  patientName?: string;
  doctorName?: string;
  stripeSessionId?: string;
  stripePaymentIntentId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPaymentTransaction>(
  {
    appointmentId: { type: Schema.Types.ObjectId, ref: "Appointment", required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    tranId: { type: String, required: true, unique: true },
    gateway: { type: String, enum: ["SSLCOMMERZ", "STRIPE"], default: "SSLCOMMERZ" },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    status: { type: String, enum: ["PAID", "UNPAID", "FAILED", "REFUNDED", "CANCELLED"], default: "UNPAID" },
    patientName: { type: String, default: "" },
    doctorName: { type: String, default: "" },
    stripeSessionId: { type: String },
    stripePaymentIntentId: { type: String },
  },
  { timestamps: true }
);

export const PaymentTransaction = mongoose.model<IPaymentTransaction>("PaymentTransaction", paymentSchema);
