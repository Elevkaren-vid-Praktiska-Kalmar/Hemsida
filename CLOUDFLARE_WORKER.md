# Cloudflare deployment: one full-stack Worker

The target deployment uses one Cloudflare Worker named `hemsida` for both the public
website and its API. Cloudflare Workers Static Assets serves the files in `dist/`.
Requests to `/api` and `/api/*` are sent to the Express application inside one Durable
Object. That Durable Object owns the Mongoose connection to MongoDB Atlas.

The existing Cloudflare Pages project named `hemsida` can remain in place during the
migration. The Pages project and Worker are separate products and can coexist with the
same name. Do not delete the Pages project or change its custom domain until the Worker
has passed the staging checks.

## What stays the same

- The existing MongoDB Atlas cluster and database are kept. No reset or data migration
  is required.
- Existing API paths, Express routes, authentication, cookies, and the admin interface
  remain unchanged.
- The existing `_headers` and `_redirects` files are included in the static asset build.
- The Pages project and its variables remain available as a rollback option during
  staging.

## Build the static assets

Use Node.js 24 (or a newer supported LTS release):

```sh
npm install
npm run build
```

The build produces `dist/` containing only public HTML, CSS, JavaScript, images, the
admin interface, `robots.txt`, and the Cloudflare static asset rules. Server-side source
files, database models, configuration files, and package metadata are not copied into
the public asset directory.

## Configure GitHub Actions secrets

The repository includes a manually triggered staging deployment workflow:
`.github/workflows/deploy-worker-staging.yml`.

In GitHub, open the repository **Settings → Secrets and variables → Actions** and add
these repository secrets:

| Secret name | Purpose |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Authenticates Wrangler to Cloudflare |
| `CLOUDFLARE_ACCOUNT_ID` | Selects the Cloudflare account |
| `MONGODB_URI` | MongoDB Atlas connection string used by this Worker |
| `JWT_SECRET` | Signs and verifies login tokens |
| `ADMIN_PASSWORD` | Initial administrator password used by the app's seed logic |

Do not paste any of these values into Git, workflow files, pull requests, or chat messages.
Use the actual current MongoDB URI and the intended JWT/admin-password values. The Pages
project's encrypted secrets cannot be read or copied automatically by GitHub Actions, so
the values must be entered into GitHub Secrets by the repository owner.

The Cloudflare API token must have Workers **Admin** permission at the account's Workers
product scope for the first deployment, because Wrangler must create a Worker that does
not exist yet. After the Worker exists, the token can be narrowed to Workers **Editor**
scoped to that Worker where Cloudflare's token configuration permits it. Keep the token
stored only as the GitHub Actions secret.

The non-secret variables are already declared in both Wrangler configurations:

- `ADMIN_EMAIL` = `kontakt@praktiskaelevkaren.se`
- `ADMIN_NAME` = `Administratör`
- `COOKIE_SECURE` = `true`

The workflow creates a short-lived JSON file in the GitHub runner's temporary directory
from the three secret values and passes it to `wrangler deploy --secrets-file`. It never
prints the values. The temporary file is not committed to the repository. With
`nodejs_compat` and this Worker's compatibility date, configured Worker variables and
secrets are available to the existing Node.js application through `process.env`.

The Worker entry point uses static ESM imports for the local CommonJS application and
API-path helper. Wrangler can then discover and bundle those files and their literal
CommonJS dependencies into the Worker. Avoid loading the local app through
`createRequire(import.meta.url)`, because Wrangler's Worker bundler cannot resolve that
runtime-only module lookup in this deployment.

The repository pins `iconv-lite` to `0.7.3` through npm `overrides`. The transitive
version normally selected by Express' body-parser stack can cause Wrangler to bundle
iconv-lite's browser-disabled stream adapter and fail at startup with
`require_streams(...) is not a function`. Both GitHub Actions workflows assert the
installed version before running the build or deploy.

## Deploy the staging Worker

After the PR is merged and all five GitHub Actions secrets are configured:

1. Open the repository's **Actions** tab.
2. Select **Deploy Cloudflare Worker (staging)**.
3. Choose **Run workflow** on the `main` branch.

This workflow builds the public assets, runs `npm test`, and deploys
`wrangler.jsonc`. It creates or updates the Worker named `hemsida` on its
`workers.dev` hostname. It does not attach production custom domains or change DNS.

The Pages variables do not automatically transfer to the Worker. The three secret
values listed above are uploaded to the Worker by this workflow; the three plain-text
variables are supplied by the Wrangler configuration.

## Verify the staging deployment

Use the `workers.dev` hostname shown in Cloudflare under **Workers & Pages → hemsida
(Worker) → Overview**. Check:

- `GET /api/health` returns JSON with `ok: true`.
- `GET /api/settings`, `GET /api/board`, and `GET /api/posts` return data.
- The homepage, CSS, JavaScript, images, and `/nyheter/<slug>` pages load.
- Login, logout, authorized admin requests, edits, and image uploads work.
- The site's TalkSilo widget loads.

A successful GitHub test or Wrangler dry-run does not prove that the Worker can reach
Atlas. If the API reports a database connection error, check the exact URI configured
in the GitHub secret, Atlas database-user permissions, and Atlas Network Access. Do not
reset the database as a connection troubleshooting step.

## Production domain cutover

Only do this after staging passes. Keep the Pages project as a rollback option.

1. Record the current Pages custom domains and the exact DNS records used by Pages for
   `praktiskaelevkaren.se` and `www.praktiskaelevkaren.se`.
2. Detach only the website hostnames from Pages and remove only the corresponding
   website DNS records. Do not delete or change mail-related MX, SPF, DKIM, or
   domain-verification TXT records. Cloudflare cannot create a Worker Custom Domain on a
   hostname that still has an existing Pages CNAME assignment.
3. From an authenticated environment with the same GitHub secret values available, build
   the assets and deploy `wrangler.production.jsonc` with a `--secrets-file` containing
   the three Worker secrets. Do not run this production deploy before the domain
   assignments and DNS records have been reviewed.
4. Verify the homepage and API on both hostnames, and confirm email DNS records remain.

There can be a short interruption while a Pages custom domain is detached and the Worker
Custom Domain is created. Keep the Pages project and its latest successful deployment
until the new website is verified. Do not delete the Pages project during this migration.

## Rollback

If the Worker fails after cutover, remove its Custom Domains, then restore the saved Pages
custom-domain assignments and DNS records. Keep MongoDB Atlas unchanged.

## Runtime notes

- The Durable Object namespace uses a SQLite-backed `new_sqlite_classes` migration.
  Cloudflare requires this for newly created namespaces on accounts without an existing
  key-value-backed namespace; it is supported on the Workers Free plan.
- The API uses a single named Durable Object to reuse one Mongoose connection. This is a
  suitable low-traffic arrangement but the single object is a throughput bottleneck for
  larger workloads.
- Durable Objects can be evicted after inactivity. TCP connections do not survive
  hibernation, so the first database request after idle time can need a new connection.
- MongoDB Atlas Network Access and the database user's permissions must allow the Worker
  to connect. A database reset does not fix a missing secret, a rejected network
  connection, or an incorrect connection string.
