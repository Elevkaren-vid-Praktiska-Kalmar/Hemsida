const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  normalizeMemberInput,
  buildEbasPayload,
  submitMemberToEbas,
  EBAS_ENDPOINT,
} = require('../services/ebas');

const validInput = {
  firstname: 'Alex',
  lastname: 'Exempel',
  email: 'alex@example.com',
  socialsecuritynumber: '20080101-1234',
  gender_id: '2',
  phone1: '0701234567',
  city: 'Kalmar',
  education_program: 'El- och energiprogrammet',
  education_year: '2',
  school_class: 'EE25',
  co: '',
};

test('member input is normalized and validated; optional personal number is kept when supplied', () => {
  const result = normalizeMemberInput(validInput);
  assert.equal(result.ok, true);
  assert.equal(result.member.socialsecuritynumber, '200801011234');
  assert.equal(result.member.email, 'alex@example.com');
  assert.equal(result.member.firstname, 'Alex');
});

test('personal number may be omitted and is excluded from the eBas payload', () => {
  const result = normalizeMemberInput({ ...validInput, socialsecuritynumber: '' });
  assert.equal(result.ok, true);
  assert.equal(Object.hasOwn(result.member, 'socialsecuritynumber'), false);
  const payload = buildEbasPayload(result.member, { apiKey: 'test-secret', associationNumber: 'F260052-6' });
  assert.equal(Object.hasOwn(payload, 'socialsecuritynumber'), false);
});

test('invalid personal identity number is rejected without echoing the submitted value', () => {
  const result = normalizeMemberInput({ ...validInput, socialsecuritynumber: 'not-a-number' });
  assert.equal(result.ok, false);
  assert.match(result.error, /personnumret/i);
  assert.doesNotMatch(result.error, /not-a-number/);
});

test('required member fields, eBas gender IDs and allowed programs are validated', () => {
  assert.equal(normalizeMemberInput({ ...validInput, email: 'wrong' }).ok, false);
  assert.equal(normalizeMemberInput({ ...validInput, gender_id: '4' }).ok, false);
  assert.equal(normalizeMemberInput({ ...validInput, school_class: '' }).ok, false);
  assert.equal(normalizeMemberInput({ ...validInput, education_program: 'Eget påhittat program' }).ok, false);
});

test('eBas payload includes the association and submission date but does not add persistence metadata', () => {
  const member = normalizeMemberInput(validInput).member;
  const payload = buildEbasPayload(member, {
    apiKey: 'test-secret',
    associationNumber: 'F260052-6',
    now: new Date('2026-12-03T12:00:00.000Z'),
  });
  assert.equal(payload.api_key, 'test-secret');
  assert.equal(payload.association_number, 'F260052-6');
  assert.equal(payload.renewed, '2026-12-03');
  assert.equal(payload.socialsecuritynumber, '200801011234');
  assert.equal(Object.hasOwn(payload, '_id'), false);
  assert.equal(Object.hasOwn(payload, 'createdAt'), false);
});

test('successful eBas response is accepted and request is sent only to the configured endpoint', async () => {
  const member = normalizeMemberInput(validInput).member;
  let request;
  const result = await submitMemberToEbas(member, {
    apiKey: 'test-secret',
    associationNumber: 'F260052-6',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        json: async () => ({ request_result: 'success', stored_member: true }),
      };
    },
  });
  assert.equal(result.ok, true);
  assert.equal(request.url, EBAS_ENDPOINT);
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers.Authorization, 'Bearer test-secret');
  const payload = JSON.parse(request.options.body);
  assert.equal(payload.api_key, 'test-secret');
  assert.equal(payload.firstname, 'Alex');
});

test('eBas failures return only a generic result and do not expose upstream personal-data errors', async () => {
  const member = normalizeMemberInput(validInput).member;
  const result = await submitMemberToEbas(member, {
    apiKey: 'test-secret',
    fetchImpl: async () => ({
      ok: false,
      json: async () => ({
        request_result: 'failure',
        member_errors: { socialsecuritynumber: '200801011234 is invalid' },
      }),
    }),
  });
  assert.deepEqual(result, { ok: false, rejected: true });
  assert.equal(JSON.stringify(result).includes('200801011234'), false);
});

test('missing API secret disables web registration without attempting a network request', async () => {
  const member = normalizeMemberInput(validInput).member;
  let called = false;
  const result = await submitMemberToEbas(member, {
    fetchImpl: async () => { called = true; throw new Error('must not run'); },
  });
  assert.equal(result.unavailable, true);
  assert.equal(called, false);
});

test('public membership registration has a server-side admin-controlled off switch', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'routes/public.js'), 'utf8');
  assert.match(source, /settings\.websiteRegistrationEnabled === false/);
  assert.match(source, /websiteRegistrationEnabled: false/);
  const admin = fs.readFileSync(path.join(__dirname, '..', 'routes/admin.js'), 'utf8');
  assert.match(admin, /requirePermission\('membership'\)/);
  assert.match(admin, /settings\.websiteRegistrationEnabled = req\.body\.websiteRegistrationEnabled/);
});

test('public membership proxy does not write member submissions to database models', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'routes/public.js'), 'utf8');
  const start = source.indexOf("router.post(\n  '/membership/register'");
  const end = source.indexOf("router.post(\n  '/contact'", start);
  assert.ok(start >= 0 && end > start, 'membership API route should exist');
  const route = source.slice(start, end);
  assert.match(route, /submitMemberToEbas/);
  assert.match(route, /Cache-Control/);
  assert.doesNotMatch(route, /Member\.create|Message\.create|\.save\(/);
});
