(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const form = $('#member-form');
  const shell = $('#member-form-shell');
  if (!form || !shell) return;

  const steps = [...form.querySelectorAll('[data-member-step]')];
  const progress = $('#member-progress-fill');
  const stepLabel = $('#member-step-label');
  const errorBox = $('#member-error');
  const success = $('#member-success');
  const nextButton = $('#member-next');
  const backButton = $('#member-back');
  const submitButton = $('#member-submit');
  let currentStep = 1;

  function showStep(number) {
    currentStep = number;
    steps.forEach((step) => {
      const active = Number(step.dataset.memberStep) === number;
      step.hidden = !active;
      step.classList.toggle('is-active', active);
    });
    progress.style.width = number === 1 ? '50%' : '100%';
    stepLabel.textContent = 'Steg ' + number + ' av 2';
    errorBox.hidden = true;
    if (number === 2) $('#member-ssn').focus({ preventScroll: true });
    else $('#member-firstname').focus({ preventScroll: true });
  }

  function validateStep(number) {
    const activeStep = steps.find((step) => Number(step.dataset.memberStep) === number);
    const fields = [...activeStep.querySelectorAll('input, select, textarea')];
    for (const field of fields) {
      if (!field.checkValidity()) {
        field.reportValidity();
        return false;
      }
    }
    return true;
  }

  $('#open-member-form').addEventListener('click', () => {
    shell.classList.add('is-open');
    shell.setAttribute('aria-hidden', 'false');
    showStep(1);
    shell.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  nextButton.addEventListener('click', () => {
    if (validateStep(1)) showStep(2);
  });
  backButton.addEventListener('click', () => showStep(1));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!validateStep(1) || !validateStep(2)) return;

    errorBox.hidden = true;
    submitButton.disabled = true;
    submitButton.textContent = 'Skickar till eBas…';

    try {
      const body = Object.fromEntries(new FormData(form).entries());
      const response = await fetch('/api/membership/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) {
        throw new Error(result.error || 'Det gick inte att skicka registreringen.');
      }
      form.hidden = true;
      success.hidden = false;
      shell.classList.add('is-complete');
      form.reset();
    } catch (error) {
      errorBox.textContent = error.message || 'Det gick inte att nå eBas just nu. Prova igen eller använd eBas vanliga registreringssida.';
      errorBox.hidden = false;
      errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = 'Skicka till eBas';
    }
  });

  // Keep the hosted eBas option in sync with the link configured by an admin.
  fetch('/api/settings', { credentials: 'same-origin', cache: 'no-store' })
    .then((response) => response.ok ? response.json() : null)
    .then((settings) => {
      if (!settings?.memberLink) return;
      const link = new URL(settings.memberLink, location.origin);
      if (link.protocol !== 'https:') return;
      document.querySelectorAll('[data-member-link]').forEach((anchor) => {
        anchor.href = link.href;
      });
    })
    .catch(() => {});
})();
