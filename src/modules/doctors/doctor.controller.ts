import type { Request, Response } from "express";
import mongoose from "mongoose";
import { Doctor } from "./doctor.model.js";
import { User } from "../auth/user.model.js";
import { getAllDepartmentNames } from "../departments/department.model.js";

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function listDoctors(req: Request, res: Response): Promise<void> {
  const {
    q,
    department,
    city,
    minFee,
    maxFee,
    sort = "rating",
    page = "1",
    limit = "9",
  } = req.query as Record<string, string | undefined>;

  const pageNum = Math.max(1, Number.parseInt(page || "1", 10) || 1);
  const limitNum = Math.min(50, Math.max(1, Number.parseInt(limit || "9", 10) || 9));
  const skip = (pageNum - 1) * limitNum;

  const filter: Record<string, unknown> = {
    isVerified: true,
    isSuspended: false,
  };

  if (department && department.trim()) {
    filter.department = new RegExp(`^${escapeRegex(department.trim())}$`, "i");
  }

  if (city && city.trim()) {
    filter.city = new RegExp(escapeRegex(city.trim()), "i");
  }

  if (minFee || maxFee) {
    const feeFilter: Record<string, number> = {};
    if (minFee && !Number.isNaN(Number(minFee))) feeFilter.$gte = Number(minFee);
    if (maxFee && !Number.isNaN(Number(maxFee))) feeFilter.$lte = Number(maxFee);
    if (Object.keys(feeFilter).length > 0) filter.fee = feeFilter;
  }

  if (q && q.trim()) {
    const term = new RegExp(escapeRegex(q.trim()), "i");
    filter.$or = [
      { name: term },
      { specialization: term },
      { department: term },
      { clinicName: term },
    ];
  }

  const sortMap: Record<string, Record<string, 1 | -1>> = {
    rating: { rating: -1, reviewCount: -1 },
    fee_asc: { fee: 1, rating: -1 },
    fee_desc: { fee: -1, rating: -1 },
    experience: { experienceYears: -1, rating: -1 },
  };
  const sortStage = sortMap[sort] ?? sortMap.rating;

  const [doctors, totalCount] = await Promise.all([
    Doctor.find(filter).sort(sortStage).skip(skip).limit(limitNum).lean(),
    Doctor.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    doctors,
    page: pageNum,
    limit: limitNum,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / limitNum)),
  });
}

// GET /api/v1/doctors/cities — distinct cities for the catalog dropdown (verified, active only)
export async function listCities(_req: Request, res: Response): Promise<void> {
  try {
    const cities = await Doctor.distinct("city", { isVerified: true, isSuspended: false });
    res.status(200).json({ cities: cities.filter((c) => typeof c === "string" && c.trim()).sort() });
  } catch (err) {
    console.error("List cities error:", err);
    res.status(500).json({ success: false, message: "Failed to load cities" });
  }
}

// GET /api/v1/doctors/:id — single specialist profile
export async function getDoctorById(req: Request, res: Response): Promise<void> {
  try {
    const doctor = await Doctor.findById(req.params.id).lean();
    if (!doctor) {
      res.status(404).json({ success: false, message: "Doctor not found" });
      return;
    }
    res.status(200).json({ success: true, doctor });
  } catch (err) {
    console.error("Get doctor error:", err);
    res.status(500).json({ success: false, message: "Failed to load doctor profile" });
  }
}

// GET /api/v1/doctors/mine — the signed-in operator's own listing (null until created)
export async function getMyProfile(req: Request, res: Response): Promise<void> {
  try {
    const doctor = await Doctor.findOne({ operatorId: req.user!.userId }).lean();
    res.status(200).json({ success: true, doctor: doctor ?? null });
  } catch (err) {
    console.error("Get my profile error:", err);
    res.status(500).json({ success: false, message: "Failed to load your doctor profile" });
  }
}

