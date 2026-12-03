const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('analytics collection is gated by explicit optional cookie consent', () => {
  const source = read('routes/public.js');
  assert.match(source, /req\.cookies\?\.site_consent !== 'all'/);
  assert.match(source, /site_analytics_id/);
  assert.match(source, /router\.post\([\s\S]*?\/analytics\/event/);
});

test('analytics does not persist raw IP addresses or user-agent strings', () => {
  const daily = read('models/AnalyticsDaily.js');
  const visitor = read('models/AnalyticsVisitorDay.js');
  const recent = read('models/AnalyticsRecentEvent.js');
  assert.doesNotMatch(daily + visitor + recent, /ipAddress|userAgent|req\.ip|x-forwarded-for/i);
  assert.match(visitor, /expireAfterSeconds: 0/);
  assert.match(recent, /expireAfterSeconds: 0/);
  assert.match(daily, /expireAfterSeconds: 0/);
});

test('only short-lived hashed events are stored; daily aggregates expire after 730 days', () => {
  const source = read('routes/public.js');
  assert.match(source, /createHash\('sha256'\)/);
  assert.match(source, /730 \* 24 \* 60 \* 60 \* 1000/);
  assert.match(source, /48 \* 60 \* 60 \* 1000/);
  assert.doesNotMatch(source, /AnalyticsRecentEvent\.create\([\s\S]*?req\.ip/);
});

test('admin analytics endpoint is protected by its own permission', () => {
  const source = read('routes/admin.js');
  assert.match(source, /router\.get\([\s\S]*?\/analytics[\s\S]*?requirePermission\('analytics'\)/);
  const user = read('models/User.js');
  assert.match(user, /'analytics'/);
  const ui = read('admin/admin.js');
  assert.match(ui, /key: 'analytics'/);
  assert.match(ui, /analyticsRefreshTimer = setInterval\(load, 30000\)/);
});

test('public analytics client does not run before consent and excludes admin/login routes', () => {
  const source = read('js/app.js');
  assert.match(source, /cookie\('site_consent'\) !== 'all'/);
  assert.match(source, /location\.pathname\.startsWith\('\/admin'\)/);
  assert.match(source, /location\.pathname\.startsWith\('\/login'\)/);
  assert.match(source, /loadTalkSilo\(\)/);
});

test('privacy and terms pages exist and identify the association', () => {
  const privacy = read('integritet.html');
  const terms = read('villkor.html');
  for (const page of [privacy, terms]) {
    assert.match(page, /Elevkåren vid Praktiska Gymnasiet Kalmar/);
    assert.match(page, /802558-7158/);
    assert.match(page, /kontakt@praktiskaelevkaren\.se/);
    assert.match(page, /\/js\/app\.js/);
  }
  assert.match(privacy, /site_analytics_id/);
  assert.match(privacy, /730 dagar|två år/i);
});

test('cookie consent is centered and blocks the page until a choice is made', () => {
  const js = read('js/app.js');
  const css = read('css/style.css');
  assert.match(js, /Mums\.\.\. kakor!/);
  assert.match(js, /aria-modal', 'true'/);
  assert.match(js, /element\.inert = true/);
  assert.match(js, /data-consent="reject"/);
  assert.match(css, /cookie-consent-backdrop/);
  assert.match(css, /left:50%;top:50%/);
});

test('privacy requests are categorized and have a permission-protected data export', () => {
  assert.match(read('kontakt.html'), /Begäran om tillgång till mina personuppgifter/);
  assert.match(read('routes/public.js'), /allowedKinds/);
  assert.match(read('models/Message.js'), /in_progress/);
  assert.match(read('routes/admin.js'), /\/data-export/);
  assert.match(read('routes/admin.js'), /requirePermission\('messages'\)/);
  assert.match(read('admin/admin.js'), /Hämta registerutdrag/);
});

test('membership notice pauses its timer while hovered or keyboard-focused', () => {
  const source = read('js/app.js');
  assert.match(source, /membership-status-toast/);
  assert.match(source, /pointerenter', pause/);
  assert.match(source, /pointerleave', resume/);
  assert.match(source, /focusin', pause/);
});

test('third-party chat is not embedded directly in public pages', () => {
  for (const file of ['index.html', 'nyheter.html', 'om-oss.html', 'kontakt.html', 'bli-medlem.html', 'nyhet.html']) {
    assert.doesNotMatch(read(file), /talksilo\.com\/widget\.js/);
  }
  assert.match(read('js/app.js'), /script\.dataset\.talksiloConsent = 'true'/);
});


test('personal-data export requires an explicit identity verification flag', () => {
  const route = read('routes/admin.js');
  const model = read('models/Message.js');
  const ui = read('admin/admin.js');
  assert.match(route, /messages\/:id\/export/);
  assert.match(route, /identityVerified !== true/);
  assert.match(model, /identityVerified: \{ type: Boolean, default: false \}/);
  assert.match(ui, /data-identity/);
});
