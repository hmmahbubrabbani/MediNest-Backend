import { Router } from "express";
import {
  listAllDoctors,
  reviewDoctor,
  listAllUsers,
  updateUser,
  listTransactions,
} from "./admin.controller.js";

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

export default router;
