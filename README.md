# MediNest — Backend

> REST API for **MediNest**, an online doctor-appointment platform for Bangladesh.

Express + MongoDB service that powers the MediNest frontend: JWT/cookie authentication, doctor catalog and scheduling, appointment lifecycle with Stripe payments, role-based analytics for operators and administrators, an admin verification queue with platform-wide booking oversight and admin-managed departments, and an AI triage endpoint.

## Key Features

- **Auth & access control** — email/password register + login (bcrypt, JWT in an HTTP-only cookie), Google Sign-In, `GET/PATCH /auth/me`, logout, and per-route role guards (`USER` / `OPERATOR` / `ADMIN`)
- **Doctor catalog** — public specialist search with compound filters (department, city, fee range, free-text) plus pagination and a city list endpoint
- **Scheduling** — public rolling 7-day slot grid that only exposes slots from *now* onward; operators build a weekly schedule and generate per-day slots
- **Appointments** — book, list mine, view the practice queue, cancel / start / complete, and one-way patient rating; every query is scoped by ownership and role
- **Payments** — Stripe checkout session creation, verification endpoint, and a webhook that receives the raw body *before* `express.json()` so signature verification works on Vercel
- **Admin console** — doctor verification queue (approve/reject with a locked decided state), user management, transaction audit, all-bookings oversight, and department CRUD (add/remove blocked while doctors still belong to a category)
- **Analytics** — separate operator (own practice) and admin (platform-wide) rollups across doctors, departments and payments
- **AI triage + support** — `POST /ai/triage` powered by Google Gemini (degrades gracefully when no key is set) and public support ticket submission with admin triage
- **Serverless-ready** — one exported Express app with a lazily-opened, cached MongoDB connection per warm Vercel function instance; Zod-validated environment and a central error handler
- **CORS locked** to the configured frontend origin(s) with `credentials: true`

## Live Deployment

| | URL |
|---|---|
| **Backend API (Vercel)** | `https://medi-nest-backend.vercel.app/api/v1` |
| **API health check** | `https://medi-nest-backend.vercel.app/api/v1/health` → `{"ok":true,"service":"medinest-server"}` |
| **Frontend (Vercel)** | `https://medinest-frontend.vercel.app` |

Two environment variables tie the pair together — keep them in sync or login breaks with a CORS error:

| Project | Variable | Value |
|---|---|---|
| Backend | `CLIENT_URL` | `https://medinest-frontend.vercel.app` (the exact origin; **no trailing slash**, comma-separate extra origins) |
| Frontend | `NEXT_PUBLIC_API_URL` | `https://medi-nest-backend.vercel.app/api/v1` (no trailing slash) |

## Test Credentials

Sign in at the live site or `http://localhost:3000` — all three accounts already exist in the **production** database, so they work against the deployed API as-is. Against a fresh local database, run `npm run seed` first (see Local Setup below).

| Role | Email | Password |
|---|---|---|
| **Admin** | `admin@medinest.local` | `AdminPass123` |
| **Doctor / Operator** | `doctor@medinest.local` | `DoctorPass123` |
| **Patient** | `patient@medinest.local` | `PatientPass123` |

Seeded specialists get operator logins `spec01@medinest.local` … `spec25@medinest.local`, password `DoctorPass123`.

## Local Setup

