// Cloudflare Worker entry point for the existing Express API.
// Pages serves the static website; this Worker forwards /api/* to one Durable Object.
// The Durable Object keeps the Mongoose connection alive between requests.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { DurableObject } from "cloudflare:workers";
import { handleAsNodeRequest } from "cloudflare:node";

const require = createRequire(import.meta.url);
const createApp = require("./app.js");
const API_PORT = 8787;

export class MongoDBConnection extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);

    const app = createApp({ withSite: false });
    const server = createServer(app);

    // In Workers this is an internal routing port, not a public network port.
    server.listen(API_PORT);
  }

  fetch(request) {
    return handleAsNodeRequest(API_PORT, request);
  }
}

export default {
  async fetch(request, env) {
    const id = env.MONGODB_CONNECTION.idFromName("elevkaren-api");
    const api = env.MONGODB_CONNECTION.get(id);
    return api.fetch(request);
  },
};
