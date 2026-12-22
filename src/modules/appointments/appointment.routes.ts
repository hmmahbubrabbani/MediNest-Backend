import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import { createAppointment, listMyAppointments, listQueue, cancelAppointment, updateProgress, rateAppointment } from "./appointment.controller.js";

const router = Router();

// All appointment routes require authentication (mounted behind authenticate in app.ts)
router.post("/", authenticate, createAppointment);
router.get("/mine", authenticate, listMyAppointments);
router.get("/queue", authenticate, listQueue);
router.patch("/:id/cancel", authenticate, cancelAppointment);
router.patch("/:id/progress", authenticate, updateProgress);
// Rating is patients-only: /rate is the canonical path, /rating kept for existing callers
router.patch("/:id/rate", authenticate, authorize("USER"), rateAppointment);
router.patch("/:id/rating", authenticate, authorize("USER"), rateAppointment);

export default router;