**Prerequisites:** Node.js 20+ and a MongoDB connection string (local or [MongoDB Atlas](https://www.mongodb.com/atlas)).

```bash
# 1. Clone and install
git clone https://github.com/hmmahbubrabbani/MediNest-Backend.git
cd MediNest-Backend
npm install

# 2. Configure environment
copy .env.example .env          # Windows;  cp .env.example .env  on macOS/Linux
# then edit .env (see table below)

# 3. Seed test data (accounts, 25 specialists, 7-day slots)
npm run seed
npx tsx src/scripts/seed-doctors.ts
npx tsx src/scripts/seed-slots.ts

# 4. Run
npm run dev                     # http://localhost:5000
```

### Environment variables (`.env`)

Defined and validated with Zod in `src/config/env.ts`; the process refuses to start with missing or invalid values. **No secret has a hardcoded fallback.**

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | ✅ | MongoDB connection string — never commit the real value |
| `JWT_SECRET` | ✅ | Signing secret for access tokens (min. 16 characters) |
| `CLIENT_URL` | ✅ | Allowed CORS origin — must equal the deployed frontend URL (comma-separate extra origins if needed) |
| `PORT` | optional (5000) | HTTP port |
| `NODE_ENV` | optional | `development` \| `test` \| `production` |
| `SERVER_URL` | optional | Public API base URL (used in payment callbacks) |
| `STRIPE_SECRET_KEY` | for payments | Stripe `sk_test_…`/`sk_live_…` key |
| `STRIPE_WEBHOOK_SECRET` | for payments | Stripe webhook signing secret |
| `SSL_STORE_ID` / `SSL_STORE_PASS` / `SSL_IS_LIVE` | optional | SSLCommerz credentials (reserved; Stripe is the implemented gateway) |
| `GEMINI_API_KEY` | optional | Google Gemini key for the AI triage endpoint |
| `GEMINI_AI_MODEL` | optional (default `gemini-3.5-flash-lite`) | Gemini model name |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | optional | Google Sign-In |

`.env` is gitignored — only `.env.example` is committed.

### Scripts

| Command | Description |
|---|---|
| `npm run dev` | Dev server with hot reload (`tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server (`node dist/server.js`) |
| `npm run seed` | Seed admin / operator / patient accounts |
| `npx tsx src/scripts/seed-doctors.ts` | Seed 25 specialists with operator logins |
| `npx tsx src/scripts/seed-slots.ts` | Seed the initial 7-day slot grid |

## API Overview

Base path: `/api/v1`

| Area | Endpoints |
|---|---|
| **Auth** | `POST /auth/register`, `POST /auth/login`, `POST /auth/google`, `GET /auth/me`, `PATCH /auth/me`, `POST /auth/logout` |
| **Doctors** | `GET /doctors`, `GET /doctors/cities`, `GET /doctors/mine`, `POST /doctors/profile`, `PATCH /doctors/profile` |
| **Slots** | `GET /slots?doctorId=…` (public, from now + rolling 7 days), `GET /slots/mine`, `POST /slots`, `POST /slots/generate` |
| **Appointments** | `POST /appointments`, `GET /appointments/mine`, `GET /appointments/queue`, `PATCH /appointments/:id/cancel`, `PATCH /appointments/:id/progress`, `PATCH /appointments/:id/rate` (alias `/rating`) |
| **Departments** | `GET /departments` (public category list, seeds defaults on first use) |
| **Payments** | `POST /payments/stripe/create-session`, `GET /payments/stripe/verify`, `POST /payments/stripe/webhook` |
| **Analytics** | `GET /analytics/operator`, `GET /analytics/admin` |
| **Admin** | `GET /admin/doctors`, `PATCH /admin/doctors/:id/review`, `GET /admin/users`, `PATCH /admin/users/:id`, `GET /admin/transactions`, `GET /admin/appointments`, `GET /admin/departments`, `POST /admin/departments`, `DELETE /admin/departments/:id` |
| **AI** | `POST /ai/triage` |
| **Support** | support/contact routes under `/support` |

Auth uses an HTTP-only cookie carrying a JWT (`credentials: true` on both CORS and `fetch`), so sessions survive page refreshes; role guards are applied per route (`USER` / `OPERATOR` / `ADMIN`).

## Deployment (Vercel)

The API runs as a single [Vercel Function](https://vercel.com/docs/frameworks/backend/express). The committed `vercel.json` builds that function from `src/app.ts` (whose default export is the Express app) and routes **every** request to it — no extra entry file and no framework detection involved. `src/app.ts` opens MongoDB lazily on the first request through `ensureDB()` (one cached connection per warm function instance), so the app works whether Vercel imports the module with or without `src/server.ts`'s `listen()`.

### Steps

1. **Prerequisites**
   - This repo pushed to GitHub.
   - **MongoDB Atlas → Network Access:** allow `0.0.0.0/0` (or Vercel's current egress IPs). Vercel does not connect from your machine's IP, so a personal-IP allowlist will make every request fail.
   - A [Vercel](https://vercel.com) account (Hobby plan is enough).

2. **Import the project** — [vercel.com/new](https://vercel.com/new) → import this repository → keep Root Directory `.` → **Deploy** (the committed `vercel.json` wires the function and routing automatically).

3. **Set environment variables** — Project → *Settings → Environment Variables* (set them for **Production** and **Preview**):

   | Variable | Value |
   |---|---|
   | `MONGODB_URI` | Atlas connection string |
   | `JWT_SECRET` | same value as local `.env` (min. 16 characters) |
   | `CLIENT_URL` | exact frontend origin, e.g. `https://medinest-frontend.vercel.app` — **no trailing slash**; comma-separate additional origins if you need more than one |
   | `NODE_ENV` | `production` — required in Vercel (see note below) |
   | `GEMINI_API_KEY` | optional — AI triage endpoint |
   | `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | optional — Stripe payments |
   | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | optional — Google Sign-In |

   `NODE_ENV` must be `production`: that is what flips auth cookies to `Secure; SameSite=None`, which is required for login to work cross-site (frontend and API on different `*.vercel.app` domains). Vercel sets it by default, but this project pins it explicitly — never override it with `development`.

   Env vars are **baked into the function at build time**, so after changing one you must redeploy for it to take effect.

   > **When every request 500s with no CORS headers:** `src/config/env.ts` validates the environment with Zod at import time, so a malformed value (e.g. `CLIENT_URL` missing its `https://`) crashes the whole function before Express ever runs — the browser then reports it as `No 'Access-Control-Allow-Origin' header`. Diagnose with `vercel logs https://<your-app>.vercel.app`.

4. **Verify the deployment** — open `https://<your-app>.vercel.app/api/v1/health` and expect `{"ok":true,"service":"medinest-server"}`. That response also proves the function reached MongoDB from Vercel. Then log in through the deployed frontend.

5. **Point the frontend at it** — in the frontend's Vercel project set `NEXT_PUBLIC_API_URL=https://<your-app>.vercel.app/api/v1` (full base path, **no trailing slash**) and redeploy. Local development is unchanged: `npm run dev` still reads `.env` and serves `http://localhost:5000`.

> **Stripe webhook:** if payments are enabled, the endpoint `POST /api/v1/payments/stripe/webhook` receives the raw body before `express.json()` parses it, so signature verification works on Vercel too.

## Tech Stack

Node.js · Express 5 · MongoDB + Mongoose · TypeScript (ESM) · JSON Web Tokens + bcryptjs · Zod env validation · Stripe · Google Gemini · Google Sign-In
