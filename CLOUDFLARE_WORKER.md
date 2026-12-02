# Cloudflare API Worker

The static website stays on Cloudflare Pages. This Worker handles the existing same-origin
`/api/*` endpoints, so the browser-side API URLs and cookie-based login do not need to change.

The Worker forwards API requests to one Durable Object. The Express application and Mongoose
connection run there, allowing the MongoDB connection to be reused between requests.

## Configure Worker variables and secrets

These values must be added to the **Worker** named `praktiska-elevkaren-api`.
Variables entered in the Cloudflare Pages project are separate and do not automatically
transfer to this Worker.

Set these as Worker secrets:

- `MONGODB_URI`
- `JWT_SECRET`
- `ADMIN_PASSWORD`

Set these as non-secret Worker variables:

- `ADMIN_EMAIL`
- `ADMIN_NAME`
- `COOKIE_SECURE` = `true`

Do not commit secret values to Git or send them in chat.

## MongoDB Atlas

Keep the existing Atlas cluster and database. The Worker needs network access to the
cluster, and the database user in the connection string needs read/write access to the
application database. Use the narrowest Atlas Network Access rule supported by the
outbound networking available to your Cloudflare account. Do not expose the database
with a broad access rule longer than necessary.

## Deploy a test version first

Use Node.js 20.19 or newer. From the repository root:

```sh
npm install
npx wrangler login
npx wrangler secret put MONGODB_URI
npx wrangler secret put JWT_SECRET
npx wrangler secret put ADMIN_PASSWORD
npx wrangler deploy --config wrangler.jsonc
```

Add the three non-secret variables in the Cloudflare Worker settings before testing
the API. The default `wrangler.jsonc` deliberately has **no production domain routes**:
it deploys only to the Worker `workers.dev` address shown by Wrangler.

Test the API at that address:

- `/api/health`
- Login/logout
- Public news and board endpoints
- Admin CRUD and image uploads

The Worker uses a single named Durable Object for this API, which is intended for the
website's expected low traffic. Keep the existing Pages/Netlify site in place during testing.

## Attach the production domain only after staging passes

When the tests succeed, deploy the same Worker with the production route configuration:

```sh
npx wrangler deploy --config wrangler.production.jsonc
```

That configuration attaches the Worker to `/api/*` on both
`praktiskaelevkaren.se` and `www.praktiskaelevkaren.se`. Cloudflare Pages continues
to serve the static website on other paths.

Do not run the production command until Atlas connectivity, login, admin CRUD, and
image uploads have been tested successfully.

## Implementation notes

- Mongoose 9 or later is required for Workers compatibility.
- The API uses a Durable Object so database operations remain inside the object that owns
  the persistent MongoDB connection. The Worker uses a single named object for this API;
  this suits the expected low traffic but is a throughput bottleneck for larger workloads.
- Durable Objects can be evicted after inactivity. The next request can need to establish
  a fresh database connection, so the first request after idle time may be slower.
