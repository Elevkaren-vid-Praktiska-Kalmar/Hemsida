(async () => {
  try {
    const me = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (me.ok) return location.replace('/admin/');
    if (me.status === 503) {
      const d = await me.json().catch(() => ({}));
      const box = document.getElementById('err');
      box.textContent = d.error || 'Servern är inte redo.';
      box.hidden = false;
    }
  } catch {
    const box = document.getElementById('err');
    box.textContent = 'Kan inte nå servern. Kör sajten via "npm start" eller Netlify – inte genom att öppna filen direkt.';
    box.hidden = false;
  }
  const form = document.getElementById('login-form');
  const err = document.getElementById('err');
  document.getElementById('toggle-pw').addEventListener('click', (e) => {
    const f = form.password;
    f.type = f.type === 'password' ? 'text' : 'password';
    e.currentTarget.textContent = f.type === 'password' ? 'Visa' : 'Dölj';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const btn = form.querySelector('button');
    btn.disabled = true;
    try {
      if (!form.email.value || !form.password.value) throw new Error('Fyll i e-post och lösenord.');
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: form.email.value, password: form.password.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Inloggningen misslyckades.');
      location.href = '/admin/';
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      btn.disabled = false;
    }
  });
})();
