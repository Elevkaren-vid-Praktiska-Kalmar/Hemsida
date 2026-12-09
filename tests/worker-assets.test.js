const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const isApiRequest = require('../utils/is-api-request');
const packageJson = require('../package.json');

const root = path.join(__dirname, '..');
const readConfig = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const preview = readConfig('wrangler.jsonc');
const production = readConfig('wrangler.production.jsonc');

test('only the API namespace is routed to the Durable Object', () => {
  assert.equal(isApiRequest('/api'), true);
  assert.equal(isApiRequest('/api/health'), true);
  assert.equal(isApiRequest('/api/posts/one'), true);
  assert.equal(isApiRequest('/apiary'), false);
  assert.equal(isApiRequest('/news'), false);
  assert.equal(isApiRequest('/'), false);
});

test('staging Worker is named hemsida-staging and serves the built static assets', () => {
  assert.equal(preview.name, 'hemsida-staging');
  assert.equal(preview.main, 'worker.mjs');
  assert.equal(preview.assets.directory, './dist/');
  assert.equal(preview.assets.binding, 'ASSETS');
  assert.deepEqual(preview.assets.run_worker_first.slice(0,2), ['/api', '/api/*']);
  assert.equal(preview.assets.html_handling,'none');
  for(const path of ['/profil','/login','/admin/','/','/nyheter/*'])assert.ok(preview.assets.run_worker_first.includes(path));
  assert.equal(preview.assets.not_found_handling, '404-page');
  assert.equal(preview.workers_dev, true);
  assert.equal(preview.routes, undefined);
});

test('the SQLite-backed Durable Object class is bound and migrated in both environments', () => {
  for (const [config, expectedName] of [[preview, 'hemsida-staging'], [production, 'hemsida']]) {
    assert.deepEqual(config.durable_objects.bindings, [
      { name: 'MONGODB_CONNECTION', class_name: 'MongoDBConnection' },
    ]);
    assert.deepEqual(config.migrations, [
      { tag: 'v1', new_sqlite_classes: ['MongoDBConnection'] },
    ]);
    assert.equal(config.name, expectedName);
    assert.equal(config.assets.binding, 'ASSETS');
  }
});

test('production Worker uses existing proxied DNS records for both domain routes', () => {
  assert.equal(production.workers_dev, true);
  assert.deepEqual(production.routes, [
    { pattern: 'praktiskaelevkaren.se/*', zone_name: 'praktiskaelevkaren.se' },
    { pattern: 'www.praktiskaelevkaren.se/*', zone_name: 'praktiskaelevkaren.se' },
  ]);
});

