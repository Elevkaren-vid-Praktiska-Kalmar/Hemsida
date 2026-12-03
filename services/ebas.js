'use strict';

const EBAS_ENDPOINT = 'https://ebas.sverigeselevkarer.se/apis/submit_member.json';

// Programmen som för närvarande listas av Praktiska Gymnasiet Kalmar.
const ALLOWED_PROGRAMS = Object.freeze([
  'Barn- och fritidsprogrammet',
  'Bygg- och anläggningsprogrammet',
  'El- och energiprogrammet',
  'Fordons- och transportprogrammet',
  'Försäljnings- och serviceprogrammet',
  'Introduktionsprogrammet',
  'Sjöfartsutbildningen',
  'Vård- och omsorgsprogrammet',
  'VVS- och fastighetsprogrammet',
]);

function text(value, maxLength) {
  return String(value ?? '').trim().slice(0, maxLength);
}

function normalizeMemberInput(body = {}) {
  const member = {
    firstname: text(body.firstname, 80),
    lastname: text(body.lastname, 80),
    email: text(body.email, 200).toLowerCase(),
    gender_id: text(body.gender_id, 2),
    phone1: text(body.phone1, 40),
    city: text(body.city, 100),
    education_program: text(body.education_program, 120),
    education_year: text(body.education_year, 2),
    school_class: text(body.school_class, 40),
    co: text(body.co, 120),
  };

  // Personnummer är frivilligt. Ta bara med det i eBas-anropet om användaren fyllt i det.
  const rawSocialsecuritynumber = text(body.socialsecuritynumber, 30);
  const socialsecuritynumber = rawSocialsecuritynumber.replace(/[^0-9]/g, '');
  if (rawSocialsecuritynumber && !/^(?:\d{10}|\d{12})$/.test(socialsecuritynumber)) {
    return { ok: false, error: 'Kontrollera personnumret eller lämna fältet tomt.' };
  }
  if (socialsecuritynumber) member.socialsecuritynumber = socialsecuritynumber;

  if (!member.firstname || !member.lastname) {
    return { ok: false, error: 'Fyll i både förnamn och efternamn.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email)) {
    return { ok: false, error: 'Fyll i en giltig e-postadress.' };
  }
  if (member.socialsecuritynumber && !/^(?:\d{10}|\d{12})$/.test(member.socialsecuritynumber)) {
    return { ok: false, error: 'Kontrollera personnumret eller lämna fältet tomt.' };
  }
  if (!['1', '2', '3'].includes(member.gender_id)) {
    return { ok: false, error: 'Välj Man, Kvinna eller Annat.' };
  }
  if (
    !member.phone1 ||
    !member.city ||
    !ALLOWED_PROGRAMS.includes(member.education_program) ||
    !['1', '2', '3'].includes(member.education_year) ||
    !member.school_class
  ) {
    return { ok: false, error: 'Välj ett program i listan och fyll i alla uppgifter om kontakt och utbildning.' };
  }

  return { ok: true, member };
}

function buildEbasPayload(member, { apiKey, associationNumber, now = new Date() }) {
  return {
    ...member,
    renewed: now.toISOString().slice(0, 10),
    association_number: associationNumber,
    api_key: apiKey,
  };
}

async function submitMemberToEbas(member, options = {}) {
  const apiKey = options.apiKey;
  const associationNumber = options.associationNumber || 'F260052-6';
  if (!apiKey) return { ok: false, unavailable: true };

  const payload = buildEbasPayload(member, {
    apiKey,
    associationNumber,
    now: options.now || new Date(),
  });
  const fetchImpl = options.fetchImpl || fetch;

  try {
    const response = await fetchImpl(EBAS_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    const result = await response.json().catch(() => null);
    const ok = response.ok && result?.request_result === 'success' && result?.stored_member === true;
    return { ok, rejected: !ok };
  } catch {
    // Avsiktligt inga request-/response-detaljer här: de kan innehålla personuppgifter.
    return { ok: false, unavailable: true };
  }
}

module.exports = { normalizeMemberInput, buildEbasPayload, submitMemberToEbas, EBAS_ENDPOINT, ALLOWED_PROGRAMS };
