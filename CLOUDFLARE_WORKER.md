# Cloudflare API Worker

The static website stays on Cloudflare Pages. This Worker handles the existing same-origin
`/api/*` endpoints, so the browser-side API URLs and cookie-based login do not need to change.

The Worker forwards API requests to one Durable Object. The Express application and Mongoose
connection run there, allowing the MongoDB connection to be reused between requests.

## Cloudflare Pages build

Configure the Pages project with:

- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: `/`

The build copies only the public HTML, CSS, JavaScript, images, admin interface and the
Cloudflare Pages `_headers` / `_redirects` rules into `dist/`. The redirect keeps
`/nyheter/<slug>` article links working. Server files, package metadata and environment
values are not copied to the published site.

## Deploy a test version first

Use Node.js 20.19 or newer. From the repository root:

```sh
npm install
npx wrangler login
npm run deploy:worker
```

The default `wrangler.jsonc` deliberately has **no production domain routes**. This first
deployment creates the Worker on its `workers.dev` address, without changing the live website.

## Add the Worker variables and secrets

After the first deployment, open the Cloudflare dashboard:

1. Go to **Workers & Pages**.
2. Open the Worker named `praktiska-elevkaren-api`.
3. Open **Settings → Variables and Secrets**.
4. Add the secrets and variables listed below.
5. Save and deploy the updated Worker version.

Worker secrets:

- `MONGODB_URI`
- `JWT_SECRET`
- `ADMIN_PASSWORD`

Non-secret Worker variables:

- `ADMIN_EMAIL`
- `ADMIN_NAME`
- `COOKIE_SECURE` = `true`

Variables entered in the Cloudflare Pages project are separate and do not automatically
transfer to this Worker. Do not commit secret values to Git or send them in chat.

When the Worker first connects to the database, the account matching `ADMIN_EMAIL` is promoted
to the main administrator. If that email is not present, the oldest existing account is used.
Older accounts keep their existing access during the migration; you can then reduce each
account's permissions under **Användare & behörigheter**. New accounts start without access
until the administrator selects permissions.

You can also add secrets with `npx wrangler secret put NAME` after the Worker has been
created. Wrangler deploys a new Worker version immediately when a secret is added or
changed. Add the non-secret variables in the dashboard and deploy them there.

## MongoDB Atlas

Keep the existing Atlas cluster and database. The Worker needs network access to the
cluster, and the database user in the connection string needs read/write access to the
application database. Use the narrowest Atlas Network Access rule supported by the
outbound networking available to your Cloudflare account. Do not expose the database
with a broad access rule longer than necessary.

## Test the staging Worker

Use the `workers.dev` address displayed by Wrangler or in the Worker overview. Test:

- `/api/health`
- Login/logout
- Public news and board endpoints
- Admin CRUD and image uploads
- Create a user and verify that only the selected sections are visible and accessible
- Verify that a user without a permission receives a forbidden response when calling that API section

The Worker uses a single named Durable Object for this API, which is intended for the
website's expected low traffic. Keep the existing Cloudflare Pages site in place during testing.

## Attach the production domain only after staging passes

When the tests succeed, deploy the same Worker with the production route configuration:

```sh
npm run deploy:worker:production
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
