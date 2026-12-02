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

test('preview Worker is named hemsida and serves the built static assets', () => {
  assert.equal(preview.name, 'hemsida');
  assert.equal(preview.main, 'worker.mjs');
  assert.equal(preview.assets.directory, './dist/');
  assert.equal(preview.assets.binding, 'ASSETS');
  assert.deepEqual(preview.assets.run_worker_first, ['/api', '/api/*']);
  assert.equal(preview.assets.not_found_handling, '404-page');
  assert.equal(preview.workers_dev, true);
  assert.equal(preview.routes, undefined);
});

test('the SQLite-backed Durable Object class is bound and migrated in both environments', () => {
  for (const config of [preview, production]) {
    assert.deepEqual(config.durable_objects.bindings, [
      { name: 'MONGODB_CONNECTION', class_name: 'MongoDBConnection' },
    ]);
    assert.deepEqual(config.migrations, [
      { tag: 'v1', new_sqlite_classes: ['MongoDBConnection'] },
    ]);
    assert.equal(config.name, 'hemsida');
    assert.equal(config.assets.binding, 'ASSETS');
  }
});

test('production Custom Domains cover apex and www for the full site', () => {
  assert.deepEqual(production.routes, [
    { pattern: 'praktiskaelevkaren.se', custom_domain: true },
    { pattern: 'www.praktiskaelevkaren.se', custom_domain: true },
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
  assert.match(appSource, /if \\(withSite\\) \\{\\s*\\/\\/[^\\n]*\\n\\s*const ROOT = __dirname;/);
  assert.doesNotMatch(appSource, /^\\s*const ROOT = __dirname;/m);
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
