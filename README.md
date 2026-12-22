# MediNest — Backend

> REST API for **MediNest**, an online doctor-appointment platform for Bangladesh.

Express + MongoDB service that powers the MediNest frontend: JWT/cookie authentication, doctor catalog and scheduling, appointment lifecycle with Stripe payments, role-based analytics for operators and administrators, an admin verification queue with platform-wide booking oversight and admin-managed departments, and an AI triage endpoint.

## Live Deployment

| | URL |
|---|---|
| **Backend (Render)** | <!-- TODO: fill in after deploying --> `https://YOUR-RENDER-SERVICE.onrender.com` |
| **Frontend (Vercel)** | <!-- TODO: fill in after deploying --> `https://YOUR-VERCEL-APP.vercel.app` |

> ⚠️ **TODO:** replace the placeholders above after deploying, and set `CLIENT_URL` in Render to the **exact** frontend origin (no trailing slash) — CORS and cookie auth both depend on it.

## Test Credentials

Run `npm run seed` first (see below), then log in at the live site or `http://localhost:3000`.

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
| `CLIENT_URL` | ✅ | Allowed CORS origin — must equal the deployed frontend URL |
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
| **Appointments** | `POST /appointments`, `GET /appointments/mine`, `GET /appointments/queue`, `PATCH /appointments/:id/cancel`, `PATCH /appointments/:id/progress`, `PATCH /appointments/:id/rating` |
| **Departments** | `GET /departments` (public category list, seeds defaults on first use) |
| **Payments** | `POST /payments/stripe/create-session`, `GET /payments/stripe/verify`, `POST /payments/stripe/webhook` |
| **Analytics** | `GET /analytics/operator`, `GET /analytics/admin` |
| **Admin** | `GET /admin/doctors`, `PATCH /admin/doctors/:id/review`, `GET /admin/users`, `PATCH /admin/users/:id`, `GET /admin/transactions`, `GET /admin/appointments`, `GET /admin/departments`, `POST /admin/departments`, `DELETE /admin/departments/:id` |
| **AI** | `POST /ai/triage` |
| **Support** | support/contact routes under `/support` |

Auth uses an HTTP-only cookie carrying a JWT (`credentials: true` on both CORS and `fetch`), so sessions survive page refreshes; role guards are applied per route (`USER` / `OPERATOR` / `ADMIN`).

## Deployment (Render)

1. **New Web Service** → point at this repository.
2. **Build command:** `npm run build` · **Start command:** `npm start` (compiles to `dist/server.js`).
3. Add every required env var from the table above; set `CLIENT_URL` to the deployed Vercel URL exactly.
4. Stripe webhook: point `POST /api/v1/payments/stripe/webhook` at your Render URL and set `STRIPE_WEBHOOK_SECRET`.

## Tech Stack

Node.js · Express 5 · MongoDB + Mongoose · TypeScript (ESM) · JSON Web Tokens + bcryptjs · Zod env validation · Stripe · Google Gemini · Google Sign-In