// POST /api/v1/doctors/profile — operator creates their own listing (pending admin approval)
export async function createMyProfile(req: Request, res: Response): Promise<void> {
  try {
    const operatorId = req.user!.userId;
    const { name, department, specialization, licenseNumber, city, clinicName, experienceYears, fee, licenseDocumentUrl } =
      req.body as {
        name?: string;
        department?: string;
        specialization?: string;
        licenseNumber?: string;
        city?: string;
        clinicName?: string;
        experienceYears?: number;
        fee?: number;
        licenseDocumentUrl?: string;
      };

    // Optional link to the submitted license/certificate so admins can inspect it
    const documentUrl = typeof licenseDocumentUrl === "string" ? licenseDocumentUrl.trim() : "";
    if (documentUrl && !/^https?:\/\/\S+$/.test(documentUrl)) {
      res.status(400).json({ success: false, message: "licenseDocumentUrl must be a valid http(s) URL" });
      return;
    }

    const required = { name, department, specialization, licenseNumber, city, clinicName };
    const missing = Object.entries(required)
      .filter(([, v]) => typeof v !== "string" || !v.trim())
      .map(([k]) => k);
    if (missing.length > 0) {
      res.status(400).json({ success: false, message: `Missing required fields: ${missing.join(", ")}` });
      return;
    }

    // Categories are managed at runtime by admins — validate against the live list
    const activeDepartments = await getAllDepartmentNames();
    const trimmedDepartment = department!.trim();
    if (!activeDepartments.some((d) => d.toLowerCase() === trimmedDepartment.toLowerCase())) {
      res.status(400).json({
        success: false,
        message: `department must be one of: ${activeDepartments.join(", ")}`,
      });
      return;
    }

    if (typeof fee !== "number" || fee < 0) {
      res.status(400).json({ success: false, message: "fee must be a non-negative number" });
      return;
    }

    const existing = await Doctor.findOne({ operatorId }).select("_id");
    if (existing) {
      res.status(409).json({ success: false, message: "You already have a doctor profile" });
      return;
    }

    const duplicateLicense = await Doctor.findOne({ licenseNumber: licenseNumber!.trim() }).select("_id");
    if (duplicateLicense) {
      res.status(409).json({ success: false, message: "This license number is already registered" });
      return;
    }

    const doctor = await Doctor.create({
      operatorId,
      name: name!.trim(),
      department: trimmedDepartment,
      specialization: specialization!.trim(),
      licenseNumber: licenseNumber!.trim(),
      city: city!.trim(),
      clinicName: clinicName!.trim(),
      experienceYears: typeof experienceYears === "number" && experienceYears >= 0 ? experienceYears : 0,
      fee,
      rating: 0,
      reviewCount: 0,
      avatarUrl: "",
      licenseDocumentUrl: documentUrl,
      // Hidden from the public catalog until an admin approves it
      verificationStatus: "PENDING",
      isVerified: false,
      isSuspended: false,
    });

    res.status(201).json({ success: true, doctor });
  } catch (err) {
    console.error("Create profile error:", err);
    res.status(500).json({ success: false, message: "Failed to create doctor profile" });
  }
}

// GET /api/v1/doctors/wishlist — the signed-in patient's saved specialists
export async function getMyWishlist(req: Request, res: Response): Promise<void> {
  try {
    const user = await User.findById(req.user!.userId).select("wishlist").lean();
    const ids = ((user?.wishlist ?? []) as unknown[]).map((id) => String(id));

    if (ids.length === 0) {
      res.status(200).json({ success: true, doctorIds: [], doctors: [] });
      return;
    }

    // Only surface listings that are still live in the public catalog
    const doctors = await Doctor.find({ _id: { $in: ids }, isVerified: true, isSuspended: false }).lean();
    const order = new Map(ids.map((id, index) => [id, index]));
    doctors.sort((a, b) => (order.get(String(a._id)) ?? 0) - (order.get(String(b._id)) ?? 0));

    res.status(200).json({ success: true, doctorIds: ids, doctors });
  } catch (err) {
    console.error("Get wishlist error:", err);
    res.status(500).json({ success: false, message: "Failed to load saved specialists" });
  }
}

// POST /api/v1/doctors/:id/wishlist — bookmark / unbookmark a specialist
export async function toggleWishlist(req: Request, res: Response): Promise<void> {
  try {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!id || !mongoose.isValidObjectId(id)) {
      res.status(400).json({ success: false, message: "Invalid specialist id" });
      return;
    }

    const doctor = await Doctor.findById(id).select("_id").lean();
    if (!doctor) {
      res.status(404).json({ success: false, message: "Specialist not found" });
      return;
    }

    const user = await User.findById(req.user!.userId).select("wishlist").lean();
    const alreadySaved = (user?.wishlist ?? []).some((entry) => String(entry) === id);

    await User.findByIdAndUpdate(
      req.user!.userId,
      alreadySaved
        ? { $pull: { wishlist: new mongoose.Types.ObjectId(id) } }
        : { $addToSet: { wishlist: new mongoose.Types.ObjectId(id) } }
    );

    res.status(200).json({ success: true, saved: !alreadySaved });
  } catch (err) {
    console.error("Toggle wishlist error:", err);
    res.status(500).json({ success: false, message: "Could not update wishlist" });
  }
}