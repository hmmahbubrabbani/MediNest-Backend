import type { Request, Response, NextFunction } from "express";
import { bookSlotForPatient } from "./appointment.service.js";

import { DoctorSlot } from "../slots/slot.model.js";
import { Doctor } from "../doctors/doctor.model.js";
import { User } from "../auth/user.model.js";
import { Appointment } from "./appointment.model.js";

export async function createAppointment(req: Request, res: Response): Promise<void> {
  const { slotId, symptoms = "" } = req.body as { slotId?: string; symptoms?: string };
  const patientId = req.user?.userId;

  if (!patientId || !slotId) {
    res.status(400).json({ success: false, message: "slotId is required" });
    return;
  }

  const slot = await DoctorSlot.findById(slotId);
  if (!slot || slot.status !== "OPEN") {
    res.status(409).json({ success: false, message: "Selected slot is no longer open" });
    return;
  }

  const now = new Date();

  // Check for existing Confirmed/In-Progress or active pending-payment collisions
  const conflictingBooking = await Appointment.findOne({
    operatorId: slot.operatorId,
    date: slot.date,
    startMinutes: { $lt: slot.endMinutes },
    endMinutes: { $gt: slot.startMinutes },
    $or: [
      { status: { $in: ["CONFIRMED", "IN_PROGRESS"] } },
      { status: "PENDING_PAYMENT", holdExpiresAt: { $gt: now } },
    ],
  });

  if (conflictingBooking) {
    res.status(409).json({
      success: false,
      message: "Time slot collision: this doctor already has a confirmed or pending booking for this window.",
    });
    return;
  }

  // Atomically lock the slot so concurrent users cannot grab it
  const lockedSlot = await DoctorSlot.findOneAndUpdate(
    { _id: slot._id, status: "OPEN" },
    { $set: { status: "LOCKED" } },
    { new: true }
  );

  if (!lockedSlot) {
    res.status(409).json({ success: false, message: "Slot was just locked by another patient" });
    return;
  }

  const [doctor, patient] = await Promise.all([
    Doctor.findById(slot.doctorId).select("department name"),
    User.findById(patientId).select("name"),
  ]);

  const holdExpiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15-minute checkout hold

  try {
    const appointment = await Appointment.create({
      patientId,
      operatorId: slot.operatorId,
      doctorId: slot.doctorId,
      slotId: slot._id,
      doctorName: doctor?.name ?? slot.doctorName,
      patientName: patient?.name ?? "Patient",
      department: doctor?.department ?? "General Medicine",
      date: slot.date,
      appointmentDate: new Date(`${slot.date}T00:00:00.000Z`),
      startMinutes: slot.startMinutes,
      endMinutes: slot.endMinutes,
      fee: slot.fee,
      mode: slot.mode,
      status: "PENDING_PAYMENT",
      paymentStatus: "UNPAID",
      symptoms,
      holdExpiresAt,
    });

    res.status(201).json({ success: true, appointment });
  } catch (err: unknown) {
    // Release lock if creation fails (e.g., partial unique index 11000)
    await DoctorSlot.findByIdAndUpdate(slot._id, { $set: { status: "OPEN" } });
    const mongoCode = typeof err === "object" && err !== null && "code" in err ? (err as { code?: number }).code : undefined;
    if (mongoCode === 11000) {
      res.status(409).json({ success: false, message: "Slot collision prevented by database constraint" });
      return;
    }
    throw err;
  }
}

// GET /api/v1/appointments/mine — patient's own appointments
export async function listMyAppointments(req: Request, res: Response): Promise<void> {
  try {
    const patientId = req.user?.userId;
    if (!patientId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }
    const appointments = await Appointment.find({ patientId })
      .sort({ appointmentDate: -1, startMinutes: -1 })
      .lean();
    res.status(200).json({ success: true, appointments });
  } catch (err) {
    console.error("List my appointments error:", err);
    res.status(500).json({ success: false, message: "Failed to load appointments" });
  }
}

// GET /api/v1/appointments/queue — operator's patient queue
export async function listQueue(req: Request, res: Response): Promise<void> {
  try {
    const operatorId = req.user?.userId;
    if (!operatorId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }
    const appointments = await Appointment.find({ operatorId })
      .sort({ appointmentDate: 1, startMinutes: 1 })
      .lean();
    res.status(200).json({ success: true, appointments });
  } catch (err) {
    console.error("List queue error:", err);
    res.status(500).json({ success: false, message: "Failed to load queue" });
  }
}

