import type { Request, Response } from "express";
import { SupportTicket } from "./ticket.model.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_STATUSES = ["OPEN", "IN_PROGRESS", "RESOLVED"] as const;

// POST /api/v1/support/tickets — public contact form (no session required)
export async function createTicket(req: Request, res: Response): Promise<void> {
  try {
    const { name, email, subject, message } = req.body as {
      name?: string;
      email?: string;
      subject?: string;
      message?: string;
    };

    if (!name?.trim() || !subject?.trim() || !message?.trim()) {
      res.status(400).json({ success: false, message: "name, subject, and message are required" });
      return;
    }
    if (!email?.trim() || !EMAIL_RE.test(email.trim())) {
      res.status(400).json({ success: false, message: "A valid email is required" });
      return;
    }

    const ticket = await SupportTicket.create({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      subject: subject.trim(),
      message: message.trim(),
    });

    res.status(201).json({ success: true, ticket });
  } catch (err) {
    console.error("Create ticket error:", err);
    res.status(500).json({ success: false, message: "Failed to submit support ticket" });
  }
}

// GET /api/v1/support/tickets — ADMIN: full triage queue, newest first
export async function listTickets(_req: Request, res: Response): Promise<void> {
  try {
    const tickets = await SupportTicket.find().sort({ createdAt: -1 }).lean();
    res.status(200).json({ success: true, tickets });
  } catch (err) {
    console.error("List tickets error:", err);
    res.status(500).json({ success: false, message: "Failed to load support tickets" });
  }
}

// PATCH /api/v1/support/tickets/:id — ADMIN: advance ticket status
export async function updateTicket(req: Request, res: Response): Promise<void> {
  try {
    const { status } = req.body as { status?: string };
    if (!status || !(VALID_STATUSES as readonly string[]).includes(status)) {
      res.status(400).json({
        success: false,
        message: `status must be one of: ${VALID_STATUSES.join(", ")}`,
      });
      return;
    }

    const ticket = await SupportTicket.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { new: true }
    );
    if (!ticket) {
      res.status(404).json({ success: false, message: "Ticket not found" });
      return;
    }

    res.status(200).json({ success: true, ticket });
  } catch (err) {
    console.error("Update ticket error:", err);
    res.status(500).json({ success: false, message: "Failed to update ticket" });
  }
}
