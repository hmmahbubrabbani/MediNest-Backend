import type { Request, Response } from "express";
import { Doctor } from "../doctors/doctor.model.js";
import { User } from "../auth/user.model.js";
import { PaymentTransaction } from "../payments/payment.model.js";
import { Appointment } from "../appointments/appointment.model.js";

// GET /api/v1/admin/doctors — all doctor listings incl. pending applications
export async function listAllDoctors(_req: Request, res: Response): Promise<void> {
  try {
    const doctors = await Doctor.find().sort({ verificationStatus: 1, createdAt: -1 }).lean();
    res.status(200).json({ success: true, doctors });
  } catch (err) {
    console.error("Admin list doctors error:", err);
    res.status(500).json({ success: false, message: "Failed to load doctors" });
  }
}

// PATCH /api/v1/admin/doctors/:id/review — approve / reject / suspend / toggle badge
export async function reviewDoctor(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { verificationStatus, isVerified, isSuspended } = req.body as {
      verificationStatus?: "APPROVED" | "REJECTED";
      isVerified?: boolean;
      isSuspended?: boolean;
    };

    const updates: Record<string, unknown> = {};
    if (verificationStatus !== undefined) updates.verificationStatus = verificationStatus;
    if (isVerified !== undefined) updates.isVerified = isVerified;
    if (isSuspended !== undefined) updates.isSuspended = isSuspended;

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ success: false, message: "No valid review fields provided" });
      return;
    }

    const doctor = await Doctor.findByIdAndUpdate(id, { $set: updates }, { new: true }).lean();
    if (!doctor) {
      res.status(404).json({ success: false, message: "Doctor not found" });
      return;
    }

    res.status(200).json({ success: true, doctor });
  } catch (err) {
    console.error("Admin review doctor error:", err);
    res.status(500).json({ success: false, message: "Doctor review update failed" });
  }
}

// GET /api/v1/admin/users — all platform users
export async function listAllUsers(_req: Request, res: Response): Promise<void> {
  try {
    const users = await User.find().select("-password").sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, users });
  } catch (err) {
    console.error("Admin list users error:", err);
    res.status(500).json({ success: false, message: "Failed to load users" });
  }
}

// PATCH /api/v1/admin/users/:id — change role or suspend/reactivate
export async function updateUser(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { role, isSuspended } = req.body as {
      role?: "USER" | "OPERATOR" | "ADMIN";
      isSuspended?: boolean;
    };

    // Prevent admins from demoting or suspending themselves
    if (id === req.user?.userId && (role !== undefined && role !== "ADMIN" || isSuspended === true)) {
      res.status(400).json({ success: false, message: "You cannot change your own admin access" });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (role !== undefined) updates.role = role;
    if (isSuspended !== undefined) updates.isSuspended = isSuspended;

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ success: false, message: "No valid fields provided" });
      return;
    }

    const user = await User.findByIdAndUpdate(id, { $set: updates }, { new: true })
      .select("-password")
      .lean();
    if (!user) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    res.status(200).json({ success: true, user });
  } catch (err) {
    console.error("Admin update user error:", err);
    res.status(500).json({ success: false, message: "User update failed" });
  }
}

// GET /api/v1/admin/transactions — full payment audit log
export async function listTransactions(_req: Request, res: Response): Promise<void> {
  try {
    const transactions = await PaymentTransaction.find().sort({ createdAt: -1 }).limit(200).lean();
    res.status(200).json({ success: true, transactions });
  } catch (err) {
    console.error("Admin list transactions error:", err);
    res.status(500).json({ success: false, message: "Failed to load transactions" });
  }
}

// GET /api/v1/admin/appointments — every booking on the platform (newest first)
export async function listAllAppointments(_req: Request, res: Response): Promise<void> {
  try {
    const appointments = await Appointment.find()
      .sort({ appointmentDate: -1, startMinutes: -1 })
      .limit(200)
      .lean();
    res.status(200).json({ success: true, appointments });
  } catch (err) {
    console.error("Admin list appointments error:", err);
    res.status(500).json({ success: false, message: "Failed to load bookings" });
  }
}
