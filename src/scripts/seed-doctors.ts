import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { User } from "../modules/auth/user.model.js";
import { Doctor } from "../modules/doctors/doctor.model.js";

interface SeedSpecialist {
  name: string;
  email: string;
  department: string;
  specialization: string;
  licenseNumber: string;
  city: string;
  clinicName: string;
  experienceYears: number;
  fee: number;
  rating: number;
  reviewCount: number;
}

const SPECIALISTS: SeedSpecialist[] = [
  // Cardiology
  { name: "Dr. Tanvir Hasan", email: "spec01@medinest.local", department: "Cardiology", specialization: "Interventional Cardiology", licenseNumber: "BMDC-C-10241", city: "Dhaka", clinicName: "Evercare Heart Center", experienceYears: 15, fee: 1500, rating: 4.9, reviewCount: 312 },
  { name: "Dr. Nusrat Jahan", email: "spec02@medinest.local", department: "Cardiology", specialization: "Non-Invasive Cardiology", licenseNumber: "BMDC-C-10388", city: "Chattogram", clinicName: "Parkview Cardiac Clinic", experienceYears: 9, fee: 1100, rating: 4.7, reviewCount: 184 },
  { name: "Dr. Kamrul Islam", email: "spec03@medinest.local", department: "Cardiology", specialization: "Heart Failure & Cardiomyopathy", licenseNumber: "BMDC-C-10452", city: "Dhaka", clinicName: "Labaid Cardiac Hospital", experienceYears: 21, fee: 1800, rating: 4.8, reviewCount: 426 },

  // Neurology
  { name: "Dr. Farhana Akter", email: "spec04@medinest.local", department: "Neurology", specialization: "Stroke & Cerebrovascular Disease", licenseNumber: "BMDC-N-20117", city: "Dhaka", clinicName: "National Institute of Neurosciences", experienceYears: 13, fee: 1400, rating: 4.9, reviewCount: 267 },
  { name: "Dr. Rafiqul Karim", email: "spec05@medinest.local", department: "Neurology", specialization: "Epilepsy & Seizure Disorders", licenseNumber: "BMDC-N-20233", city: "Sylhet", clinicName: "Sylhet Neuro Care Center", experienceYears: 8, fee: 1000, rating: 4.6, reviewCount: 143 },
  { name: "Dr. Shahnaz Rahman", email: "spec06@medinest.local", department: "Neurology", specialization: "Movement Disorders", licenseNumber: "BMDC-N-20309", city: "Dhaka", clinicName: "Dhaka Neuroscience Institute", experienceYears: 17, fee: 1600, rating: 4.8, reviewCount: 351 },

  // Pediatrics
  { name: "Dr. Mahmudul Haque", email: "spec07@medinest.local", department: "Pediatrics", specialization: "Newborn & Neonatal Care", licenseNumber: "BMDC-P-30144", city: "Chattogram", clinicName: "Chattogram Shishu Hospital", experienceYears: 11, fee: 900, rating: 4.9, reviewCount: 488 },
  { name: "Dr. Sabina Yeasmin", email: "spec08@medinest.local", department: "Pediatrics", specialization: "Pediatric Allergy & Immunology", licenseNumber: "BMDC-P-30261", city: "Dhaka", clinicName: "Bangladesh Children's Hospital", experienceYears: 7, fee: 850, rating: 4.7, reviewCount: 219 },
  { name: "Dr. Arif Chowdhury", email: "spec09@medinest.local", department: "Pediatrics", specialization: "Pediatric Neurology", licenseNumber: "BMDC-P-30318", city: "Rajshahi", clinicName: "Rajshahi Shishu O Bigyan", experienceYears: 14, fee: 1200, rating: 4.8, reviewCount: 276 },

  // Dermatology
  { name: "Dr. Tahmina Begum", email: "spec10@medinest.local", department: "Dermatology", specialization: "Clinical Dermatology", licenseNumber: "BMDC-D-40177", city: "Dhaka", clinicName: "Skin & Care Dermatology", experienceYears: 10, fee: 1000, rating: 4.8, reviewCount: 334 },
  { name: "Dr. Sadman Kabir", email: "spec11@medinest.local", department: "Dermatology", specialization: "Cosmetic Dermatology", licenseNumber: "BMDC-D-40245", city: "Dhaka", clinicName: "Glow Aesthetic Clinic", experienceYears: 6, fee: 1300, rating: 4.6, reviewCount: 158 },
  { name: "Dr. Rusmin Ara", email: "spec12@medinest.local", department: "Dermatology", specialization: "Pediatric Dermatology", licenseNumber: "BMDC-D-40390", city: "Khulna", clinicName: "Khulna Skin Institute", experienceYears: 12, fee: 950, rating: 4.7, reviewCount: 201 },

  // Orthopedics
  { name: "Dr. Zahirul Islam", email: "spec13@medinest.local", department: "Orthopedics", specialization: "Joint Replacement Surgery", licenseNumber: "BMDC-O-50126", city: "Dhaka", clinicName: "Ortho & Spine Hospital", experienceYears: 18, fee: 1700, rating: 4.9, reviewCount: 389 },
  { name: "Dr. Laila Farooq", email: "spec14@medinest.local", department: "Orthopedics", specialization: "Sports Medicine", licenseNumber: "BMDC-O-50233", city: "Chattogram", clinicName: "Active Life Sports Clinic", experienceYears: 8, fee: 1150, rating: 4.7, reviewCount: 172 },
  { name: "Dr. Nurul Amin", email: "spec15@medinest.local", department: "Orthopedics", specialization: "Spine Surgery", licenseNumber: "BMDC-O-50381", city: "Sylhet", clinicName: "Sylhet Orthopedic Center", experienceYears: 15, fee: 1550, rating: 4.8, reviewCount: 298 },

  // General Medicine
  { name: "Dr. Kamal Uddin", email: "spec16@medinest.local", department: "General Medicine", specialization: "Internal Medicine", licenseNumber: "BMDC-G-60114", city: "Dhaka", clinicName: "City General Hospital", experienceYears: 23, fee: 800, rating: 4.9, reviewCount: 542 },
  { name: "Dr. Nasrin Chowdhury", email: "spec17@medinest.local", department: "General Medicine", specialization: "Family Medicine", licenseNumber: "BMDC-G-60227", city: "Rajshahi", clinicName: "Rajshahi Family Health Center", experienceYears: 9, fee: 700, rating: 4.6, reviewCount: 245 },
  { name: "Dr. Jahangir Alam", email: "spec18@medinest.local", department: "General Medicine", specialization: "Diabetology & Endocrinology", licenseNumber: "BMDC-G-60342", city: "Khulna", clinicName: "Metabolic Care Clinic", experienceYears: 16, fee: 1250, rating: 4.8, reviewCount: 317 },
  { name: "Dr. Shirin Akhter", email: "spec19@medinest.local", department: "General Medicine", specialization: "Geriatric Medicine", licenseNumber: "BMDC-G-60458", city: "Dhaka", clinicName: "Evercare Hospital Dhaka", experienceYears: 12, fee: 1050, rating: 4.7, reviewCount: 193 },

  // Extra specialists across departments (total = 25)
  { name: "Dr. Imran Hossain", email: "spec20@medinest.local", department: "Cardiology", specialization: "Pediatric Cardiology", licenseNumber: "BMDC-C-10519", city: "Sylhet", clinicName: "Sylhet Heart Foundation", experienceYears: 7, fee: 1250, rating: 4.6, reviewCount: 121 },
  { name: "Dr. Anika Sultana", email: "spec21@medinest.local", department: "Neurology", specialization: "Headache & Migraine Clinic", licenseNumber: "BMDC-N-20476", city: "Chattogram", clinicName: "Chattogram Migraine Center", experienceYears: 6, fee: 950, rating: 4.7, reviewCount: 167 },
  { name: "Dr. Rezaul Karim", email: "spec22@medinest.local", department: "Pediatrics", specialization: "Pediatric Pulmonology", licenseNumber: "BMDC-P-30495", city: "Dhaka", clinicName: "Shishu Kallyan Foundation", experienceYears: 19, fee: 1350, rating: 4.9, reviewCount: 402 },
  { name: "Dr. Farzana Rahman", email: "spec23@medinest.local", department: "Dermatology", specialization: "Trichology & Hair Disorders", licenseNumber: "BMDC-D-40463", city: "Chattogram", clinicName: "Hair & Skin Wellness Hub", experienceYears: 11, fee: 1100, rating: 4.8, reviewCount: 256 },
  { name: "Dr. Waliul Islam", email: "spec24@medinest.local", department: "Orthopedics", specialization: "Pediatric Orthopedics", licenseNumber: "BMDC-O-50497", city: "Rajshahi", clinicName: "Rajshahi Child Bone Clinic", experienceYears: 13, fee: 1200, rating: 4.7, reviewCount: 188 },
  { name: "Dr. Momena Khatun", email: "spec25@medinest.local", department: "General Medicine", specialization: "Women's Health & Wellness", licenseNumber: "BMDC-G-60571", city: "Khulna", clinicName: "Khulna Community Health Clinic", experienceYears: 10, fee: 900, rating: 4.8, reviewCount: 229 },
];

