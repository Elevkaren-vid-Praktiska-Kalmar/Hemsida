# Cloudflare API Worker

The static website stays on Cloudflare Pages. This Worker handles the existing same-origin
`/api/*` endpoints, so the browser-side API URLs and cookie-based login do not need to change.

## Configure secrets

Set these as Worker secrets in the Worker named `praktiska-elevkaren-api`:

- `MONGODB_URI`
- `JWT_SECRET`
- `ADMIN_PASSWORD`

Set these as Worker variables:

- `ADMIN_EMAIL`
- `ADMIN_NAME`
- `COOKIE_SECURE` = `true`

Do not commit secret values to Git.

## Deploy

From the repository root, with Node.js and npm installed:

```sh
npm install
npx wrangler login
npx wrangler secret put MONGODB_URI
npx wrangler secret put JWT_SECRET
npx wrangler secret put ADMIN_PASSWORD
npx wrangler deploy --config wrangler.jsonc
```

Add the three non-secret variables in the Cloudflare Worker settings, or with Wrangler:

```sh
npx wrangler deploy --config wrangler.jsonc
```

The routes in `wrangler.jsonc` attach the Worker to `/api/*` on both the apex domain
and `www`. The Pages project continues to serve the static website on all other paths.

## MongoDB Atlas

Keep the existing Atlas cluster and data. In Atlas Network Access, allow connections from
Cloudflare Workers according to the current Atlas/Cloudflare networking guidance. Do not
leave a broad `0.0.0.0/0` rule enabled as a permanent setting.

## Important deployment note

This first Worker integration uses Mongoose 9 and a small connection pool per Worker isolate.
Cloudflare's MongoDB guidance recommends a Durable Object for long-lived connection reuse.
Before treating this as production-ready, deploy to a preview/staging route and verify
health, login, admin CRUD, and image uploads. A Durable Object-backed connection manager
may be needed for stable production traffic.
