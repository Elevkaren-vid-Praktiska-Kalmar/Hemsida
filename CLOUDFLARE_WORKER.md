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

## Deploy

From the repository root, with Node.js 20.19 or newer and npm installed:

```sh
npm install
npx wrangler login
npx wrangler secret put MONGODB_URI
npx wrangler secret put JWT_SECRET
npx wrangler secret put ADMIN_PASSWORD
npx wrangler deploy --config wrangler.jsonc
```

Add the three non-secret variables in the Cloudflare Worker settings before testing
the API. Wrangler will apply the Durable Object migration declared in
`wrangler.jsonc` during deployment.

The routes in `wrangler.jsonc` attach the Worker to `/api/*` on both the apex domain
and `www`. Cloudflare Pages continues to serve the static website on other paths.

## Verify before switching traffic

1. Deploy first without attaching the production routes, or use a separate staging hostname.
2. Check `/api/health`.
3. Test login/logout and the admin panel.
4. Test news, board, settings, contact form, and image uploads.
5. Check browser cookies on both the apex domain and `www`.

Do not merge this branch or attach the production routes until the Worker has passed
the staging checks. The existing Pages/Netlify site should remain available during testing.

## Implementation notes

- Mongoose 9 or later is required for Workers compatibility.
- The API uses a Durable Object so database operations remain inside the object that owns
  the persistent MongoDB connection. The Worker uses a single named object for this API;
  this suits the expected low traffic but is a throughput bottleneck for larger workloads.
- Durable Objects can be evicted after inactivity. The next request can need to establish
  a fresh database connection, so the first request after idle time may be slower.
