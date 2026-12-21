import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.js";
import { createTicket, listTickets, updateTicket } from "./ticket.controller.js";

const router = Router();

// Public: contact page submission
router.post("/tickets", createTicket);

// Admin: triage queue (auth enforced inside the router)
router.get("/tickets", authenticate, authorize("ADMIN"), listTickets);
router.patch("/tickets/:id", authenticate, authorize("ADMIN"), updateTicket);

export default router;
