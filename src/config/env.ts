import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

// One or more comma-separated browser origins, e.g.
// "https://medinest-frontend.vercel.app,http://localhost:3000"
const origins = z
  .string()
  .min(1)
  .refine(
    (value) =>
      value.split(",").every((entry) => {
        const origin = entry.trim();
        if (!origin) return false;
        try {
          new URL(origin);
          return true;
        } catch {
          return false;
        }
      }),
    {
      message:
        "must be one or more comma-separated absolute URLs, e.g. https://your-frontend.vercel.app",
    }
  );

const envSchema = z.object({
  PORT: z.string().default("5000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  CLIENT_URL: origins,
  SERVER_URL: z.string().url().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  SSL_STORE_ID: z.string().optional(),
  SSL_STORE_PASS: z.string().optional(),
  SSL_IS_LIVE: z.string().default("false"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_AI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
});

export const env = envSchema.parse(process.env);

/**
 * Normalised CORS allow-list parsed from CLIENT_URL (trailing slashes stripped).
 * A malformed value fails fast here — with a message that names the variable —
 * instead of silently matching nothing and surfacing as an opaque CORS error.
 */
export const clientOrigins: string[] = env.CLIENT_URL.split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

/** Origin used for absolute redirects (Stripe success/cancel, OAuth callbacks). */
export const primaryClientOrigin = clientOrigins[0] ?? "http://localhost:3000";