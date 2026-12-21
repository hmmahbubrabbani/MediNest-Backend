import app from "./app.js";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";

async function start(): Promise<void> {
  await connectDB();

  app.listen(Number(env.PORT), () => {
    console.log(`MediNest API running on http://localhost:${env.PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start MediNest server:", err);
  process.exit(1);
});
