const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('cookie consent is a centered mandatory modal with three explicit choices', () => {
  const app = read('js/app.js');
  const css = read('css/style.css');
  assert.match(app, /Mums\.\.\. kakor!/);
  assert.match(app, /aria-modal="true"/);
  assert.match(app, /data-consent="essential"/);
  assert.match(app, /data-consent="reject"/);
  assert.match(app, /data-consent="all"/);
  assert.match(app, /cookie-consent-open/);
  assert.match(css, /\.cookie-consent-backdrop\{[^}]*place-items:center/s);
  assert.match(app, /event\.key !== 'Tab'/);
  assert.doesNotMatch(app.slice(app.indexOf('function initCookieConsent'), app.indexOf('/* ---------- Animationer ---------- */')), /addEventListener\('click',\s*\(event\)\s*=>\s*\{[^}]*overlay\.remove/s);
});

test('privacy request form submits to a rate-limited endpoint and stores a request in the inbox', () => {
  const app = read('js/app.js');
  const page = read('integritet.html');
  const route = read('routes/public.js');
  const model = read('models/Message.js');
  assert.match(page, /id="privacy-request-form"/);
  assert.match(app, /\/api\/privacy-request/);
  assert.match(route, /privacyRequestLimiter/);
  assert.match(route, /router\.post\([\s\S]*?\/privacy-request/);
  assert.match(route, /category: 'privacy'/);
  assert.match(model, /requestType/);
  assert.match(model, /identityVerified/);
});

test('data access export requires a message permission and verified identity', () => {
  const route = read('routes/admin.js');
  const admin = read('admin/admin.js');
  assert.match(route, /\/messages\/:id\/export/);
  assert.match(route, /requirePermission\('messages'\)/);
  assert.match(route, /if \(!request\.identityVerified\)/);
  assert.match(route, /contactMessages: related/);
  assert.match(admin, /msg-identity-verified/);
  assert.match(admin, /\/export/);
  assert.match(admin, /createObjectURL/);
});

test('inbox stores controlled status, priority and category values', () => {
  const model = read('models/Message.js');
  const route = read('routes/admin.js');
  const admin = read('admin/admin.js');
  const css = read('admin/admin.css');
  for (const value of ['new', 'in_progress', 'answered', 'closed']) assert.ok(model.includes(value));
  for (const value of ['normal', 'high', 'urgent']) assert.ok(model.includes(value));
  assert.match(route, /req\.body\.status/);
  assert.match(route, /req\.body\.priority/);
  assert.match(admin, /data-open-message/);
  assert.match(admin, /email-view__body/);
  assert.match(css, /overflow-wrap:anywhere/);
});

test('contact form category is validated server-side', () => {
  const page = read('kontakt.html');
  const route = read('routes/public.js');
  assert.match(page, /name="category"/);
  assert.match(route, /\['general', 'membership', 'technical', 'other'\]/);
});

test('changed browser and server JavaScript files parse successfully', () => {
  for (const file of ['js/app.js', 'admin/admin.js', 'routes/admin.js', 'routes/public.js', 'models/Message.js']) {
    assert.doesNotThrow(() => new vm.Script(read(file), { filename: file }), file);
  }
});
