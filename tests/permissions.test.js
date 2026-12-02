const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hasPermission,
  requirePermission,
  requireAnyPermission,
} = require('../middleware/auth');

const admin = { role: 'superadmin', permissions: {} };
const editor = { role: 'custom', permissions: { posts: true, dashboard: false } };

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('huvudadministratören har alltid alla behörigheter', () => {
  assert.equal(hasPermission(admin, 'posts'), true);
  assert.equal(hasPermission(admin, 'users'), true);
  assert.equal(hasPermission(admin, 'settings'), true);
});

test('ett vanligt konto får bara sina uttryckliga behörigheter', () => {
  assert.equal(hasPermission(editor, 'posts'), true);
  assert.equal(hasPermission(editor, 'dashboard'), false);
  assert.equal(hasPermission(editor, 'users'), false);
});

test('API-middleware släpper igenom ett konto med rätt behörighet', () => {
  const res = response();
  let nextCalled = false;
  requirePermission('posts')({ user: editor }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, 200);
});

test('API-middleware nekar ett konto utan rätt behörighet', () => {
  const res = response();
  let nextCalled = false;
  requirePermission('settings')({ user: editor }, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
  assert.match(res.body.error, /behörighet/i);
});

test('kombinerade rättigheter för uppladdningar kräver minst en match', () => {
  const allowed = response();
  let allowedNext = false;
  requireAnyPermission('posts', 'board', 'settings')({ user: editor }, allowed, () => { allowedNext = true; });
  assert.equal(allowedNext, true);

  const denied = response();
  let deniedNext = false;
  requireAnyPermission('board', 'settings')({ user: editor }, denied, () => { deniedNext = true; });
  assert.equal(deniedNext, false);
  assert.equal(denied.statusCode, 403);
});
