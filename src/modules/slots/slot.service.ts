import type { Request, Response } from "express";
import { DoctorSlot } from "./slot.model.js";
import { Doctor } from "../doctors/doctor.model.js";

export async function lockOpenSlot(slotId: string) {
  return DoctorSlot.findOneAndUpdate(
    { _id: slotId, status: "OPEN" },
    { $set: { status: "LOCKED" } },
    { new: true }
  ).lean();
}

export async function releaseSlotLock(slotId: string) {
  return DoctorSlot.findByIdAndUpdate(slotId, { $set: { status: "OPEN" } });
}

/** Local date key (YYYY-MM-DD) — matches how slot dates are stored by the seeder. */
function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(base.getDate() + days);
  return d;
}

// Default consultation windows — keep in sync with scripts/seed-slots.ts
// 09:00-10:00, 10:15-11:15, 16:00-17:00, 17:15-18:15
const DAILY_SLOTS: Array<{ start: number; end: number }> = [
  { start: 540, end: 600 },
  { start: 615, end: 675 },
  { start: 960, end: 1020 },
  { start: 1035, end: 1095 },
];

/** How far ahead availability is always kept. */
const ROLLING_DAYS = 7;
/** Never offer a window starting within this many minutes (matches seeder). */
const LEAD_MINUTES = 60;

/**
 * Extends a doctor's default schedule so the next ROLLING_DAYS days are always
 * bookable, instead of whatever window happened to exist when the seeder ran.
 *
 * Idempotent: windows that already exist are skipped, and any window that would
 * overlap a slot the specialist created by hand is left alone.
 */
async function ensureUpcomingSlots(doctorId: string): Promise<void> {
  const doctor = await Doctor.findOne({ _id: doctorId, isVerified: true, isSuspended: false })
    .select("operatorId name clinicName fee")
    .lean();
  if (!doctor) return;

  const now = new Date();
  const today = localDateKey(now);
  const lastDay = localDateKey(addDays(now, ROLLING_DAYS - 1));
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const existing = await DoctorSlot.find({ doctorId, date: { $gte: today, $lte: lastDay } })
    .select("date startMinutes endMinutes")
    .lean();

  const byDate = new Map<string, Array<{ startMinutes: number; endMinutes: number }>>();
  for (const slot of existing) {
    const list = byDate.get(slot.date) ?? [];
    list.push({ startMinutes: slot.startMinutes, endMinutes: slot.endMinutes });
    byDate.set(slot.date, list);
  }

  const toCreate: Array<Record<string, unknown>> = [];
  for (let dayOffset = 0; dayOffset < ROLLING_DAYS; dayOffset++) {
    const date = localDateKey(addDays(now, dayOffset));
    const taken = byDate.get(date) ?? [];

    for (const [slotIndex, slotWindow] of DAILY_SLOTS.entries()) {
      // Today: skip windows starting sooner than the booking lead time
      if (date === today && slotWindow.start < nowMinutes + LEAD_MINUTES) continue;
      // Already exists, or collides with a slot the specialist created
      if (taken.some((t) => slotWindow.start < t.endMinutes && t.startMinutes < slotWindow.end)) continue;

      toCreate.push({
        operatorId: doctor.operatorId,
        doctorId: doctor._id,
        doctorName: doctor.name,
        clinicName: doctor.clinicName,
        date,
        startMinutes: slotWindow.start,
        endMinutes: slotWindow.end,
        fee: doctor.fee,
        // Flip the mode each day so both consultation types stay bookable
        mode: (dayOffset + slotIndex) % 2 === 0 ? "IN_PERSON" : "ONLINE",
        status: "OPEN",
      });
    }
  }

  if (toCreate.length > 0) {
    await DoctorSlot.insertMany(toCreate, { ordered: false });
  }
}

