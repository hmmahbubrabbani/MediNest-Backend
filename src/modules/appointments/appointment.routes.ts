import { Router } from "express";
import { authenticate } from "../../middleware/auth.js";
import { createAppointment, listMyAppointments, listQueue, cancelAppointment, updateProgress } from "./appointment.controller.js";

const router = Router();

// All appointment routes require authentication (mounted behind authenticate in app.ts)
router.post("/", authenticate, createAppointment);
router.get("/mine", authenticate, listMyAppointments);
router.get("/queue", authenticate, listQueue);
router.patch("/:id/cancel", authenticate, cancelAppointment);
router.patch("/:id/progress", authenticate, updateProgress);

export default router;
