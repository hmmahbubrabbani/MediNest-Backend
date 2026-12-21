import { Router } from "express";
import { triage } from "./ai.controller.js";

const router = Router();

// Public triage endpoint for the AI Health Assistant chat
router.post("/triage", triage);

export default router;