export async function listSlots(query: {
  doctorId?: string | undefined;
  operatorId?: string | undefined;
  date?: string | undefined;
  status?: string | undefined;
}) {
  const filter: Record<string, unknown> = {};
  if (query.doctorId) filter.doctorId = query.doctorId;
  if (query.operatorId) filter.operatorId = query.operatorId;
  if (query.date) filter.date = query.date;
  if (query.status) filter.status = query.status;

  // Keep availability topped up to a rolling 7 days before serving the list.
  // A failure here must never break the listing itself.
  if (query.doctorId) {
    try {
      await ensureUpcomingSlots(query.doctorId);
    } catch (err) {
      console.error("Slot roll-forward error:", err);
    }
  }

  // Availability is always relative to "now": never surface an earlier date,
  // and never a slot today whose start time has already passed.
  const now = new Date();
  const today = localDateKey(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  filter.$and = [
    { date: { $gte: today } },
    { $or: [{ date: { $gt: today } }, { startMinutes: { $gt: nowMinutes } }] },
  ];

  return DoctorSlot.find(filter).sort({ date: 1, startMinutes: 1 }).lean();
}

export async function listMySlots(operatorId: string) {
  return DoctorSlot.find({ operatorId }).sort({ date: 1, startMinutes: 1 }).lean();
}

async function findOperatorDoctor(operatorId: string) {
  return Doctor.findOne({ operatorId }).select("_id name clinicName");
}

async function hasOverlappingSlot(
  operatorId: string,
  date: string,
  startMinutes: number,
  endMinutes: number,
  excludeSlotId?: string
): Promise<boolean> {
  const filter: Record<string, unknown> = {
    operatorId,
    date,
    startMinutes: { $lt: endMinutes },
    endMinutes: { $gt: startMinutes },
    status: { $ne: "BOOKED" },
  };
  if (excludeSlotId) filter._id = { $ne: excludeSlotId };
  const count = await DoctorSlot.countDocuments(filter);
  return count > 0;
}

// POST /api/v1/slots — create a consultation slot (doctor identity injected from session)
export async function createSlot(req: Request, res: Response): Promise<void> {
  try {
    const operatorId = req.user?.userId;
    const { date, startMinutes, endMinutes, fee, mode } = req.body as {
      date?: string;
      startMinutes?: number;
      endMinutes?: number;
      fee?: number;
      mode?: "ONLINE" | "IN_PERSON";
    };

    if (!operatorId || !date || startMinutes === undefined || endMinutes === undefined || fee === undefined) {
      res.status(400).json({ success: false, message: "date, startMinutes, endMinutes, and fee are required" });
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ success: false, message: "date must be YYYY-MM-DD" });
      return;
    }

    if (startMinutes < 0 || endMinutes > 1440 || endMinutes <= startMinutes) {
      res.status(400).json({ success: false, message: "Invalid start/end time range" });
      return;
    }

    if (fee < 0) {
      res.status(400).json({ success: false, message: "fee must be non-negative" });
      return;
    }

    const doctor = await findOperatorDoctor(operatorId);
    if (!doctor) {
      res.status(403).json({
        success: false,
        message: "No doctor profile linked to this operator account",
      });
      return;
    }

    // Prevent overlapping slot creation at the same time (Challenge 2)
    if (await hasOverlappingSlot(operatorId, date, startMinutes, endMinutes)) {
      res.status(409).json({
        success: false,
        message: "A slot already exists for part of this time window",
      });
      return;
    }

    const slot = await DoctorSlot.create({
      operatorId,
      doctorId: doctor._id,
      doctorName: doctor.name,
      clinicName: doctor.clinicName,
      date,
      startMinutes,
      endMinutes,
      fee,
      mode: mode === "IN_PERSON" ? "IN_PERSON" : "ONLINE",
      status: "OPEN",
    });

    res.status(201).json({ success: true, slot });
  } catch (err) {
    console.error("Create slot error:", err);
    res.status(500).json({ success: false, message: "Failed to create slot" });
  }
}

// PATCH /api/v1/slots/:id — edit an existing slot
export async function updateSlot(req: Request, res: Response): Promise<void> {
  try {
    const operatorId = req.user?.userId;
    const id = String(req.params.id ?? "");
    const { date, startMinutes, endMinutes, fee, mode, status } = req.body as {
      date?: string;
      startMinutes?: number;
      endMinutes?: number;
      fee?: number;
      mode?: "ONLINE" | "IN_PERSON";
      status?: "OPEN" | "LOCKED" | "BOOKED";
    };

    const slot = await DoctorSlot.findById(id);
    if (!slot) {
      res.status(404).json({ success: false, message: "Slot not found" });
      return;
    }

    // OPERATOR can only edit own slots; ADMIN can edit any
    if (req.user?.role !== "ADMIN" && String(slot.operatorId) !== operatorId) {
      res.status(403).json({ success: false, message: "You can only edit your own slots" });
      return;
    }

    const nextDate = date ?? slot.date;
    const nextStart = startMinutes ?? slot.startMinutes;
    const nextEnd = endMinutes ?? slot.endMinutes;

    if (nextEnd <= nextStart) {
      res.status(400).json({ success: false, message: "end time must be after start time" });
      return;
    }

    if (slot.status === "BOOKED") {
      res.status(409).json({ success: false, message: "Booked slots cannot be edited" });
      return;
    }

    if (
      await hasOverlappingSlot(String(slot.operatorId), nextDate, nextStart, nextEnd, id)
    ) {
      res.status(409).json({ success: false, message: "Edit would overlap another slot" });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (date !== undefined) updates.date = nextDate;
    if (startMinutes !== undefined) updates.startMinutes = nextStart;
    if (endMinutes !== undefined) updates.endMinutes = nextEnd;
    if (fee !== undefined) updates.fee = fee;
    if (mode !== undefined) updates.mode = mode;
    if (status !== undefined && status !== "BOOKED") updates.status = status;

    const updated = await DoctorSlot.findByIdAndUpdate(id, { $set: updates }, { new: true }).lean();
    res.status(200).json({ success: true, slot: updated });
  } catch (err) {
    console.error("Update slot error:", err);
    res.status(500).json({ success: false, message: "Failed to update slot" });
  }
}

// DELETE /api/v1/slots/:id — remove a slot
export async function deleteSlot(req: Request, res: Response): Promise<void> {
  try {
    const id = String(req.params.id ?? "");
    const operatorId = req.user?.userId;

    const slot = await DoctorSlot.findById(id);
    if (!slot) {
      res.status(404).json({ success: false, message: "Slot not found" });
      return;
    }

    if (req.user?.role !== "ADMIN" && String(slot.operatorId) !== operatorId) {
      res.status(403).json({ success: false, message: "You can only delete your own slots" });
      return;
    }

    if (slot.status === "BOOKED") {
      res.status(409).json({ success: false, message: "Booked slots cannot be deleted" });
      return;
    }

    await DoctorSlot.findByIdAndDelete(id);
    res.status(200).json({ success: true, message: "Slot deleted" });
  } catch (err) {
    console.error("Delete slot error:", err);
    res.status(500).json({ success: false, message: "Failed to delete slot" });
  }
}
