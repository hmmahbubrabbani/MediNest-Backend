import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import authRoutes from "./modules/auth/auth.routes.js";
const app = express();


app.use("/api/v1/auth", authRoutes);
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true })); // Required for SSLCommerz callback POSTs
app.use(cookieParser());

app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({ ok: true, service: "medinest-server" });
});

// Mount feature routers here: /auth, /doctors, /slots, /appointments, /payments, /analytics, /ai

app.use(errorHandler);

export default app; 