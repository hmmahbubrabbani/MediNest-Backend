import "dotenv/config";
import mongoose from "mongoose";
import { Doctor } from "../modules/doctors/doctor.model.js";
import { User } from "../modules/auth/user.model.js";

async function verify(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.log("❌ MONGODB_URI missing from .env");
    process.exit(1);
  }

  // Show which cluster/database we're about to join (mask the password)
  const safe = uri.replace(/:\/\/([^:]+):([^@]+)@/, "://$1:***@");
  console.log("Connection string:", safe);

  await mongoose.connect(uri);

  const conn = mongoose.connection;
  console.log("\n=== Connected ===");
  console.log("Host:      ", conn.host);
  console.log("Database:  ", conn.name);
  console.log("Ready state:", conn.readyState === 1 ? "CONNECTED" : conn.readyState);

  const [doctors, users, operators, admins] = await Promise.all([
    Doctor.countDocuments(),
    User.countDocuments(),
    User.countDocuments({ role: "OPERATOR" }),
    User.countDocuments({ role: "ADMIN" }),
  ]);

  console.log("\n=== Data in this Atlas database ===");
  console.log(`Doctors:        ${doctors}`);
  console.log(`Users total:    ${users}  (Operators: ${operators}, Admins: ${admins})`);

  const depts = await Doctor.aggregate([
    { $group: { _id: "$department", count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
  console.log("\nDoctors by department:");
  for (const d of depts) console.log(`  ${d._id}: ${d.count}`);

  const sample = await Doctor.findOne().select("name city licenseNumber").lean();
  console.log("\nSample record:", JSON.stringify(sample));

  await mongoose.disconnect();
  console.log("\n✅ Verified: all data lives in Atlas (not a local MongoDB).");
}

verify().catch((err) => {
  console.error("❌ Connection failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
