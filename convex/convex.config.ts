import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declared so a push fails fast when one is missing, and so `env` is typed.
// Set them with `npx convex env set NAME value` (see .env.example).
const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    N8N_WEBHOOK_URL: v.string(),
    CONVEX_TO_N8N_SECRET: v.string(),
    N8N_TO_CONVEX_SECRET: v.string(),
  },
});

export default app;
