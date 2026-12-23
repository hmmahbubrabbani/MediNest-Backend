import type { Request, Response } from "express";
import Stripe from "stripe";
import { env, primaryClientOrigin } from "../../config/env.js";
import { Appointment } from "../appointments/appointment.model.js";
import { DoctorSlot } from "../slots/slot.model.js";
import { User } from "../auth/user.model.js";
import { PaymentTransaction } from "./payment.model.js";

function getStripe(): Stripe | null {
  if (!env.STRIPE_SECRET_KEY || env.STRIPE_SECRET_KEY.startsWith("sk_test_your_")) return null;
  return new Stripe(env.STRIPE_SECRET_KEY);
}

function stripeConfigured(): boolean {
  return getStripe() !== null;
}

async function releaseAppointmentHold(appointmentId: string): Promise<void> {
  const appointment = await Appointment.findById(appointmentId);
  if (appointment && appointment.status === "PENDING_PAYMENT") {
    await DoctorSlot.findByIdAndUpdate(appointment.slotId, { $set: { status: "OPEN" } });
  }
}

// POST /api/v1/payments/stripe/create-session — create a Stripe Checkout session
export async function createStripeSession(req: Request, res: Response): Promise<void> {
  try {
    const stripe = getStripe();
    if (!stripe) {
      res.status(503).json({
        success: false,
        message: "Stripe is not configured. Set STRIPE_SECRET_KEY in .env.",
      });
      return;
    }

    const { appointmentId } = req.body as { appointmentId?: string };
    const patientId = req.user?.userId;

    if (!appointmentId || !patientId) {
      res.status(400).json({ success: false, message: "appointmentId is required" });
      return;
    }

    const appointment = await Appointment.findById(appointmentId);
    if (!appointment) {
      res.status(404).json({ success: false, message: "Appointment not found" });
      return;
    }
    if (String(appointment.patientId) !== patientId) {
      res.status(403).json({ success: false, message: "You can only pay for your own appointments" });
      return;
    }
    if (appointment.paymentStatus === "PAID") {
      res.status(409).json({ success: false, message: "Appointment is already paid" });
      return;
    }

    const patient = await User.findById(patientId).select("name email");
    const serverUrl = env.SERVER_URL ?? `http://localhost:${env.PORT}`;

    // Record a pending transaction before creating the session
    const tranId = `MS-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    await PaymentTransaction.findOneAndUpdate(
      { appointmentId: appointment._id, status: { $in: ["UNPAID", "FAILED", "CANCELLED"] } },
      {
        $set: {
          patientId,
          tranId,
          gateway: "STRIPE",
          amount: appointment.fee,
          currency: "BDT",
          status: "UNPAID",
          patientName: patient?.name ?? "Patient",
          doctorName: appointment.doctorName,
        },
      },
      { upsert: true, new: true }
    );

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ...(patient?.email ? { customer_email: patient.email } : {}),
      line_items: [
        {
          price_data: {
            currency: "bdt",
            product_data: {
              name: `Consultation with ${appointment.doctorName}`,
              description: `${appointment.department} • ${appointment.date} • ${appointment.mode === "ONLINE" ? "Online" : "In-Person"}`,
            },
            unit_amount: Math.round(appointment.fee * 100), // Stripe uses smallest currency unit (poisha)
          },
          quantity: 1,
        },
      ],
      metadata: {
        appointmentId: String(appointment._id),
        patientId,
        tranId,
      },
      success_url: `${primaryClientOrigin}/payment/success?session_id={CHECKOUT_SESSION_ID}&tran_id=${tranId}`,
      cancel_url: `${primaryClientOrigin}/payment/cancel?tran_id=${tranId}`,
    });

    // Store the Stripe session ID on the transaction
    await PaymentTransaction.findOneAndUpdate(
      { tranId },
      { $set: { stripeSessionId: session.id } }
    );

    res.status(200).json({ success: true, paymentUrl: session.url, tranId, sessionId: session.id });
  } catch (err) {
    console.error("Stripe session error:", err);
    res.status(500).json({ success: false, message: "Failed to create payment session" });
  }
}

// GET /api/v1/payments/stripe/verify — verify payment after redirect from Stripe
export async function verifyStripePayment(req: Request, res: Response): Promise<void> {
  try {
    const stripe = getStripe();
    if (!stripe) {
      res.status(503).json({ success: false, message: "Stripe not configured" });
      return;
    }

    const { session_id, tran_id } = req.query as { session_id?: string; tran_id?: string };

    if (!session_id && !tran_id) {
      res.status(400).json({ success: false, message: "session_id or tran_id is required" });
      return;
    }

    // Retrieve the Stripe session
    let sessionId = session_id;
    if (!sessionId && tran_id) {
      const payment = await PaymentTransaction.findOne({ tranId: tran_id });
      sessionId = payment?.stripeSessionId;
    }

    if (!sessionId) {
      res.status(404).json({ success: false, message: "Payment session not found" });
      return;
    }

    const session = await stripe.checkout.sessions.retrieve(sessionId);

    if (session.payment_status === "paid") {
      const metadata = session.metadata ?? {};
      const finalTranId = metadata.tranId ?? tran_id ?? "";

      // Confirm the payment
      const payment = await PaymentTransaction.findOneAndUpdate(
        { tranId: finalTranId },
        { $set: { status: "PAID", stripePaymentIntentId: session.payment_intent as string } },
        { new: true }
      );

      if (payment) {
        await Appointment.findByIdAndUpdate(payment.appointmentId, {
          $set: { status: "CONFIRMED", paymentStatus: "PAID", tranId: finalTranId },
        });
        const appointment = await Appointment.findById(payment.appointmentId).select("slotId");
        if (appointment) {
          await DoctorSlot.findByIdAndUpdate(appointment.slotId, { $set: { status: "BOOKED" } });
        }
      }

      res.status(200).json({ success: true, status: "paid", tranId: finalTranId });
    } else {
      res.status(200).json({ success: true, status: "pending", tranId: tran_id ?? "" });
    }
  } catch (err) {
    console.error("Stripe verify error:", err);
    res.status(500).json({ success: false, message: "Failed to verify payment" });
  }
}

// POST /api/v1/payments/stripe/webhook — Stripe webhook handler
export async function stripeWebhook(req: Request, res: Response): Promise<void> {
  const stripe = getStripe();
  if (!stripe || !env.STRIPE_WEBHOOK_SECRET) {
    res.status(503).json({ success: false, message: "Stripe webhook not configured" });
    return;
  }

  let event: Stripe.Event;
  try {
    const signature = req.headers["stripe-signature"] as string;
    // Note: webhook requires raw body — mounted with express.raw() in routes
    event = stripe.webhooks.constructEvent(req.body, signature, env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Webhook signature verification failed:", err);
    res.status(400).json({ success: false, message: "Invalid webhook signature" });
    return;
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const metadata = session.metadata ?? {};
      const tranId = metadata.tranId;

      if (tranId && session.payment_status === "paid") {
        const payment = await PaymentTransaction.findOneAndUpdate(
          { tranId },
          { $set: { status: "PAID", stripePaymentIntentId: session.payment_intent as string } },
          { new: true }
        );

        if (payment) {
          await Appointment.findByIdAndUpdate(payment.appointmentId, {
            $set: { status: "CONFIRMED", paymentStatus: "PAID", tranId },
          });
          const appointment = await Appointment.findById(payment.appointmentId).select("slotId");
          if (appointment) {
            await DoctorSlot.findByIdAndUpdate(appointment.slotId, { $set: { status: "BOOKED" } });
          }
        }
      }
    }

    res.status(200).json({ received: true });
  } catch (err) {
    console.error("Webhook processing error:", err);
    res.status(500).json({ success: false, message: "Webhook processing failed" });
  }
}

// GET /api/v1/payments/mine — patient payment history
export async function getMyPayments(req: Request, res: Response): Promise<void> {
  try {
    const patientId = req.user?.userId;
    if (!patientId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }
    const payments = await PaymentTransaction.find({ patientId })
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({ success: true, payments });
  } catch (err) {
    console.error("Get payments error:", err);
    res.status(500).json({ success: false, message: "Failed to load payment history" });
  }
}
