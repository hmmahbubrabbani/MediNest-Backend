import "dotenv/config";
import Stripe from "stripe";

const key = process.env.STRIPE_SECRET_KEY;
if (!key) {
  console.log("❌ STRIPE_SECRET_KEY missing from .env");
  process.exit(1);
}
if (key.startsWith("sk_test_your_")) {
  console.log("❌ STRIPE_SECRET_KEY is still a placeholder");
  process.exit(1);
}

console.log(`Key type: ${key.startsWith("sk_test_") ? "TEST" : key.startsWith("sk_live_") ? "LIVE" : "UNKNOWN"}`);
console.log(`Key prefix: ${key.slice(0, 12)}...`);

const stripe = new Stripe(key);

try {
  const balance = await stripe.balance.retrieve();
  console.log(`✅ Stripe API reachable`);
  console.log(`   Available balance: ${balance.available.map((b) => `${b.amount} ${b.currency}`).join(", ") || "0"}`);

  // Try creating a test checkout session to verify full flow
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price_data: {
          currency: "bdt",
          product_data: { name: "Connectivity Test" },
          unit_amount: 10000,
        },
        quantity: 1,
      },
    ],
    success_url: "http://localhost:3000/payment/success?session_id={CHECKOUT_SESSION_ID}",
    cancel_url: "http://localhost:3000/payment/cancel",
  });
  console.log(`✅ Checkout session created successfully`);
  console.log(`   Session ID: ${session.id}`);
  console.log(`   URL: ${session.url?.slice(0, 60)}...`);
} catch (err) {
  console.log(`❌ Stripe API error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
