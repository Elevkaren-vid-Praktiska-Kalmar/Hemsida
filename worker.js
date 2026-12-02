// Cloudflare Worker entry point for the existing Express API.
// The Worker handles only /api/*; the Pages project continues to serve static files.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { httpServerHandler } from "cloudflare:node";

const require = createRequire(import.meta.url);
const createApp = require("./app.js");
const app = createApp({ withSite: false });
const server = createServer(app);
const handleRequest = httpServerHandler(server);

const REQUIRED_SECRETS = ["MONGODB_URI", "JWT_SECRET"];

export default {
  async fetch(request, env, ctx) {
    // Existing Express modules read configuration from process.env.
    // Cloudflare bindings are copied into the request isolate before Express runs.
    for (const key of [
      "MONGODB_URI",
      "JWT_SECRET",
      "ADMIN_EMAIL",
      "ADMIN_NAME",
      "ADMIN_PASSWORD",
      "COOKIE_SECURE",
    ]) {
      if (env[key] !== undefined) process.env[key] = env[key];
    }

    const missing = REQUIRED_SECRETS.filter((key) => !process.env[key]);
    if (missing.length) {
      return Response.json(
        { error: `Servern saknar miljövariabeln ${missing.join(", ")}.` },
        { status: 503 }
      );
    }

    return handleRequest(request, env, ctx);
  },
};