// PATCH /api/v1/appointments/:id/cancel — patient cancels a pending appointment
export async function cancelAppointment(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const appointment = await Appointment.findById(id);
    if (!appointment) {
      res.status(404).json({ success: false, message: "Appointment not found" });
      return;
    }

    if (String(appointment.patientId) !== req.user?.userId) {
      res.status(403).json({ success: false, message: "You can only cancel your own appointments" });
      return;
    }

    if (!["PENDING_PAYMENT", "CONFIRMED"].includes(appointment.status)) {
      res.status(409).json({ success: false, message: "Only pending or confirmed appointments can be cancelled" });
      return;
    }

    appointment.status = "CANCELLED";
    if (appointment.paymentStatus !== "PAID") {
      appointment.paymentStatus = "UNPAID";
    }
    await appointment.save();

    // Release the slot so other patients can book it
    await DoctorSlot.findByIdAndUpdate(appointment.slotId, { $set: { status: "OPEN" } });

    res.status(200).json({ success: true, appointment });
  } catch (err) {
    console.error("Cancel appointment error:", err);
    res.status(500).json({ success: false, message: "Failed to cancel appointment" });
  }
}

// PATCH /api/v1/appointments/:id/rate — patient rates the specialist after a completed visit
export async function rateAppointment(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { rating, review } = req.body as { rating?: unknown; review?: unknown };

    const value = typeof rating === "number" ? rating : Number(rating);
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      res.status(400).json({ success: false, message: "rating must be an integer between 1 and 5" });
      return;
    }

    if (review !== undefined && review !== null && (typeof review !== "string" || review.length > 500)) {
      res.status(400).json({ success: false, message: "review must be a string of at most 500 characters" });
      return;
    }

    const appointment = await Appointment.findById(id);
    if (!appointment) {
      res.status(404).json({ success: false, message: "Appointment not found" });
      return;
    }

    if (String(appointment.patientId) !== req.user?.userId) {
      res.status(403).json({ success: false, message: "You can only rate your own appointments" });
      return;
    }

    if (appointment.status !== "COMPLETED") {
      res.status(400).json({ success: false, message: "You can rate once the consultation is completed" });
      return;
    }

    // Re-rating simply overwrites the previous feedback for this visit
    appointment.rating = value;
    appointment.review = typeof review === "string" ? review.trim() : "";
    appointment.ratedAt = new Date();
    await appointment.save();

    // Recalculate the specialist's public aggregates from every rated visit
    const [aggregated] = await Appointment.aggregate([
      { $match: { doctorId: appointment.doctorId, rating: { $ne: null } } },
      {
        $group: {
          _id: "$doctorId",
          avgRating: { $avg: "$rating" },
          ratingCount: { $sum: 1 },
        },
      },
    ]);

    await Doctor.findByIdAndUpdate(appointment.doctorId, {
      avgRating: Math.round((aggregated?.avgRating ?? 0) * 10) / 10,
      ratingCount: aggregated?.ratingCount ?? 0,
    });

    res.status(200).json({ success: true, appointment });
  } catch (err) {
    console.error("Rate appointment error:", err);
    res.status(500).json({ success: false, message: "Failed to save rating" });
  }
}

// PATCH /api/v1/appointments/:id/progress — operator updates status, Rx, and notes
export async function updateProgress(req: Request, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { status, attended, prescription, consultationNotes } = req.body as {
      status?: "IN_PROGRESS" | "COMPLETED";
      attended?: boolean;
      prescription?: string;
      consultationNotes?: string;
    };

    const appointment = await Appointment.findById(id);
    if (!appointment) {
      res.status(404).json({ success: false, message: "Appointment not found" });
      return;
    }

    if (req.user?.role !== "ADMIN" && String(appointment.operatorId) !== req.user?.userId) {
      res.status(403).json({ success: false, message: "You can only update your own patients" });
      return;
    }

    if (status !== undefined) {
      const allowed: Record<string, string[]> = {
        CONFIRMED: ["IN_PROGRESS"],
        IN_PROGRESS: ["COMPLETED"],
      };
      const current = appointment.status;
      if (status !== current && !(allowed[current] ?? []).includes(status)) {
        res.status(409).json({
          success: false,
          message: `Cannot move appointment from ${current} to ${status}`,
        });
        return;
      }
      appointment.status = status;
    }

    if (attended !== undefined) appointment.attended = attended;
    if (prescription !== undefined) appointment.prescription = prescription;
    if (consultationNotes !== undefined) appointment.consultationNotes = consultationNotes;

    await appointment.save();
    res.status(200).json({ success: true, appointment });
  } catch (err) {
    console.error("Update progress error:", err);
    res.status(500).json({ success: false, message: "Failed to update appointment" });
  }
}