const OPERATOR_PASSWORD = "DoctorPass123";

async function seedDoctors(): Promise<void> {
  await mongoose.connect(process.env.MONGODB_URI!);
  const hashed = await bcrypt.hash(OPERATOR_PASSWORD, 10);

  let createdUsers = 0;
  let createdDoctors = 0;
  let skipped = 0;

  for (const spec of SPECIALISTS) {
    // Idempotent: skip if this doctor already exists
    const existingDoctor = await Doctor.findOne({ licenseNumber: spec.licenseNumber });
    if (existingDoctor) {
      skipped++;
      continue;
    }

    // Each specialist owns an OPERATOR account (their login)
    let operator = await User.findOne({ email: spec.email });
    if (!operator) {
      operator = await User.create({
        name: spec.name,
        email: spec.email,
        password: hashed,
        role: "OPERATOR",
      });
      createdUsers++;
    }

    await Doctor.create({
      operatorId: operator._id,
      name: spec.name,
      department: spec.department,
      specialization: spec.specialization,
      licenseNumber: spec.licenseNumber,
      city: spec.city,
      clinicName: spec.clinicName,
      experienceYears: spec.experienceYears,
      fee: spec.fee,
      rating: spec.rating,
      reviewCount: spec.reviewCount,
      avatarUrl: "",
      licenseDocumentUrl: "",
      verificationStatus: "APPROVED",
      isVerified: true,
      isSuspended: false,
    });
    createdDoctors++;
  }

  const total = await Doctor.countDocuments();
  console.log(`Seeding complete: ${createdDoctors} doctors created, ${createdUsers} operator accounts, ${skipped} already existed.`);
  console.log(`Total doctors in catalog: ${total}`);
  console.log(`Operator logins: spec01@medinest.local ... spec25@medinest.local / ${OPERATOR_PASSWORD}`);

  await mongoose.disconnect();
}

seedDoctors().catch((err) => {
  console.error(err);
  process.exit(1);
});
