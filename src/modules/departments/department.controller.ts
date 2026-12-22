import type { Request, Response } from "express";
import { Doctor } from "../doctors/doctor.model.js";
import { Department, getAllDepartmentNames } from "./department.model.js";

// GET /api/v1/departments — public category list (doctor form, catalog filters, homepage cards)
export async function listDepartments(_req: Request, res: Response): Promise<void> {
  try {
    const departments = await getAllDepartmentNames();
    res.status(200).json({ success: true, departments });
  } catch (err) {
    console.error("List departments error:", err);
    res.status(500).json({ success: false, message: "Failed to load departments" });
  }
}

// GET /api/v1/admin/departments — categories with live doctor counts for the admin console
export async function listDepartmentsAdmin(_req: Request, res: Response): Promise<void> {
  try {
    await getAllDepartmentNames(); // seed on first use
    const [docs, counts] = await Promise.all([
      Department.find().sort({ _id: 1 }).select("name").lean(),
      Doctor.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$department", count: { $sum: 1 } } },
      ]),
    ]);
    const countByName = new Map(counts.map((c) => [c._id, c.count]));
    res.status(200).json({
      success: true,
      departments: docs.map((d) => ({
        _id: String(d._id),
        name: d.name,
        doctorCount: countByName.get(d.name) ?? 0,
      })),
    });
  } catch (err) {
    console.error("List departments (admin) error:", err);
    res.status(500).json({ success: false, message: "Failed to load departments" });
  }
}

// POST /api/v1/admin/departments — add a new platform category
export async function addDepartment(req: Request, res: Response): Promise<void> {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    if (name.length < 2 || name.length > 60) {
      res.status(400).json({ success: false, message: "Department name must be 2-60 characters" });
      return;
    }

    const existing = await getAllDepartmentNames();
    if (existing.some((d) => d.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({ success: false, message: `"${name}" already exists` });
      return;
    }

    const created = await Department.create({ name });
    res.status(201).json({ success: true, department: { _id: String(created._id), name: created.name } });
  } catch (err) {
    console.error("Add department error:", err);
    res.status(500).json({ success: false, message: "Failed to add department" });
  }
}

// DELETE /api/v1/admin/departments/:id — remove a category (blocked while doctors still use it)
export async function removeDepartment(req: Request, res: Response): Promise<void> {
  try {
    const doc = await Department.findById(req.params.id).select("name").lean();
    if (!doc?.name) {
      res.status(404).json({ success: false, message: "Department not found" });
      return;
    }

    const total = await Department.countDocuments();
    if (total <= 1) {
      res.status(400).json({ success: false, message: "Cannot remove the last remaining department" });
      return;
    }

    const doctorCount = await Doctor.countDocuments({ department: doc.name });
    if (doctorCount > 0) {
      res.status(409).json({
        success: false,
        message: `"${doc.name}" still has ${doctorCount} doctor${doctorCount === 1 ? "" : "s"} — reassign them first`,
      });
      return;
    }

    await Department.findByIdAndDelete(req.params.id);
    res.status(200).json({ success: true, message: `"${doc.name}" removed` });
  } catch (err) {
    console.error("Remove department error:", err);
    res.status(500).json({ success: false, message: "Failed to remove department" });
  }
}
