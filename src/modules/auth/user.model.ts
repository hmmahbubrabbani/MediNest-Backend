import mongoose, { Schema, type Document } from "mongoose";

export type UserRole = "USER" | "OPERATOR" | "ADMIN";

export interface IUser extends Document {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  avatarUrl?: string;
  phone?: string;
  bio?: string;
  isSuspended: boolean;
  googleId?: string;
  wishlist: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: ["USER", "OPERATOR", "ADMIN"], default: "USER" },
    avatarUrl: { type: String, default: "" },
    phone: { type: String, default: "" },
    bio: { type: String, default: "" },
    isSuspended: { type: Boolean, default: false },
    googleId: { type: String, unique: true, sparse: true },
    // Saved specialists (patient wishlist)
    wishlist: { type: [{ type: Schema.Types.ObjectId, ref: "Doctor" }], default: [] },
  },
  { timestamps: true }
);

export const User = mongoose.model<IUser>("User", userSchema);