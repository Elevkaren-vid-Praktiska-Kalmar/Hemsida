// One Cloudflare Worker serves the static website and its API.
// Static files are handled by Workers Static Assets. /api is forwarded to
// one Durable Object, which owns the Mongoose connection to MongoDB Atlas.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { DurableObject } from "cloudflare:workers";
import { handleAsNodeRequest } from "cloudflare:node";

const require = createRequire(import.meta.url);
const createApp = require("./app.js");
const isApiRequest = require("./utils/is-api-request.js");
const API_PORT = 8787;

export class MongoDBConnection extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);

    const app = createApp({ withSite: false });
    const server = createServer(app);

    // This is an internal Workers routing port, not a public network port.
    server.listen(API_PORT);
  }

  fetch(request) {
    return handleAsNodeRequest(API_PORT, request);
  }
}

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;

    // Keep every existing same-origin /api endpoint unchanged.
    if (isApiRequest(pathname)) {
      const id = env.MONGODB_CONNECTION.idFromName("elevkaren-api");
      const api = env.MONGODB_CONNECTION.get(id);
      return api.fetch(request);
    }

    // Non-API requests fall back to the static asset collection.
    return env.ASSETS.fetch(request);
  },
};
