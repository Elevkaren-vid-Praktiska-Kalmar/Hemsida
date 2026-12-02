// Cloudflare Worker entry point for the existing Express API.
// Cloudflare routes only /api/* here; Pages continues serving the static website.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { httpServerHandler } from "cloudflare:node";

const require = createRequire(import.meta.url);
const createApp = require("./app.js");
const app = createApp({ withSite: false });
const server = createServer(app);

// Cloudflare adapts the Node.js HTTP server to the Workers request lifecycle.
export default httpServerHandler(server);
