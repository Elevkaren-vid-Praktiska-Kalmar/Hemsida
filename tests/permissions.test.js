const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hasPermission,
  requirePermission,
  requireAnyPermission,
} = require('../middleware/auth');
const User = require('../models/User');
const { permissionsFor } = require('../utils/permissions');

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

test('nya användarkonton får inga rättigheter automatiskt', () => {
  const user = new User({ name: 'Test', email: 'test@example.com', passwordHash: 'hash' });
  assert.equal(user.role, 'custom');
  for (const key of User.PERMISSION_KEYS) assert.equal(user.permissions[key], false);
});

test('en delegerad användaransvarig kan bara dela ut egna behörigheter', () => {
  const manager = { role: 'custom', permissions: { users: true, posts: true } };
  const granted = permissionsFor(manager, {
    users: true, posts: true, board: true, messages: true, settings: true, dashboard: true,
  });
  assert.equal(granted.users, true);
  assert.equal(granted.posts, true);
  assert.equal(granted.board, false);
  assert.equal(granted.messages, false);
  assert.equal(granted.settings, false);
  assert.equal(granted.dashboard, false);
});

test('en delegerad användaransvarig kan inte ändra rättigheter den själv saknar', () => {
  const manager = { role: 'custom', permissions: { users: true } };
  const existing = { posts: true, settings: true };
  const kept = permissionsFor(manager, { posts: false, settings: false, users: false }, existing);
  assert.equal(kept.posts, true);
  assert.equal(kept.settings, true);
  assert.equal(kept.users, false);
});
