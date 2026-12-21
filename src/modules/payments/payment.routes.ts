import { Router, raw } from "express";
import { authenticate } from "../../middleware/auth.js";
import {
  createStripeSession,
  verifyStripePayment,
  stripeWebhook,
  getMyPayments,
} from "./payment.controller.js";

const router = Router();

// Stripe webhook — needs raw body for signature verification (mounted before express.json in app.ts)
// In app.ts, we mount this with express.raw() middleware
router.post("/stripe/webhook", raw({ type: "application/json" }), stripeWebhook);

// Create a Stripe Checkout session for an appointment (authenticated patient)
router.post("/stripe/create-session", authenticate, createStripeSession);

// Verify payment after redirect from Stripe Checkout
router.get("/stripe/verify", verifyStripePayment);

// Patient payment history
router.get("/mine", authenticate, getMyPayments);

export default router;