test('Worker uses static local imports so Wrangler can bundle the application', () => {
  const source = fs.readFileSync(path.join(root, 'worker.mjs'), 'utf8');
  assert.match(source, /import createApp from ["']\.\/app\.js["']/);
  assert.match(source, /import isApiRequest from ["']\.\/utils\/is-api-request\.js["']/);
  assert.doesNotMatch(source, /createRequire|require\(["']\.\/app\.js/);
});

test('Worker dispatches API requests to the Durable Object and other paths to assets', () => {
  const source = fs.readFileSync(path.join(root, 'worker.mjs'), 'utf8');
  assert.match(source, /isApiRequest\(pathname\)/);
  assert.match(source, /env\.MONGODB_CONNECTION\.get\(id\)/);
  assert.match(source, /env\.ASSETS\.fetch\(request\)/);
});


test('Worker app only reads Node __dirname inside the local website branch', () => {
  const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const websiteBranch = appSource.indexOf('if (withSite) {');
  const rootDeclaration = appSource.indexOf('const ROOT = __dirname;');
  assert.ok(websiteBranch >= 0 && rootDeclaration > websiteBranch);
});

test('iconv-lite is pinned to a Workers-compatible stream-adapter version', () => {
  assert.equal(packageJson.overrides?.['iconv-lite'], '0.7.3');
});

test('both Worker configs include the non-secret application variables', () => {
  const expected = {
    ADMIN_EMAIL: 'kontakt@praktiskaelevkaren.se',
    ADMIN_NAME: 'Administratör',
    COOKIE_SECURE: 'true',
    EBAS_ASSOCIATION_NUMBER: 'F260052-6',
  };
  assert.deepEqual(preview.vars, expected);
  assert.deepEqual(production.vars, expected);
});

test('staging deployment uploads runtime secrets from GitHub Actions', () => {
  const workflow = fs.readFileSync(
    path.join(root, '.github/workflows/deploy-worker-staging.yml'),
    'utf8'
  );
  for (const name of [
    'CLOUDFLARE_API_TOKEN',
    'CLOUDFLARE_ACCOUNT_ID',
    'MONGODB_URI',
    'JWT_SECRET',
    'ADMIN_PASSWORD',
  ]) {
    assert.match(workflow, new RegExp(name));
  }
  assert.match(workflow, /--secrets-file/);
});

test('board add-person button is available before the members-list request completes', () => {
  const source = fs.readFileSync(path.join(root, 'admin/admin.js'), 'utf8');
  const start = source.indexOf('  routes.board = async () => {');
  const end = source.indexOf('  routes.users = async (arg) => {', start);
  assert.ok(start >= 0 && end > start, 'board route should exist');
  const board = source.slice(start, end);
  const renderButton = board.indexOf('id="add"');
  const bindButton = board.indexOf("$('#add').onclick = () => open();");
  const fetchList = board.indexOf("await api('/api/board')");
  assert.ok(renderButton >= 0, 'board add button should be rendered');
  assert.ok(bindButton > renderButton, 'board add button should be wired after render');
  assert.ok(fetchList > bindButton, 'the list request must not block button rendering or wiring');
  assert.match(board, /Styrelselistan kunde inte hämtas/);
  assert.match(board, /Inga personer ännu/);
});

test('Worker disables Express compression before passing API responses through the Node bridge', () => {
  const workerSource = fs.readFileSync(path.join(root, 'worker.mjs'), 'utf8');
  const appSource = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(workerSource, /createApp\(\{ withSite: false, compress: false, env \}\)/);
  assert.match(appSource, /if \(compress\) app\.use\(compression\(\)\)/);
  assert.doesNotMatch(workerSource, /accept-encoding/);
});

test('admin API parser strips a UTF-8 BOM and reports safe response diagnostics', () => {
  const source = fs.readFileSync(path.join(root, 'admin/admin.js'), 'utf8');
  assert.ok(source.includes('uFEFF'));
  assert.ok(source.includes('codePointAt(0)'));
});

test('admin board reads the public board endpoint while writes remain permission-protected', () => {
  const adminSource = fs.readFileSync(path.join(root, 'admin/admin.js'), 'utf8');
  const publicSource = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
  const start = adminSource.indexOf('  routes.board = async () => {');
  const end = adminSource.indexOf('  routes.users = async (arg) => {', start);
  assert.ok(start >= 0 && end > start, 'board route should exist');
  const board = adminSource.slice(start, end);
  assert.match(board, /api\('\/api\/board'\)/);
  assert.match(publicSource, /api\('\/api\/board'\)/);
  assert.match(board, /api\('\/api\/admin\/members', 'POST'/);
  assert.match(board, /api\('\/api\/admin\/members\/' \+ m\._id, 'PUT'/);
  assert.match(board, /api\('\/api\/admin\/members\/' \+ m\._id, 'DELETE'/);
});

test('MongoDB connects to Webbplats by default instead of the MongoDB test database', () => {
  const source = fs.readFileSync(path.join(root, 'config/db.js'), 'utf8');
  assert.match(source, /dbName: process\.env\.MONGODB_DATABASE \|\| 'Webbplats'/);
});

test('public board API returns normalized JSON-safe member fields without caching', () => {
  const source = fs.readFileSync(path.join(root, 'routes/public.js'), 'utf8');
  assert.match(source, /function publicMember\(member\)/);
  assert.match(source, /\.select\('_id name role email image order'\)/);
  assert.match(source, /\.lean\(\)/);
  for (const field of ['name', 'role', 'email', 'image']) {
    assert.match(source, new RegExp(`typeof member\\.${field} === 'string'`));
  }
  assert.match(source, /Number\.isFinite\(member\.order\)/);
  assert.match(source, /res\.set\('Cache-Control', 'no-store'\)/);
  assert.match(source, /res\.json\(members\.map\(publicMember\)\)/);
});

test('new database does not seed placeholder board members; board is managed in admin UI', () => {
  const source = fs.readFileSync(path.join(root, 'config/seed.js'), 'utf8');
  assert.doesNotMatch(source, /require\(['"]\.\.\/models\/Member['"]\)/);
  assert.doesNotMatch(source, /Member\.insertMany/);
});

test('new API instance owns only the MongoDB connection and transient reaction sockets',()=>{const source=fs.readFileSync(path.join(root,'worker.mjs'),'utf8');assert.match(source,/idFromName\("elevkaren-api-v3"\)/);assert.doesNotMatch(source,/\.storage\./);const app=fs.readFileSync(path.join(root,'app.js'),'utf8');assert.match(app,/X-API-Revision','reactions-v1'/);assert.match(app,/app\.use\('\/api\/reactions'/);});
