import { lockOpenSlot, releaseSlotLock } from "../slots/index.js";
import { getDoctorSummaryById } from "../doctors/index.js";
import { getUserNameById } from "../auth/index.js";
import { Appointment } from "./appointment.model.js";

export async function bookSlotForPatient(input: {
  patientId: string;
  slotId: string;
  symptoms?: string;
}) {
  const lockedSlot = await lockOpenSlot(input.slotId);
  if (!lockedSlot) {
    throw Object.assign(new Error("Selected slot is no longer open"), { statusCode: 409 });
  }

  const now = new Date();
  const conflict = await Appointment.findOne({
    operatorId: lockedSlot.operatorId,
    date: lockedSlot.date,
    startMinutes: { $lt: lockedSlot.endMinutes },
    endMinutes: { $gt: lockedSlot.startMinutes },
    $or: [
      { status: { $in: ["CONFIRMED", "IN_PROGRESS"] } },
      { status: "PENDING_PAYMENT", holdExpiresAt: { $gt: now } },
    ],
  }).lean();

  if (conflict) {
    await releaseSlotLock(String(lockedSlot._id));
    throw Object.assign(
      new Error("Time slot collision: doctor already has an active booking."),
      { statusCode: 409 }
    );
  }

  const [doctor, patientName] = await Promise.all([
    getDoctorSummaryById(String(lockedSlot.doctorId)),
    getUserNameById(input.patientId),
  ]);

  try {
    return await Appointment.create({
      patientId: input.patientId,
      operatorId: lockedSlot.operatorId,
      doctorId: lockedSlot.doctorId,
      slotId: lockedSlot._id,
      doctorName: doctor?.name ?? lockedSlot.doctorName,
      patientName: patientName ?? "Patient",
      department: doctor?.department ?? "General Medicine",
      date: lockedSlot.date,
      appointmentDate: new Date(`${lockedSlot.date}T00:00:00.000Z`),
      startMinutes: lockedSlot.startMinutes,
      endMinutes: lockedSlot.endMinutes,
      fee: lockedSlot.fee,
      mode: lockedSlot.mode,
      status: "PENDING_PAYMENT",
      paymentStatus: "UNPAID",
      symptoms: input.symptoms ?? "",
      holdExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });
  } catch (err) {
    await releaseSlotLock(String(lockedSlot._id));
    throw err;
  }
}