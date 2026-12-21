import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import {
  listDoctors,
  listCities,
  getDoctorById,
  getMyProfile,
  createMyProfile,
} from "./doctor.controller.js";

const router = Router();

// Public catalog: compound filtering, sorting, and pagination (Challenge 4)
router.get("/", listDoctors);

// Distinct city list for the catalog's city dropdown (must precede /:id)
router.get("/cities", listCities);

// Authenticated operator: own listing (must precede /:id)
router.get("/mine", authenticate, authorize("OPERATOR", "ADMIN"), getMyProfile);
router.post("/profile", authenticate, authorize("OPERATOR"), createMyProfile);

router.get("/:id", getDoctorById);

export default router;
