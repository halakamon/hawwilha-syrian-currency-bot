import type { D1DatabaseLike } from "./storage/database";

// Bindings and secrets available to the Cloudflare Worker.
// Secrets are set with `wrangler secret put`; DB is the D1 binding declared in wrangler.toml.
export interface Env {
  BOT_TOKEN?: string;
  WEBHOOK_SECRET?: string;
  LIRASCOPE_API_KEY?: string; // optional: gives the bot its own (not shared) LiraScope rate limit
  LIRASCOPE_API_SECRET?: string;
  DB?: D1DatabaseLike;
}