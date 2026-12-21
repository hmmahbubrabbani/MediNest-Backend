import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { User } from "../modules/auth/user.model.js";
import { Doctor } from "../modules/doctors/doctor.model.js";

interface SeedAccount {
  name: string;
  email: string;
  password: string;
  role: "ADMIN" | "OPERATOR" | "USER";
}

const ACCOUNTS: SeedAccount[] = [
  { name: "MediNest Admin", email: "admin@medinest.local", password: "AdminPass123", role: "ADMIN" },
  { name: "Dr. Ayesha Rahman", email: "doctor@medinest.local", password: "DoctorPass123", role: "OPERATOR" },
  { name: "Rahim Uddin", email: "patient@medinest.local", password: "PatientPass123", role: "USER" },
];

async function ensureUser(account: SeedAccount): Promise<string> {
  const hashed = await bcrypt.hash(account.password, 10);
  const existing = await User.findOne({ email: account.email });
  if (existing) {
    existing.role = account.role;
    existing.isSuspended = false;
    await existing.save();
    console.log(`Updated ${account.role}: ${account.email} / ${account.password}`);
    return String(existing._id);
  }
  const user = await User.create({
    name: account.name,
    email: account.email,
    password: hashed,
    role: account.role,
  });
  console.log(`Created ${account.role}: ${account.email} / ${account.password}`);
  return String(user._id);
}

async function ensureDoctorProfile(operatorId: string): Promise<void> {
  const existing = await Doctor.findOne({ operatorId });
  if (existing) {
    console.log(`Doctor profile already exists for ${existing.name}`);
    return;
  }
  await Doctor.create({
    operatorId,
    name: "Dr. Ayesha Rahman",
    department: "Cardiology",
    specialization: "Interventional Cardiology",
    licenseNumber: "BMDC-A-10234",
    city: "Dhaka",
    clinicName: "MediNest Heart Center",
    experienceYears: 12,
    fee: 1200,
    rating: 4.9,
    reviewCount: 128,
    verificationStatus: "APPROVED",
    isVerified: true,
    isSuspended: false,
  });
  console.log("Created verified Doctor profile: Dr. Ayesha Rahman (Cardiology)");
}

async function seedAll(): Promise<void> {
  await mongoose.connect(process.env.MONGODB_URI!);

  let operatorId = "";
  for (const account of ACCOUNTS) {
    const id = await ensureUser(account);
    if (account.role === "OPERATOR") operatorId = id;
  }
  if (operatorId) await ensureDoctorProfile(operatorId);

  await mongoose.disconnect();
  console.log("Seeding complete.");
}

seedAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
