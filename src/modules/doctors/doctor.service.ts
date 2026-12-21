import { Doctor } from "./doctor.model.js";

export async function getDoctorSummaryById(doctorId: string) {
  return Doctor.findById(doctorId)
    .select("_id name department clinicName fee isVerified isSuspended")
    .lean();
}