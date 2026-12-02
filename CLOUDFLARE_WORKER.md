# Cloudflare deployment: one full-stack Worker

The target deployment uses one Cloudflare Worker named `hemsida` for both the public
website and its API. Cloudflare Workers Static Assets serves the files in `dist/`.
Requests to `/api` and `/api/*` are sent to the Express application inside one Durable
Object. That Durable Object owns the Mongoose connection to the existing MongoDB Atlas
database.

The existing Cloudflare Pages project named `hemsida` can remain in place during the
migration. Cloudflare allows a Worker to use the same name as an existing Pages project.
Do not delete the Pages project or change its custom domain until the Worker has passed
the staging checks.

## What stays the same

- The existing MongoDB Atlas cluster and database are kept. No database reset or data
  migration is needed.
- The existing API paths, such as `/api/settings`, `/api/board`, and `/api/posts`,
  remain unchanged.
- The existing Express routes, authentication, cookies, and admin interface remain in
  the repository.
- The existing `_headers` and `_redirects` files are included in the static asset build.
  This preserves the site's security headers, TalkSilo allowance, and news URL rewrite.

## Build the static assets

Use Node.js 20.19 or newer:

```sh
npm install
npm run build
```

The build produces `dist/` containing only public HTML, CSS, JavaScript, images, the
admin interface, `robots.txt`, and the Cloudflare static asset rules. Server-side source
files, database models, configuration files, and package metadata are not copied into
the public asset directory.

## Create and connect the Worker

In Cloudflare:

1. Open **Workers & Pages** and create a Worker connected to the existing GitHub
   repository `Elevkaren-vid-Praktiska-Kalmar/Hemsida`.
2. Name the Worker exactly **`hemsida`**. This must match the `name` in
   `wrangler.jsonc`; it is valid for this to match the existing Pages project name.
3. Set the repository root directory to `/` and the production branch to `main`.
4. In the Worker **Build** settings, set the build command to `npm run build`.
5. For the initial staging deployment, set the deploy command to
   `npm run deploy:worker`. This uses `wrangler.jsonc`, which has a `workers.dev`
   endpoint and deliberately does not attach the production domain.

Workers Builds settings are stored in Cloudflare, not in this repository. When the
production cutover is approved, change the Workers Builds deploy command to
`npm run deploy:worker:production` so future pushes deploy the production config.

## Configure the Worker runtime values

The Pages project's variables do not automatically transfer to the new Worker. Add the
following values in the **Worker** under **Settings → Variables and Secrets**.

Secrets (store as encrypted secrets):

- `MONGODB_URI`
- `JWT_SECRET`
- `ADMIN_PASSWORD`

Non-secret text variables:

- `ADMIN_EMAIL`
- `ADMIN_NAME`
- `COOKIE_SECURE` = `true`

Do not put secret values in Git, build variables, README files, or issue comments.
Keep the existing Pages variables in place while the Pages project is still used.

The Worker uses Node.js compatibility and the supported `process.env` integration to
read its runtime variables. Mongoose 9 and later is supported by Cloudflare Workers when
Node.js compatibility is enabled.

## Verify the staging deployment

Use the `workers.dev` hostname shown in the Cloudflare Worker overview. Check:

- `GET /api/health` returns JSON with `ok: true`. This endpoint runs after the
  application has connected to MongoDB and completed its startup checks.
- `GET /api/settings`, `GET /api/board`, and `GET /api/posts` return data.
- The homepage, CSS, JavaScript, images, and `/nyheter/<slug>` pages load.
- Login, logout, authorized admin requests, edits, and image uploads work.
- The site's TalkSilo widget loads.

A successful GitHub dry-run only checks the bundle and configuration. It does not prove
that the Worker can reach Atlas. Use the live `/api/health` response and Worker logs for
that verification.

## Production domain cutover

Only do this after staging passes. Keep the Pages project as a rollback option.

1. Record the current Pages custom domains and the exact DNS records used by
   Pages for `praktiskaelevkaren.se` and `www.praktiskaelevkaren.se`.
2. In DNS, remove only the existing Pages website record(s) for the hostname(s) being
   migrated, then remove those hostname assignments from the Pages project. Do not
   delete or change mail-related MX, SPF, DKIM, or domain-verification TXT records.
   Cloudflare cannot create a Worker Custom Domain on a hostname that still has an
   existing CNAME record.
3. After the Pages CNAME record(s) are gone, change the Workers Builds deploy command to
   `npm run deploy:worker:production`. Do not trigger a production build before this
   point.
4. Deploy the production configuration with:

   ```sh
   npm run deploy:worker:production
   ```

   The production config creates Worker Custom Domains for the apex and `www`
   hostnames. Cloudflare creates the DNS records and certificates for those hostnames.
5. Verify the homepage and `/api/health` on both hostnames, and confirm email DNS records
   are still present.

There can be a short interruption while a Pages custom domain is detached and the Worker
Custom Domain is created. Keep the Pages project and its latest successful deployment
until the new Worker has been verified. Do not delete the Pages project as part of this
PR.

## Rollback

If the Worker fails after cutover, remove its Custom Domains, then restore the saved Pages
custom-domain assignments and DNS records. Keep MongoDB Atlas unchanged.

## Runtime notes

- The API uses a single named Durable Object to reuse one Mongoose connection. This is a
  suitable low-traffic arrangement but the single object is a throughput bottleneck for
  larger workloads.
- Durable Objects can be evicted after inactivity. TCP connections do not survive
  hibernation, so the first database request after idle time can need a new connection.
- MongoDB Atlas Network Access and the database user's permissions must allow the Worker
  to connect. A database reset does not fix a missing secret, a rejected network
  connection, or an incorrect connection string.
