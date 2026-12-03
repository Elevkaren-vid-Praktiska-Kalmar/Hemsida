// One Cloudflare Worker serves the static website and its API.
// Static files are handled by Workers Static Assets. /api is forwarded to
// one Durable Object, which owns the Mongoose connection to MongoDB Atlas.
import { createServer } from "node:http";
import { DurableObject } from "cloudflare:workers";
import { handleAsNodeRequest } from "cloudflare:node";
import createApp from "./app.js";
import isApiRequest from "./utils/is-api-request.js";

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
    // Express compression and the Workers Node HTTP bridge can disagree about
    // response encoding. Ask Express for identity so JSON reaches Fetch intact;
    // Cloudflare can apply edge compression when returning the response.
    const headers = new Headers(request.headers);
    headers.set("accept-encoding", "identity");
    const nodeRequest = new Request(request, { headers });
    return handleAsNodeRequest(API_PORT, nodeRequest);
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
