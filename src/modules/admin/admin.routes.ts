import { Router } from "express";
import {
  listAllDoctors,
  reviewDoctor,
  listAllUsers,
  updateUser,
  listTransactions,
  listAllAppointments,
} from "./admin.controller.js";
import {
  listDepartmentsAdmin,
  addDepartment,
  removeDepartment,
} from "../departments/department.controller.js";

const router = Router();

// All routes here are mounted behind authenticate + authorize("ADMIN") in app.ts

// Doctor verification & management
router.get("/doctors", listAllDoctors);
router.patch("/doctors/:id/review", reviewDoctor);

// User role management
router.get("/users", listAllUsers);
router.patch("/users/:id", updateUser);

// Payment transaction audit
router.get("/transactions", listTransactions);

// Platform-wide booking oversight
router.get("/appointments", listAllAppointments);

// Category/department management
router.get("/departments", listDepartmentsAdmin);
router.post("/departments", addDepartment);
router.delete("/departments/:id", removeDepartment);

export default router;
