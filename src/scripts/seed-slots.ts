import "dotenv/config";
import mongoose from "mongoose";
import { Doctor } from "../modules/doctors/doctor.model.js";
import { DoctorSlot } from "../modules/slots/slot.model.js";

// Daily consultation windows (minutes since midnight)
// 09:00-10:00, 10:15-11:15, 16:00-17:00, 17:15-18:15
const DAILY_SLOTS: Array<{ start: number; end: number }> = [
  { start: 540, end: 600 },
  { start: 615, end: 675 },
  { start: 960, end: 1020 },
  { start: 1035, end: 1095 },
];

const DAYS_AHEAD = 7;

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function seedSlots(): Promise<void> {
  await mongoose.connect(process.env.MONGODB_URI!);

  const doctors = await Doctor.find({ isVerified: true, isSuspended: false })
    .select("operatorId name clinicName fee")
    .lean();

  if (doctors.length === 0) {
    console.log("No verified doctors found — run seed-doctors.ts first.");
    await mongoose.disconnect();
    return;
  }

  const now = new Date();
  const todayStr = formatDate(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  let created = 0;
  let skipped = 0;

  for (let dayOffset = 0; dayOffset < DAYS_AHEAD; dayOffset++) {
    const d = new Date(now);
    d.setDate(now.getDate() + dayOffset);
    const dateStr = formatDate(d);

    for (const [docIndex, doc] of doctors.entries()) {
      for (const [slotIndex, window] of DAILY_SLOTS.entries()) {
        // For today, only seed slots that haven't started yet (1h buffer)
        if (dateStr === todayStr && window.start < nowMinutes + 60) {
          continue;
        }

        // Idempotent: skip if this doctor already has this exact slot
        const exists = await DoctorSlot.findOne({
          doctorId: doc._id,
          date: dateStr,
          startMinutes: window.start,
        }).select("_id");
        if (exists) {
          skipped++;
          continue;
        }

        await DoctorSlot.create({
          operatorId: doc.operatorId,
          doctorId: doc._id,
          doctorName: doc.name,
          clinicName: doc.clinicName ?? "MediNest Clinic",
          date: dateStr,
          startMinutes: window.start,
          endMinutes: window.end,
          fee: doc.fee,
          // Alternate consultation modes so both options are always bookable
          mode: (docIndex + slotIndex) % 2 === 0 ? "IN_PERSON" : "ONLINE",
          status: "OPEN",
        });
        created++;
      }
    }
  }

  const total = await DoctorSlot.countDocuments({ status: "OPEN" });
  const perDoctor = await DoctorSlot.aggregate([
    { $match: { status: "OPEN" } },
    { $group: { _id: "$doctorId", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 1 },
  ]);

  console.log(`Seeding complete: ${created} slots created, ${skipped} already existed.`);
  console.log(`Total OPEN slots in catalog: ${total}`);
  console.log(
    `Coverage: ${doctors.length} doctors x ${DAYS_AHEAD} days x ${DAILY_SLOTS.length} slots/day` +
      ` (today's past slots excluded)`
  );
  if (perDoctor[0]) console.log(`Max slots for one doctor: ${perDoctor[0].count}`);

  await mongoose.disconnect();
}

seedSlots().catch((err) => {
  console.error(err);
  process.exit(1);
});
