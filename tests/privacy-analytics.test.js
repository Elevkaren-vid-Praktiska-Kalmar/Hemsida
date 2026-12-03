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


test('privacy policy routes remain accessible before cookie consent is chosen', () => {
  const js = read('js/app.js');
  assert.ok(js.includes("'/integritet.html'"));
  assert.ok(js.includes("'/privacy-policy.html'"));
  assert.ok(js.includes('if (!isPrivacyPage &&'));
  assert.ok(js.includes("settings?.addEventListener('click', render)"));
});


test('paused registration notice is only shown on the membership page', () => {
  const source = read('js/app.js');
  assert.match(source, /document\.body\.dataset\.page !== 'member'.*S\.websiteRegistrationEnabled !== false/);
  const memberPage = read('bli-medlem.html');
  assert.match(memberPage, /id="open-member-form"/);
  assert.match(source, /if \(!registrationEnabled\)/);
});


test('paused registration corner notice is limited to the member page URL', () => {
  const source = read('js/app.js');
  assert.match(source, /currentPath !== '\/bli-medlem\.html'/);
  assert.match(source, /membership-status-toast/);
  const memberPage = read('bli-medlem.html');
  assert.match(memberPage, /<body data-page="member">/);
  const homePage = read('index.html');
  assert.match(homePage, /<body data-page="home">/);
});
