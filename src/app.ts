import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { clientOrigins } from "./config/env.js";
import { connectDB } from "./config/db.js";
import authRoutes from "./modules/auth/auth.routes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import appointmentRoutes from "./modules/appointments/appointment.routes.js";
import slotRoutes from "./modules/slots/slot.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";
import doctorRoutes from "./modules/doctors/doctor.routes.js";
import paymentRoutes from "./modules/payments/payment.routes.js";
import aiRoutes from "./modules/ai/ai.routes.js";
import supportRoutes from "./modules/support/ticket.routes.js";
import departmentRoutes from "./modules/departments/department.routes.js";
import { authenticate, authorize } from "./middleware/auth.js";

const app = express();

app.use(
  cors({
    // Function form so the allow-list is checked exactly (a string origin is
    // compared verbatim, so a trailing slash in CLIENT_URL would silently fail).
    // Requests without an Origin header (curl, server-to-server) pass through.
    origin: (origin, callback) => {
      callback(null, !origin || clientOrigins.includes(origin));
    },
    credentials: true,
  })
);
// Stripe verifies its signature against the raw bytes — this path must be
// parsed before express.json() consumes the body (its own raw() then no-ops)
app.use("/api/v1/payments/stripe/webhook", express.raw({ type: "application/json" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true })); // Required for form POSTs
app.use(cookieParser());

// Serverless (Vercel) entries import this module without running src/server.ts,
// so establish the DB connection lazily on the first request through one cached
// promise per warm container. Locally src/server.ts connects before listen(),
// so this resolves immediately via connectDB's readyState check.
let dbConnection: Promise<void> | null = null;
function ensureDB(): Promise<void> {
  if (!dbConnection) {
    dbConnection = connectDB().catch((err) => {
      dbConnection = null; // failed attempt — let the next request retry
      throw err;
    });
  }
  return dbConnection;
}
app.use((_req, _res, next) => {
  ensureDB().then(() => next(), next);
});

// Friendly banner at the deployment root (the API itself lives under /api/v1)
app.get("/", (_req, res) => {
  res.status(200).json({
    service: "medinest-server",
    status: "running",
    api: "/api/v1",
    health: "/api/v1/health",
  });
});

app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({ ok: true, service: "medinest-server" });
});

// Auth routes: email/password + Google OAuth
app.use("/api/v1/auth", authRoutes);

// Doctors: public specialist catalog (compound filter + pagination)
app.use("/api/v1/doctors", doctorRoutes);

// Departments: public category list (admin CRUD lives behind /admin below)
app.use("/api/v1/departments", departmentRoutes);

// Appointments: authenticated users (controller scopes mine/queue/cancel/progress by ownership & role)
app.use("/api/v1/appointments", authenticate, appointmentRoutes);

// Slots: public read; mutations authenticated inside the router (OPERATOR/ADMIN)
app.use("/api/v1/slots", slotRoutes);

// Payments: initiate + history authenticated; Stripe webhook verified via signature
app.use("/api/v1/payments", paymentRoutes);

// AI Health Assistant: public triage endpoint
app.use("/api/v1/ai", aiRoutes);

// Support: public ticket submission; admin triage enforced inside the router
app.use("/api/v1/support", supportRoutes);

// Admin: strictly ADMIN only
app.use("/api/v1/admin", authenticate, authorize("ADMIN"), adminRoutes);

// Analytics: OPERATOR or ADMIN
app.use("/api/v1/analytics", authenticate, authorize("OPERATOR", "ADMIN"), analyticsRoutes);

app.use(errorHandler);

export default app;
