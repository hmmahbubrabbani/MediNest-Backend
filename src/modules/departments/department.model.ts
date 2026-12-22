import mongoose, { Schema, type Document } from "mongoose";

export interface IDepartment extends Document {
  name: string;
}

const departmentSchema = new Schema<IDepartment>(
  {
    name: { type: String, required: true, trim: true, unique: true, maxlength: 60 },
  },
  { timestamps: true }
);

export const Department = mongoose.model<IDepartment>("Department", departmentSchema);

// The curated categories the platform ships with. Seeded lazily on first read so a
// fresh database behaves exactly as it did before this collection existed, while
// still letting admins add or remove categories at runtime.
export const DEFAULT_DEPARTMENTS = [
  "Cardiology",
  "Neurology",
  "Pediatrics",
  "Dermatology",
  "Orthopedics",
  "General Medicine",
];

/** Every category name in display order. Seeds the defaults on an empty collection. */
export async function getAllDepartmentNames(): Promise<string[]> {
  let docs = await Department.find().sort({ _id: 1 }).select("name").lean();
  if (docs.length === 0) {
    await Department.insertMany(DEFAULT_DEPARTMENTS.map((name) => ({ name })));
    docs = await Department.find().sort({ _id: 1 }).select("name").lean();
  }
  return docs.map((d) => d.name).filter((name): name is string => Boolean(name));
}
