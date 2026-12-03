(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const form = $('#member-form');
  const shell = $('#member-form-shell');
  const openButton = $('#open-member-form');
  const closeButton = $('#member-close');
  const disabledNotice = $('#member-disabled-notice');
  const lookupButton = $('#member-lookup');
  const lookupMessage = $('#member-lookup-message');
  if (!form || !shell || !openButton || !closeButton || !disabledNotice) return;

  const steps = [...form.querySelectorAll('[data-member-step]')];
  const progress = $('#member-progress-fill');
  const stepLabel = $('#member-step-label');
  const errorBox = $('#member-error');
  const success = $('#member-success');
  const nextButton = $('#member-next');
  const backButton = $('#member-back');
  const submitButton = $('#member-submit');

  let registrationEnabled = true;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function showStep(number) {
    steps.forEach((step) => {
      const active = Number(step.dataset.memberStep) === number;
      if (active) {
        step.hidden = false;
        step.classList.remove('is-active');
        void step.offsetWidth;
        step.classList.add('is-active');
      } else {
        step.classList.remove('is-active');
        step.hidden = true;
      }
    });
    progress.style.width = number === 1 ? '50%' : '100%';
    stepLabel.textContent = 'Steg ' + number + ' av 2';
    errorBox.hidden = true;
    const target = number === 2 ? $('#member-ssn') : $('#member-firstname');
    target?.focus({ preventScroll: true });
  }

  function validateStep(number) {
    const activeStep = steps.find((step) => Number(step.dataset.memberStep) === number);
    for (const field of activeStep.querySelectorAll('input, select, textarea')) {
      if (!field.checkValidity()) {
        if (number === 2) showStep(2);
        field.reportValidity();
        field.focus({ preventScroll: true });
        return false;
      }
    }
    return true;
  }

  function openModal() {
    shell.classList.add('is-open');
    shell.setAttribute('aria-hidden', 'false');
    document.body.classList.add('member-modal-open');

    if (!registrationEnabled) {
      form.hidden = true;
      success.hidden = true;
      disabledNotice.hidden = false;
      shell.setAttribute('aria-labelledby', 'member-disabled-title');
      requestAnimationFrame(() => closeButton.focus({ preventScroll: true }));
      return;
    }

    disabledNotice.hidden = true;
    shell.setAttribute('aria-labelledby', form.hidden ? 'member-success-title' : 'member-dialog-title');
    if (!form.hidden && success.hidden) showStep(1);
    requestAnimationFrame(() => {
      (form.hidden ? closeButton : $('#member-firstname')).focus({ preventScroll: true });
    });
  }

  function closeModal() {
    if (!shell.classList.contains('is-open')) return;
    shell.classList.remove('is-open');
    shell.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('member-modal-open');
    openButton.focus({ preventScroll: true });
  }

  openButton.disabled = true;
  openButton.addEventListener('click', openModal);
  closeButton.addEventListener('click', closeModal);
  shell.querySelector('[data-member-close].member-modal-backdrop').addEventListener('click', closeModal);

  document.addEventListener('keydown', (event) => {
    if (!shell.classList.contains('is-open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = [...shell.querySelectorAll(focusableSelector)]
      .filter((element) => !element.closest('[hidden]'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  lookupButton?.addEventListener('click', () => {
    if (!lookupMessage) return;
    lookupMessage.textContent = 'Automatisk uppslagning via personnummer är ännu inte tillgänglig i den dokumenterade eBas-API-kopplingen. Vi skickar inte ditt personnummer till någon okänd tjänst. Fyll i namnuppgifterna manuellt eller använd eBas-länken.';
    lookupMessage.hidden = false;
  });

  nextButton.addEventListener('click', () => {
    if (validateStep(1)) showStep(2);
  });
  backButton.addEventListener('click', () => showStep(1));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!registrationEnabled || !validateStep(1) || !validateStep(2)) return;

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
        if (response.status === 503 && result.websiteRegistrationEnabled === false) {
          registrationEnabled = false;
          form.hidden = true;
          disabledNotice.hidden = false;
          shell.setAttribute('aria-labelledby', 'member-disabled-title');
        }
        throw new Error(result.error || 'Det gick inte att skicka registreringen.');
      }
      form.hidden = true;
      success.hidden = false;
      shell.setAttribute('aria-labelledby', 'member-success-title');
      shell.classList.add('is-complete');
      form.reset();
      $('#member-success-title')?.focus({ preventScroll: true });
    } catch (error) {
      errorBox.textContent = error.message || 'Det gick inte att nå eBas just nu. Prova igen eller använd eBas vanliga registreringssida.';
      if (!disabledNotice.hidden) errorBox.hidden = true;
      else {
        errorBox.hidden = false;
        errorBox.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
      }
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = 'Skicka till eBas';
    }
  });

  // Sync availability and the hosted eBas URL from the public, no-store settings endpoint.
  fetch('/api/settings', { credentials: 'same-origin', cache: 'no-store' })
    .then((response) => {
      if (!response.ok) throw new Error('Kunde inte läsa registreringsinställningarna.');
      return response.json();
    })
    .then((settings) => {
      registrationEnabled = settings.websiteRegistrationEnabled !== false;
      if (settings.memberLink) {
        const link = new URL(settings.memberLink, location.origin);
        if (link.protocol === 'https:') {
          document.querySelectorAll('[data-member-link]').forEach((anchor) => {
            anchor.href = link.href;
          });
        }
      }
      openButton.disabled = false;
      openButton.setAttribute('aria-label', registrationEnabled
        ? 'Registrera dig via webbplatsen'
        : 'Webbregistreringen är avstängd. Visa information om eBas-registrering.');
      openButton.classList.toggle('is-unavailable', !registrationEnabled);
    })
    .catch(() => {
      registrationEnabled = false;
      openButton.disabled = false;
      openButton.classList.add('is-unavailable');
      openButton.setAttribute('aria-label', 'Registreringsstatus kunde inte hämtas. Visa information om eBas-registrering.');
    });
})();
