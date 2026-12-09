(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (d) => (d ? new Date(d).toLocaleString('sv-SE', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const toLocal = (d) => { const x = new Date(d); return isNaN(x) ? '' : new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const view = $('#view');
  let me = null;
  let analyticsRefreshTimer = null;
  const permissionInfo = [
    { key: 'dashboard', label: 'Översikt', hint: 'Se statistik och snabböversikt.' },
    { key: 'confessions', label: 'Confessions', hint: 'Förhandsgranska, godkänn, neka, redigera och radera anonyma texter.' },
    { key: 'gallery', label: 'Galleri', hint: 'Ladda upp, publicera, redigera och avpublicera bilder.' },
    { key: 'posts', label: 'Nyheter', hint: 'Skapa, ändra, publicera och radera nyheter.' },
    { key: 'board', label: 'Styrelsen', hint: 'Hantera personer och profilbilder.' },
    { key: 'messages', label: 'Meddelanden', hint: 'Läsa, markera och radera kontaktmeddelanden.' },
    { key: 'settings', label: 'Inställningar', hint: 'Ändra webbplatsens texter, länkar och bilder.' },
    { key: 'users', label: 'Vanliga användare', hint: 'Hantera vanliga webbplatskonton.' },
    { key: 'admin_manage', label: 'Hantera administratörer', hint: 'Ändra och radera andra adminkonton vars rättigheter du själv har.' },
    { key: 'admin_create', label: 'Skapa administratörer', hint: 'Skapa separata adminkonton och dela ut egna behörigheter.' },
    { key: 'membership', label: 'Medlemsregistrering', hint: 'Hantera eBas-länken, slå på eller av webbregistreringen och öppna eBas.' },
    { key: 'comments', label: 'Kommentarer', hint: 'Granska, dölj och återställ kommentarer.' },
    { key: 'reports', label: 'Rapporteringar', hint: 'Läs och behandla privata kommentarsrapporter. För att dölja kommentarer krävs också Kommentarsbehörighet.' },
    { key: 'moderation', label: 'Kontomoderering', hint: 'Utfärda varningar och spärrar från rapporter, granska överklaganden och häv kontoavstängningar. Rapporteringsbehörighet krävs för att utfärda beslut; kommentarsbehörighet för att ta bort eller återställa kommentarer.' },
    { key: 'avatars', label: 'Profilbilder', hint: 'Granska och ta bort olämpliga profilbilder.' },
    { key: 'sessions', label: 'Sessioner', hint: 'Granska och avsluta sessioner för hanterbara konton.' },
    { key: 'analytics', label: 'Webbplatsstatistik', hint: 'Se samlad statistik över besök, mest klickade länkar och ungefärlig besökstid.' },
  ];
  const hasPermission = (key) => me?.role === 'superadmin' || me?.permissions?.[key] === true;
  const permissionBadges = (u) => u.role === 'superadmin'
    ? '<span class="badge pub">Alla behörigheter</span>'
    : permissionInfo.filter((p) => u.permissions?.[p.key]).map((p) => `<span class="permission-tag">${esc(p.label)}</span>`).join('') || '<span class="muted small">Inga behörigheter</span>';


  async function api(url, method = 'GET', body) {
    const o = { method, headers: {}, credentials: 'same-origin' };
    if (body instanceof FormData) o.body = body;
    else if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    const r = await fetch(url, o);
    if (r.status === 401) { location.href = '/login.html'; throw new Error('Du är inte inloggad.'); }
    const contentType = r.headers.get('content-type') || 'okänd innehållstyp';
    const raw = await r.text();
    const jsonText = raw.replace(/^\uFEFF/, '').trim();
    let j = {};
    if (jsonText) {
      try { j = JSON.parse(jsonText); }
      catch {
        const detail = 'HTTP ' + r.status + ' (' + contentType + ')';
        const signature = Array.from(raw.slice(0, 12))
          .map((character) => character.codePointAt(0).toString(16))
          .join(' ') || 'tomt svar';
        throw new Error(r.ok
          ? 'API:et svarade inte med giltig JSON: ' + detail + '; ' + raw.length + ' tecken; startkodpunkter ' + signature + '.'
          : 'API-fel: ' + detail + '.');
      }
    }
    if (!r.ok) throw new Error(j.error || (r.status === 413 ? 'Filen är för stor.' : 'Något gick fel (HTTP ' + r.status + ').'));
    return j;
  }
  function toast(msg, bad) {
    const t = document.createElement('div');
    t.className = 'toast' + (bad ? ' bad' : '');
    t.textContent = msg;
    $('#toast').appendChild(t);
    setTimeout(() => t.remove(), 3800);
  }
  function modal(title, body, wide) {
    const root = $('#modal-root');
    root.innerHTML = `<div class="overlay"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Stäng">✕</button></div><div class="modal-body">${body}</div></div></div>`;
    const close = () => { root.innerHTML = ''; };
    $('[data-close]', root).onclick = close;
    $('.overlay', root).addEventListener('mousedown', (e) => { if (e.target.classList.contains('overlay')) close(); });
    return { el: $('.modal-body', root), close };
  }
  const guard = (btn, fn) => async (...a) => { btn && (btn.disabled = true); try { await fn(...a); } catch (e) { toast(e.message, true); } finally { btn && (btn.disabled = false); } };

  /* ---------- Bildfält ---------- */
  const imageField = (name, val, label) => `
    <div class="field imgf"><label>${label}</label><div class="imgf-row">
      <div class="imgf-prev">${val ? `<img src="${esc(val)}" alt="">` : '<span>Ingen bild</span>'}</div>
      <div><input type="hidden" name="${name}" value="${esc(val || '')}">
        <label class="btn btn-sm">Välj bild<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden></label>
        <button type="button" class="btn btn-sm" data-rm>Ta bort</button><div class="hint">JPG, PNG, WEBP eller GIF · stora bilder förminskas automatiskt</div></div>
    </div></div>`;
  function bindImages(root) {
    $$('.imgf', root).forEach((f) => {
      const inp = $('input[type=hidden]', f), file = $('input[type=file]', f), prev = $('.imgf-prev', f);
      const set = (u) => { inp.value = u; prev.innerHTML = u ? `<img src="${esc(u)}" alt="">` : '<span>Ingen bild</span>'; };
      file.onchange = async () => {
        if (!file.files[0]) return;
        try { set(await uploadFile(file.files[0])); toast('Bilden laddades upp.'); }
        catch (e) { toast(e.message, true); }
        file.value = '';
      };
      $('[data-rm]', f).onclick = () => set('');
    });
  }
  // Förminskar stora bilder i webbläsaren (max 1800 px) så att de laddas upp snabbt och får plats i databasen
  async function prepImage(file) {
    if (file.type === 'image/gif' && file.size < 3e6) return file;
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.size < 1.2e6) return file;
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      const ctx = c.getContext('2d');
      const png = file.type === 'image/png' && file.size < 1.5e6;
      if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(bmp, 0, 0, c.width, c.height);
      const type = png ? 'image/png' : 'image/jpeg';
      const blob = await new Promise((r) => c.toBlob(r, type, 0.86));
      return blob ? new File([blob], png ? 'bild.png' : 'bild.jpg', { type }) : file;
    } catch { return file; }
  }
  async function uploadFile(file) {
    const f = await prepImage(file);
    if (f.size > 3.4 * 1024 * 1024) throw new Error('Bilden är för stor. Välj en mindre bild.');
    const fd = new FormData(); fd.append('image', f);
    return (await api('/api/admin/upload', 'POST', fd)).url;
  }

  /* ---------- Vyer ---------- */
  const routes = {};

  routes.dashboard = async () => {
    const s = await api('/api/admin/stats');
    const stat = (n, l, h) => `<a class="stat" href="${h}"><b>${n}</b><span>${l}</span></a>`;
    view.innerHTML = `
      <div class="page-head"><div><h1>Översikt</h1><p class="muted">Välkommen tillbaka, ${esc(me.name)}.</p></div>${hasPermission('posts') ? '<a class="btn btn-primary" href="#editor/new">+ Ny nyhet</a>' : ''}</div>
      <div class="stats">${hasPermission('posts') ? stat(s.published, 'Publicerade nyheter', '#posts') + stat(s.drafts, 'Utkast', '#posts') : ''}${hasPermission('board') ? stat(s.members, 'I styrelsen', '#board') : ''}${hasPermission('messages') ? stat(s.unread, 'Olästa meddelanden', '#messages') : ''}${hasPermission('users') ? stat(s.users, 'Inloggningar', '#users') : ''}</div>
      <div class="grid2">
        <section class="card"><h2>Senast ändrade nyheter</h2>
          ${s.recent.length ? `<table><tbody>${s.recent.map((p) => `<tr><td>${hasPermission('posts') ? `<a href="#editor/${p._id}"><strong>${esc(p.title)}</strong></a>` : `<strong>${esc(p.title)}</strong>`}</td><td>${badge(p)}</td><td class="muted small">${fmt(p.publishedAt)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Inga nyheter ännu.</p>'}
        </section>
        <section class="card"><h2>Snabbval</h2><div style="display:grid;gap:10px;margin-top:12px">
          ${hasPermission('posts') ? '<a class="btn" href="#editor/new">✎ Skriv en nyhet</a>' : ''}${hasPermission('board') ? '<a class="btn" href="#board">☺ Redigera styrelsen</a>' : ''}
          ${hasPermission('settings') ? '<a class="btn" href="#settings">⚙ Inställningar</a>' : ''}${hasPermission('users') ? '<a class="btn" href="#users">⚿ Användare &amp; behörigheter</a>' : ''}<a class="btn" href="/" target="_blank" rel="noopener">↗ Visa webbplatsen</a></div></section>
      </div>`;
  };

  const badge = (p) => p.status === 'published' ? (new Date(p.publishedAt) > new Date() ? '<span class="badge sched">Schemalagd</span>' : '<span class="badge pub">Publicerad</span>') : '<span class="badge draft">Utkast</span>';

  routes.posts = async () => {
    const posts = await api('/api/admin/posts');
    view.innerHTML = `
      <div class="page-head"><div><h1>Nyheter</h1><p class="muted">Skapa, redigera och publicera nyheter.</p></div><a class="btn btn-primary" href="#editor/new">+ Ny nyhet</a></div>
      <section class="card">${posts.length ? `<table><thead><tr><th>Rubrik</th><th>Kategori</th><th>Status</th><th>Datum</th><th></th></tr></thead><tbody>
      ${posts.map((p) => `<tr data-id="${p._id}" data-status="${p.status}"><td><a href="#editor/${p._id}"><strong>${esc(p.title)}</strong></a></td><td>${esc(p.category)}</td><td>${badge(p)}</td><td class="muted small">${fmt(p.publishedAt)}</td>
        <td><div class="actions">${p.status === 'published' ? `<a class="btn btn-sm" href="/nyheter/${esc(p.slug)}" target="_blank" rel="noopener">Visa</a>` : ''}
        <a class="btn btn-sm" href="#editor/${p._id}">Redigera</a>
        <button class="btn btn-sm" data-toggle>${p.status === 'published' ? 'Avpublicera' : 'Publicera'}</button>
        <button class="btn btn-sm btn-danger" data-del>Radera</button></div></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Inga nyheter ännu. Skapa din första!</p>'}</section>`;
    view.onclick = async (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const id = tr.dataset.id;
      try {
        if (e.target.closest('[data-toggle]')) { await api(`/api/admin/posts/${id}/status`, 'PATCH', { status: tr.dataset.status === 'published' ? 'draft' : 'published' }); toast('Status uppdaterad.'); routes.posts(); }
        if (e.target.closest('[data-del]') && confirm('Radera nyheten permanent?')) { await api('/api/admin/posts/' + id, 'DELETE'); toast('Nyheten raderades.'); routes.posts(); }
      } catch (er) { toast(er.message, true); }
    };
  };

  routes.editor = async (id) => {
    const isNew = !id || id === 'new';
    const p = isNew ? { title: '', summary: '', content: '', image: '', category: 'Nyheter', status: 'draft', publishedAt: new Date().toISOString() } : await api('/api/admin/posts/' + id);
    const known = await api('/api/posts?limit=1').then((d) => d.categories).catch(() => []);
    const cats = [...new Set(['Nyheter', 'Evenemang', 'Elevinflytande', 'Information', ...known, p.category])];
    view.onclick = null;
    view.innerHTML = `
      <div class="page-head"><div><h1>${isNew ? 'Ny nyhet' : 'Redigera nyhet'}</h1></div><a class="btn" href="#posts">← Tillbaka</a></div>
      <form id="pf" class="card" novalidate>
        <div class="field"><label>Rubrik</label><input name="title" maxlength="200" required value="${esc(p.title)}"></div>
        <div class="field"><label>Sammanfattning</label><textarea name="summary" maxlength="500">${esc(p.summary)}</textarea><div class="hint">Visas på startsidan och i nyhetslistan.</div></div>
        <div class="row2">
          <div class="field"><label>Kategori</label><input name="category" list="cats" maxlength="50" value="${esc(p.category)}"><datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
          <div class="field"><label>Publiceringsdatum</label><input type="datetime-local" name="publishedAt" value="${toLocal(p.publishedAt)}"><div class="hint">Datum i framtiden = schemalagd publicering.</div></div>
        </div>
        <div class="row2"><div class="field"><label>Status</label><select name="status"><option value="draft" ${p.status === 'draft' ? 'selected' : ''}>Utkast</option><option value="published" ${p.status === 'published' ? 'selected' : ''}>Publicerad</option></select></div><div></div></div>
        ${imageField('image', p.image, 'Omslagsbild')}
        <div class="field"><label>Artikelinnehåll</label>
          <div class="toolbar" id="tb">
            <button type="button" data-c="bold" title="Fet"><b>B</b></button><button type="button" data-c="italic" title="Kursiv"><em>I</em></button><button type="button" data-c="underline" title="Understruken"><u>U</u></button><i></i>
            <button type="button" data-b="h2">Rubrik</button><button type="button" data-b="h3">Underrubrik</button><button type="button" data-b="p">Text</button><i></i>
            <button type="button" data-c="insertUnorderedList">• Lista</button><button type="button" data-c="insertOrderedList">1. Lista</button><button type="button" data-b="blockquote">❝ Citat</button><i></i>
            <button type="button" data-link>🔗 Länk</button><button type="button" data-img>🖼 Bild</button><button type="button" data-c="insertHorizontalRule">―</button><button type="button" data-c="removeFormat">Rensa</button>
            <input type="file" id="ed-img" accept="image/*" hidden>
          </div>
          <div class="editor" id="content" contenteditable="true">${p.content}</div>
        </div>
        <div class="form-actions">
          <button type="button" class="btn" data-save="draft">Spara utkast</button>
          <button type="button" class="btn btn-ok" data-save="published">${p.status === 'published' ? 'Spara & publicerad' : 'Publicera'}</button>
          <button type="button" class="btn" id="preview">👁 Förhandsgranska</button>
        </div>
      </form>`;
    const form = $('#pf'), ed = $('#content');
    bindImages(form);
    document.execCommand('defaultParagraphSeparator', false, 'p');
    ed.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain')); });
    $('#tb').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
    $('#tb').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      ed.focus();
      if (b.dataset.c) document.execCommand(b.dataset.c);
      else if (b.dataset.b) document.execCommand('formatBlock', false, b.dataset.b);
      else if ('link' in b.dataset) { const u = prompt('Länkadress (https://…):'); if (u && /^(https?:\/\/|mailto:|\/)/i.test(u)) document.execCommand('createLink', false, u); else if (u) toast('Ogiltig länk.', true); }
      else if ('img' in b.dataset) $('#ed-img').click();
    });
    $('#ed-img').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const url = await uploadFile(f); ed.focus(); document.execCommand('insertImage', false, url); } catch (er) { toast(er.message, true); }
      e.target.value = '';
    };
    const collect = (status) => ({
      title: form.title.value.trim(), summary: form.summary.value.trim(), category: form.category.value.trim(),
      publishedAt: form.publishedAt.value ? new Date(form.publishedAt.value).toISOString() : new Date().toISOString(),
      status: status || form.status.value, image: form.image.value, content: ed.innerHTML,
    });
    $$('[data-save]', form).forEach((b) => b.onclick = guard(b, async () => {
      const d = collect(b.dataset.save);
      if (!d.title) throw new Error('Rubrik krävs.');
      if (isNew) await api('/api/admin/posts', 'POST', d); else await api('/api/admin/posts/' + id, 'PUT', d);
      toast(d.status === 'published' ? 'Nyheten är sparad och publicerad.' : 'Utkastet är sparat.');
      location.hash = '#posts';
    }));
    $('#preview').onclick = () => {
      const d = collect();
      modal('Förhandsgranskning', `<article class="preview">${d.image ? `<img class="pv-img" src="${esc(d.image)}" alt="">` : ''}
        <p class="muted small">${esc(d.category)} · ${new Date(d.publishedAt).toLocaleDateString('sv-SE', { dateStyle: 'long' })}</p>
        <h1>${esc(d.title || 'Rubrik saknas')}</h1><p class="lead">${esc(d.summary)}</p><div class="body">${d.content}</div></article>`, true);
    };
  };

  routes.board = async () => {
    // Render the page header and add button before requesting the current list.
    // A failed GET must never prevent an administrator from opening the create form.
    view.innerHTML = '<div class="page-head"><div><h1>Styrelsehantering</h1><p class="muted">Hantera styrelsens offentliga presentation, bilder och ordning.</p></div><button class="btn btn-primary" id="add">+ Lägg till person</button></div>' +
      '<section class="card board-overview"><div><strong id="board-count">–</strong><span>Styrelsemedlemmar</span></div><div class="field"><label for="board-search">Sök styrelsemedlem</label><input id="board-search" type="search" placeholder="Namn eller befattning" disabled></div><a class="btn btn-sm" href="/styrelsen.html" target="_blank" rel="noopener">Visa offentlig sida ↗</a></section><div id="board-list"><section class="card muted">Hämtar styrelsen…</section></div>';

    const form = (m = {}) =>
      '<form id="mf" novalidate>' +
        '<div class="field"><label>Namn</label><input name="name" required maxlength="120" value="' + esc(m.name || '') + '"></div>' +
        '<div class="field"><label>Befattning</label><input name="role" required maxlength="120" value="' + esc(m.role || '') + '"></div>' +
        '<div class="field"><label>E-postadress</label><input name="email" type="email" value="' + esc(m.email || '') + '"><div class="hint">Lämna tomt om e-postadress saknas.</div></div>' +
        imageField('image', m.image, 'Profilbild') +
        '<button class="btn btn-primary" type="submit">Spara</button></form>';

    const open = (m) => {
      const md = modal(m ? 'Redigera person' : 'Lägg till person', form(m));
      const f = $('#mf', md.el);
      bindImages(f);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const b = $('button[type=submit]', f);
        b.disabled = true;
        try {
          const d = { name: f.name.value, role: f.role.value, email: f.email.value, image: f.image.value };
          if (m) await api('/api/admin/members/' + m._id, 'PUT', d);
          else await api('/api/admin/members', 'POST', d);
          md.close();
          toast('Sparat.');
          routes.board();
        } catch (er) {
          toast(er.message, true);
          b.disabled = false;
        }
      };
    };

    // This is available immediately, even while the list request is still running.
    $('#add').onclick = () => open();

    let list;
    try {
      // Board details are public on the site; read from the same endpoint used by /styrelsen.
      // All edits still go through the permission-protected /api/admin/members routes.
      const response = await api('/api/board');
      list = Array.isArray(response)
        ? response
        : Array.isArray(response?.members)
          ? response.members
          : Array.isArray(response?.data)
            ? response.data
            : null;

      if (!list) {
        const shape = response === null
          ? 'null'
          : typeof response === 'object'
            ? 'objekt med fälten: ' + (Object.keys(response).join(', ') || 'inga')
            : typeof response;
        throw new Error('API:et returnerade inte en lista utan ' + shape + '.');
      }
    } catch (e) {
      $('#board-list').innerHTML = '<section class="card">' +
        '<strong>Styrelselistan kunde inte hämtas.</strong>' +
        '<p class="muted">Du kan fortfarande öppna formuläret med knappen ”Lägg till person”. Om sparningen också misslyckas visas ett separat fel.</p>' +
        '<p class="muted small">' + esc(e.message) + '</p>' +
        '<button type="button" class="btn btn-sm" id="retry-board">Försök hämta listan igen</button>' +
        '</section>';
      $('#retry-board').onclick = () => routes.board();
      return;
    }

    view.onclick = async (e) => {
      const card = e.target.closest('.member');
      if (!card) return;
      const idx = list.findIndex((x) => String(x._id) === card.dataset.id);
      if (idx < 0) return;
      const m = list[idx];
      try {
        if (e.target.closest('[data-edit]')) open(m);
        if (e.target.closest('[data-del]') && confirm('Ta bort ' + m.name + ' från styrelsen?')) {
          await api('/api/admin/members/' + m._id, 'DELETE');
          toast('Personen togs bort.');
          routes.board();
        }
        const dir = e.target.closest('[data-up]') ? -1 : e.target.closest('[data-down]') ? 1 : 0;
        if (dir && idx + dir >= 0 && idx + dir < list.length) {
          const ids = list.map((x) => x._id);
          [ids[idx], ids[idx + dir]] = [ids[idx + dir], ids[idx]];
          await api('/api/admin/members/reorder', 'PUT', { ids });
          routes.board();
        }
      } catch (er) {
        toast(er.message, true);
      }
    };

    const members = list.map((m, i) =>
      '<div class="card member" data-id="' + esc(m._id) + '">' +
        '<img src="' + esc(m.image || '/images/placeholder-person.svg') + '" alt="">' +
        '<div><strong>' + esc(m.name) + '</strong><div class="muted">' + esc(m.role) + '</div><div class="muted small">' + esc(m.email || 'E-postadress saknas') + '</div></div>' +
        '<div class="actions">' +
          '<button class="icon-btn" data-up ' + (i === 0 ? 'disabled' : '') + ' aria-label="Flytta upp">↑</button>' +
          '<button class="icon-btn" data-down ' + (i === list.length - 1 ? 'disabled' : '') + ' aria-label="Flytta ned">↓</button>' +
          '<button class="btn btn-sm" data-edit>Redigera</button>' +
          '<button class="btn btn-sm btn-danger" data-del>Ta bort</button>' +
        '</div></div>'
    ).join('');
    const boardList=$('#board-list'); if(!boardList)return;
    boardList.innerHTML = members || '<div class="card muted">Inga personer ännu.</div>';
    const search=$('#board-search'); $('#board-count').textContent=String(list.length); search.disabled=false;
    search.oninput=()=>{const term=search.value.trim().toLocaleLowerCase('sv-SE');$$('.member',boardList).forEach(card=>{const m=list.find(x=>String(x._id)===card.dataset.id);card.hidden=![m?.name,m?.role,m?.email].some(v=>String(v||'').toLocaleLowerCase('sv-SE').includes(term));});};
  };

  routes.users = async (arg) => {
    const canAdmin=hasPermission('admin_manage'), canCreate=hasPermission('admin_create'), canUsers=hasPermission('users');
    const kind = (arg==='admin'||!canUsers)&&(canAdmin||canCreate)?'admin':'user';
    const adminTab = kind === 'admin';
    const users = adminTab&&!canAdmin?[]:await api('/api/admin/users?kind='+kind);
    view.innerHTML = `
      <div class="page-head">
        <div><h1>Användarhantering</h1><p class="muted">Hantera webbplatsens konton, kontaktuppgifter och administratörer.</p></div>
        ${adminTab && canCreate ? '<button class="btn btn-primary" id="add">+ Skapa administratör</button>' : ''}
      </div>
      <nav class="account-tabs" aria-label="Kontotyp">${canUsers?'<a href="#users/user" class="'+(!adminTab?'active':'')+'">Vanliga användare</a>':''}${canAdmin||canCreate?'<a href="#users/admin" class="'+(adminTab?'active':'')+'" '+(adminTab?'aria-current="page"':'')+'>Administratörer</a>':''}</nav>
      <section class="card users-intro">
        <div class="users-intro-icon">⚿</div>
        <div><strong>${adminTab?'Separata administratörskonton':'Självregistrerade webbplatskonton'}</strong><p class="muted small">${adminTab?'Skapa ett separat konto för den som ska administrera webbplatsen.':'Vanliga användare har ingen administratörsåtkomst och kan inte befordras från denna vy.'}</p></div>
      </section>
      <section class="card">
        <div class="account-filter"><div class="field"><label for="user-search">Sök konto</label><input id="user-search" type="search" placeholder="Namn, e-post, telefon eller klass"></div><span class="muted small" id="user-count">${users.length} konton</span></div>
        <div class="users-table-wrap"><table><thead><tr><th>Användare</th><th>Telefon / klass</th><th>Behörigheter</th><th>Skapad</th><th></th></tr></thead><tbody>
        ${users.map((u) => `<tr data-id="${u._id}">
          <td><strong>${esc(u.name)}</strong> ${u._id === me.id ? '<span class="badge pub">Du</span>' : ''}<div class="muted small">${esc(u.email)}</div>
          ${u.role === 'superadmin' ? '<div class="muted small">Huvudadministratör</div>' : ''}</td>
          <td><div>${esc(u.phone||'–')}</div><span class="muted small">${esc(u.schoolClass||'–')}</span></td>
          <td><div class="permission-tags">${permissionBadges(u)}</div><span class="muted small">${u.selfRegistered?'Självregistrerad':'Skapad av admin'}</span></td>
          <td class="muted small">${fmt(u.createdAt)}</td>
          <td><div class="actions"><button class="btn btn-sm" data-edit>Redigera</button>${hasPermission('analytics')?'<button class="btn btn-sm" data-account-analytics>Statistik</button>':''}${u._id === me.id || u.role === 'superadmin' ? '' : '<button class="btn btn-sm btn-danger" data-del>Ta bort</button>'}</div></td>
        </tr>`).join('')}</tbody></table></div>
        ${adminTab&&!canAdmin?'<p class="muted">Du kan skapa administratörer men saknar behörighet att lista eller hantera befintliga administratörer.</p>':users.length?'':'<p class="muted">Det finns inga användare ännu.</p>'}
      </section>`;
    const open = (u) => {
      const editable = permissionInfo.filter((p) => hasPermission(p.key));
      const permissionFields = !adminTab ? '' : (!u || u.role !== 'superadmin'
        ? (u && u._id === me.id
          ? '<div class="permission-note">Du kan inte ändra dina egna behörigheter.</div>'
          : `<div class="permission-grid">${editable.map((p) => `
              <label class="permission-choice">
                <input type="checkbox" name="permission" value="${p.key}" ${u?.permissions?.[p.key] ? 'checked' : ''}>
                <span><strong>${esc(p.label)}</strong><small>${esc(p.hint)}</small></span>
              </label>`).join('')}</div>
            <p class="hint">Du kan bara dela ut de behörigheter du själv har. Välj minst en administrativ behörighet. Skapa alltid ett separat konto efter identitetskontroll.</p>`)
        : '<div class="permission-note">Huvudadministratören har alltid full behörighet.</div>');
      const md = modal(u ? 'Redigera konto' : 'Skapa administratör', `
        <form id="uf" novalidate>
          <div class="field"><label>Namn</label><input name="name" maxlength="100" required value="${esc(u?.name || '')}"></div>
          <div class="row2"><div class="field"><label>Förnamn</label><input name="firstName" maxlength="60" value="${esc(u?.firstName||'')}"></div><div class="field"><label>Efternamn</label><input name="lastName" maxlength="60" value="${esc(u?.lastName||'')}"></div></div>
          <div class="row2"><div class="field"><label>Telefon</label><input name="phone" type="tel" maxlength="40" value="${esc(u?.phone||'')}"></div><div class="field"><label>Klass</label><input name="schoolClass" maxlength="40" value="${esc(u?.schoolClass||'')}"></div></div>
          <div class="field"><label>E-post (användarnamn)</label><input name="email" type="email" required value="${esc(u?.email || '')}"></div>
          <div class="field"><label>${u ? 'Nytt lösenord' : 'Lösenord'}</label><input name="password" type="password" autocomplete="new-password" ${u ? '' : 'required'}><div class="hint">${u ? 'Lämna tomt för att behålla nuvarande lösenord. ' : ''}Minst 10 tecken.</div></div>
          ${adminTab?'<div class="field"><label>Åtkomst i adminpanelen</label>'+permissionFields+'</div>':''}
          <button class="btn btn-primary" type="submit">Spara användare</button>
        </form>`);
      const f = $('#uf', md.el);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const b = $('button[type=submit]', f); b.disabled = true;
        try {
          const d = { name: f.name.value, email: f.email.value, firstName:f.firstName.value,lastName:f.lastName.value,phone:f.phone.value,schoolClass:f.schoolClass.value };
          if (f.password.value) d.password = f.password.value;
          const fields = $$('input[name="permission"]', f);
          if (fields.length) {
            d.permissions = {};
            fields.forEach((field) => { d.permissions[field.value] = field.checked; });
          }
          if (u) await api('/api/admin/users/' + u._id, 'PUT', d);
          else await api('/api/admin/users', 'POST', {...d,kind:'admin'});
          md.close(); toast('Kontot är sparat.'); routes.users(kind);
        } catch (er) { toast(er.message, true); b.disabled = false; }
      };
    };
    const add=$('#add');if(add)add.onclick=()=>open();
    $('#user-search').oninput = (e) => {
      const term=e.target.value.trim().toLocaleLowerCase('sv-SE'); let count=0;
      $$('tr[data-id]',view).forEach(tr=>{
        const u=users.find(x=>x._id===tr.dataset.id);
        const match=[u?.name,u?.email,u?.phone,u?.schoolClass].some(v=>String(v||'').toLocaleLowerCase('sv-SE').includes(term));
        tr.hidden=!match;if(match)count++;
      });
      $('#user-count').textContent=count+' konton';
    };
    view.onclick = async (e) => {
      const tr = e.target.closest('tr[data-id]'); if (!tr) return;
      const u = users.find((x) => x._id === tr.dataset.id);
      if (!u) return;
      try {
        if (e.target.closest('[data-edit]')) open(u);
        if (e.target.closest('[data-account-analytics]')) {
          const d=await api('/api/admin/users/'+u._id+'/analytics');
          modal('Kontots frivilliga statistik','<p class="muted">'+(d.enabled?'Insamling aktiverad.':'Insamling avstängd.')+'</p><p>Endast de senaste 30 dagarnas kontostatistik visas. Användaren kan radera den själv.</p><table><thead><tr><th>Datum</th><th>Visningar</th><th>Klick</th><th>Sekunder</th></tr></thead><tbody>'+d.rows.map(row=>'<tr><td>'+esc(row.day)+'</td><td>'+Number(row.pageViews)+'</td><td>'+Number(row.clicks)+'</td><td>'+Number(row.seconds)+'</td></tr>').join('')+'</tbody></table>'+(d.rows.length?'':'<p>Ingen statistik sparad.</p>'),true);
        }
        if (e.target.closest('[data-del]') && confirm(`Ta bort användaren ${u.email}? Personen förlorar åtkomsten direkt.`)) {
          await api('/api/admin/users/' + u._id, 'DELETE');
          toast('Kontot togs bort.'); routes.users(kind);
        }
      } catch (er) { toast(er.message, true); }
    };
  };

  routes.analytics = async () => {
    if (analyticsRefreshTimer) clearInterval(analyticsRefreshTimer);
    view.innerHTML = `
      <div class="page-head"><div><h1>Webbplatsstatistik</h1><p class="muted">Integritetsvänlig statistik från besökare som aktivt har tackat ja till analys.</p></div></div>
      <section class="card analytics-toolbar">
        <label for="analytics-range">Visa period</label>
        <select id="analytics-range">
          <option value="24h">Senaste 24 timmarna</option>
          <option value="7d" selected>Senaste 7 dagarna</option>
          <option value="30d">Senaste 30 dagarna</option>
          <option value="1y">Senaste året</option>
          <option value="2y">Senaste 2 åren</option>
        </select>
        <button type="button" class="btn btn-sm" id="analytics-export">Exportera vald period</button>
        ${me.role === 'superadmin' ? '<button type="button" class="btn btn-sm" id="analytics-toggle" disabled>Ändra insamling</button><button type="button" class="btn btn-sm" id="analytics-reset">Radera all statistik</button>' : ''}
        <span class="analytics-live-dot" aria-hidden="true"></span>
        <p id="analytics-live" class="analytics-live" role="status" aria-live="polite">Ansluter till statistik…</p>
      </section>
      <div id="analytics-content" aria-live="polite"><section class="card"><p class="muted">Hämtar statistik…</p></section></div>
      <p class="analytics-footnote">Den här översikten gäller ej inloggade besökare som har valt ”Tillåt alla”. Kontostatistik är separat och kan visas under Användare. Antal besökare är uppskattade webbläsare, inte verifierade personer. Längre perioder summerar unika webbläsare per dag. Administrationssidor och inloggningar räknas aldrig med.</p>`;
    const range = $('#analytics-range');
    const content = $('#analytics-content');
    const live = $('#analytics-live');
    let busy = false;
    let lastData = null;
    const duration = (seconds) => {
      if (!seconds) return '–';
      const mins = Math.floor(seconds / 60);
      const secs = seconds % 60;
      return mins ? `${mins} min ${secs} sek` : `${secs} sek`;
    };
    const list = (items, empty) => items.length
      ? `<ol class="analytics-list">${items.map((item) => `<li><span>${esc(item.label)}</span><strong>${Number(item.count).toLocaleString('sv-SE')}</strong></li>`).join('')}</ol>`
      : `<p class="muted small">${empty}</p>`;
    const load = async () => {
      if (busy || !document.body.contains(content)) return;
      busy = true;
      try {
        const d = await api('/api/admin/analytics?range=' + encodeURIComponent(range.value));
        lastData = d;
        const toggle = $('#analytics-toggle');
        if (toggle) { toggle.disabled = false; toggle.textContent = d.enabled ? 'Pausa insamling' : 'Starta insamling'; }
        content.innerHTML = `
          <div class="analytics-stats">
            <section class="card analytics-stat"><span>Sidvisningar</span><strong>${d.pageViews.toLocaleString('sv-SE')}</strong><small>Totalt under vald period</small></section>
            <section class="card analytics-stat"><span>${esc(d.visitorMetric)}</span><strong>${d.uniqueVisitors.toLocaleString('sv-SE')}</strong><small>Endast besökare med analys-samtycke</small></section>
            <section class="card analytics-stat"><span>Genomsnittlig aktiv tid</span><strong>${duration(d.averageDurationSeconds)}</strong><small>Uppskattning per sidbesök</small></section>
          </div>
          <div class="analytics-columns">
            <section class="card"><h2>Mest besökta sidor</h2>${list(d.topPages, 'Ingen sidstatistik ännu.')}</section>
            <section class="card"><h2>Mest klickade länkar</h2>${list(d.topLinks, 'Inga länkklick registrerade ännu.')}</section>
          </div>
          <section class="card analytics-duration-card"><h2>Genomsnittlig aktiv tid per sida</h2>${d.averageDurationByPage.length ? `<ol class="analytics-list">${d.averageDurationByPage.map((item) => `<li><span>${esc(item.label)} <small class="muted">· ${item.samples} mätningar</small></span><strong>${duration(item.seconds)}</strong></li>`).join('')}</ol>` : '<p class="muted small">Ingen tidsstatistik ännu.</p>'}</section>`;
        live.textContent = '● Live · Senast uppdaterad ' + new Date(d.refreshedAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' · uppdateras automatiskt var 30:e sekund';
      } catch (error) {
        live.textContent = 'Statistiken kunde inte uppdateras: ' + error.message;
      } finally {
        busy = false;
      }
    };
    $('#analytics-export').onclick = () => {
      if (!lastData || lastData.range !== range.value) return toast('Vänta tills vald period laddats.', true);
      const url = URL.createObjectURL(new Blob([JSON.stringify(lastData,null,2)],{type:'application/json'}));
      const a = document.createElement('a'); a.href=url; a.download='webbplatsstatistik-'+range.value+'.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    const toggle = $('#analytics-toggle');
    if (toggle) toggle.onclick = guard(toggle, async () => {
      if (!lastData) return;
      await api('/api/admin/analytics/settings','PUT',{enabled:!lastData.enabled}); toast('Inställningen sparades.'); await load();
    });
    const reset = $('#analytics-reset');
    if (reset) reset.onclick = () => {
      const box = modal('Radera all webbplatsstatistik','<p>Tar bort alla dagsvärden, kortlivade analysuppgifter och kontostatistik permanent. Ny statistik kan samlas in igen om insamlingen är aktiv.</p><div class="field"><label for="reset-confirm">Skriv RADERA STATISTIK</label><input id="reset-confirm" autocomplete="off"></div><button type="button" class="btn btn-primary" id="reset-now" disabled>Radera permanent</button>');
      const input = $('#reset-confirm',box.el), button = $('#reset-now',box.el);
      input.oninput = () => { button.disabled = input.value !== 'RADERA STATISTIK'; };
      button.onclick = guard(button,async () => {
        await api('/api/admin/analytics','DELETE',{confirmation:input.value}); lastData=null; box.close(); toast('All webbplatsstatistik har raderats.'); await load();
      });
    };
    range.addEventListener('change', load);
    await load();
    analyticsRefreshTimer = setInterval(load, 30000);
  };

  routes.membership = async () => {
    const settings = await api('/api/admin/membership');
    view.innerHTML = `
      <div class="page-head"><div><h1>Medlemsregistrering</h1><p class="muted">Hantera hur elever registrerar sig och öppna eBas för medlemsgranskning.</p></div></div>
      <section class="card">
        <h2>Granska nya medlemmar i eBas</h2>
        <p class="muted">När någon registrerar sig via webbplatsen skickas uppgifterna direkt till eBas. Webbplatsen sparar ingen kopia. Granskning, godkännande och medlemslista hanteras i eBas.</p>
        <a class="btn btn-primary" href="https://ebas.sverigeselevkarer.se/" target="_blank" rel="noopener noreferrer">Öppna eBas ↗</a>
      </section>
      <form id="membership-settings">
        <section class="card">
          <h2>Registrering på webbplatsen</h2>
          <label class="membership-toggle" for="websiteRegistrationEnabled">
            <input id="websiteRegistrationEnabled" name="websiteRegistrationEnabled" type="checkbox" ${settings.websiteRegistrationEnabled !== false ? 'checked' : ''}>
            <span class="membership-toggle__track" aria-hidden="true"><span></span></span>
            <span class="membership-toggle__copy"><strong>Aktivera webbregistrering</strong><small>Om funktionen är avstängd visas ett meddelande med länken till eBas i stället.</small></span>
          </label>
        </section>
        <section class="card">
          <h2>eBas-registrering</h2>
          <div class="field"><label>Länk till eBas vanliga registreringssida</label><input name="memberLink" type="url" required value="${esc(settings.memberLink || '')}"></div>
          <p class="hint">Elever kan alltid gå vidare till den vanliga registreringen hos eBas. Länken visas även om webbregistreringen stängs av.</p>
        <button class="btn btn-primary" type="submit">Spara inställningar</button>
        </section>
      </form>`;
    const form = $('#membership-settings');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const button = $('button[type=submit]', form);
      button.disabled = true;
      try {
        await api('/api/admin/membership', 'PUT', {
          memberLink: form.memberLink.value,
          websiteRegistrationEnabled: form.websiteRegistrationEnabled.checked,
        });
        toast('Inställningarna för medlemsregistreringen är sparade.');
      } catch (error) {
        toast(error.message, true);
      } finally {
        button.disabled = false;
      }
    };
  };

  routes.settings = async () => {
    const s = await api('/api/admin/settings');
    let hero = [...(s.heroImages || [])];
    view.onclick = null;
    view.innerHTML = `
      <div class="page-head"><div><h1>Inställningar</h1><p class="muted">Texter, länkar och bilder som används på webbplatsen.</p></div></div>
      <form id="sf" novalidate>
        <section class="card"><h2>Startsidans hero</h2>
          <div class="field"><label>Rubrik</label><input name="heroTitle" maxlength="200" value="${esc(s.heroTitle)}"></div>
          <div class="field"><label>Underrubrik</label><textarea name="heroSubtitle">${esc(s.heroSubtitle)}</textarea></div>
          <div class="field"><label>Bildspel (bilder från skolaktiviteter)</label><div class="hero-imgs" id="hero-imgs"></div>
            <p class="hint">Ladda upp liggande bilder (helst minst 1600 px breda). Utan bilder visas elevkårens emblem.</p>
            <label class="btn btn-sm">+ Lägg till bild<input type="file" id="hero-up" accept="image/*" hidden></label></div></section>
        <section class="card"><h2>Om elevkåren</h2><div class="field"><label>Presentationstext</label><textarea name="aboutText" style="min-height:120px">${esc(s.aboutText)}</textarea></div></section>
        <section class="card"><h2>Kontaktuppgifter</h2>
          <div class="row2"><div class="field"><label>E-post</label><input name="contactEmail" type="email" value="${esc(s.contactEmail)}"></div><div class="field"><label>Telefon</label><input name="phone" value="${esc(s.phone)}"></div></div>
          <div class="field"><label>Adress</label><input name="address" value="${esc(s.address)}"></div>
          <div class="row2"><div class="field"><label>Instagram (länk)</label><input name="instagram" type="url" placeholder="https://instagram.com/…" value="${esc(s.instagram)}"></div><div class="field"><label>Facebook (länk)</label><input name="facebook" type="url" value="${esc(s.facebook)}"></div></div>
          <div class="field"><label>TikTok (länk)</label><input name="tiktok" type="url" value="${esc(s.tiktok)}"></div></section>
          <section class="card"><h2>Informationspopup</h2>
          <p class="muted">Avstängd som standard. Visas högst en gång per valt intervall i samma webbläsarflik, endast på valda sidor.</p>
          <label><input type="checkbox" name="noticeEnabled" ${s.noticeEnabled ? 'checked' : ''}> Aktivera informationspopup</label>
          <div class="field"><label>Rubrik</label><input name="noticeTitle" maxlength="100" value="${esc(s.noticeTitle || '')}"></div>
          <div class="field"><label>Meddelande</label><textarea name="noticeText" maxlength="500">${esc(s.noticeText || '')}</textarea></div>
          <div class="field"><label>Minsta intervall (minuter)</label><input name="noticeMinutes" type="number" min="1" max="1440" value="${Number(s.noticeMinutes) || 5}"></div>
          <div class="field"><label>Visa på sidor</label>${[['all','Alla publika sidor'],['home','Startsida'],['about','Om oss'],['board','Styrelsen'],['news','Nyheter'],['article','Artiklar'],['member','Bli medlem'],['contact','Kontakt'],['privacy','Integritet'],['terms','Villkor']].map(([key,label]) => `<label><input type="checkbox" name="noticePages" value="${key}" ${(s.noticePages || []).includes(key) ? 'checked' : ''}> ${label}</label>`).join('')}</div>
          <button type="button" class="btn btn-sm" id="notice-preview">Förhandsvisa text</button>
        </section>
        <button class="btn btn-primary" type="submit">Spara inställningar</button>
      </form>`;
    const drawHero = () => {
      $('#hero-imgs').innerHTML = hero.map((u, i) => `<figure><img src="${esc(u)}" alt=""><button type="button" class="icon-btn" data-i="${i}" aria-label="Ta bort">✕</button></figure>`).join('') || '<span class="muted small">Inga bilder</span>';
    };
    drawHero();
    $('#hero-imgs').onclick = (e) => { const b = e.target.closest('[data-i]'); if (b) { hero.splice(+b.dataset.i, 1); drawHero(); } };
    $('#hero-up').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { hero.push(await uploadFile(f)); drawHero(); toast('Bilden laddades upp – glöm inte att spara.'); } catch (er) { toast(er.message, true); }
      e.target.value = '';
    };
    const f = $('#sf');
    $('#notice-preview').onclick = () => modal(f.noticeTitle.value || 'Förhandsvisning','<p>'+esc(f.noticeText.value || 'Inget meddelande angivet.')+'</p>');
    f.onsubmit = async (e) => {
      e.preventDefault();
      const b = $('button[type=submit]', f); b.disabled = true;
      try {
        const d = {}; ['heroTitle', 'heroSubtitle', 'aboutText', 'contactEmail', 'phone', 'address', 'instagram', 'facebook', 'tiktok'].forEach((k) => d[k] = f[k].value);
        d.heroImages = hero;
        d.noticeEnabled = f.noticeEnabled.checked;
        d.noticeTitle = f.noticeTitle.value;
        d.noticeText = f.noticeText.value;
        d.noticeMinutes = Number(f.noticeMinutes.value);
        d.noticePages = [...f.querySelectorAll('input[name=noticePages]:checked')].map(el => el.value);
        await api('/api/admin/settings', 'PUT', d); toast('Inställningarna är sparade.');
      } catch (er) { toast(er.message, true); }
      b.disabled = false;
    };
  };

  routes.messages = async (arg) => {
    const [folder,pageArg]=String(arg||'inbox:1').split(':');
    const trash=folder==='trash', page=Math.max(1,Number(pageArg)||1);
    const data=await api('/api/admin/messages?folder='+(trash?'trash':'inbox')+'&page='+page);
    if(page>data.pages){location.hash='#messages/'+(trash?'trash':'inbox')+':'+data.pages;return;}
    const msgs=data.items;
    const statusLabels = { new: 'Nytt', in_progress: 'Pågår', answered: 'Besvarat', closed: 'Avslutat' };
    const priorityLabels = { normal: 'Normal', high: 'Hög', urgent: 'Akut' };
    const categoryLabels = { general: 'Allmänt', membership: 'Medlemskap', privacy: 'Integritet', technical: 'Teknik', other: 'Övrigt' };

    view.innerHTML = `<div class="page-head"><div><h1>${trash?'Papperskorg':'Inkorg'}</h1><p class="muted">${trash?'Meddelanden kan återställas innan de automatiskt gallras efter två månader.':'Kontaktformulär och integritetsbegäranden – läs, besvara och organisera dina ärenden.'}</p></div><div class="inbox-count">${data.total} meddelanden</div></div>
      <nav class="account-tabs" aria-label="Meddelandemappar"><a href="#messages/inbox:1" class="${trash?'':'active'}">Inkorg · ${data.inboxCount}</a><a href="#messages/trash:1" class="${trash?'active':''}">Papperskorg · ${data.trashCount}</a></nav>
      ${trash?'<div class="card trash-info"><strong>Automatisk gallring</strong><p class="muted">Meddelanden sparas här i två kalendermånader. Du kan återställa dem, men inte tömma papperskorgen manuellt. Utgångna meddelanden tas bort automatiskt av databasen.</p></div>':''}
      <div class="inbox-toolbar"><label for="inbox-filter">Visa</label><select id="inbox-filter"><option value="all">Alla meddelanden</option><option value="new">Nya</option><option value="in_progress">Pågående</option><option value="answered">Besvarade</option><option value="closed">Avslutade</option><option value="privacy">Integritetsbegäranden</option><option value="urgent">Akuta</option></select></div>
      <section class="inbox-list" id="inbox-list">${msgs.length ? msgs.map((m) => {
        const status = m.status || (m.read ? 'in_progress' : 'new');
        const priority = m.priority || 'normal';
        const category = m.category || 'general';
        return `<button type="button" class="inbox-item ${m.read ? '' : 'is-unread'} ${priority === 'urgent' ? 'is-urgent' : ''}" data-open-message="${esc(m._id)}" data-status="${status}" data-category="${category}" data-priority="${priority}">
          <span class="inbox-item__avatar" aria-hidden="true">${category === 'privacy' ? '◈' : esc((m.name || '?').trim().charAt(0).toUpperCase())}</span>
          <span class="inbox-item__main"><span class="inbox-item__line"><strong>${esc(m.name)}</strong><time>${trash?'Gallras '+fmt(m.purgeAt):fmt(m.createdAt)}</time></span><span class="inbox-item__subject">${esc(m.subject || 'Inget ämne')}</span><span class="inbox-item__preview">${esc(m.message)}</span><span class="inbox-item__tags"><span class="inbox-tag status-${status}">${statusLabels[status] || 'Nytt'}</span><span class="inbox-tag">${categoryLabels[category] || 'Allmänt'}</span><span class="inbox-tag priority-${priority}">${priorityLabels[priority] || 'Normal'}</span></span></span>
          <span class="inbox-item__chevron" aria-hidden="true">›</span>
        </button>`;
      }).join('') : '<div class="card"><p class="muted">'+(trash?'Papperskorgen är tom.':'Inkorgen är tom. Nya meddelanden dyker upp här.')+'</p></div>'}</section>
      <div class="cms-pagination">${data.page>1?'<a class="btn" href="#messages/'+(trash?'trash':'inbox')+':'+(data.page-1)+'">← Föregående</a>':''}<span>Sida ${data.page} av ${data.pages}</span>${data.page<data.pages?'<a class="btn" href="#messages/'+(trash?'trash':'inbox')+':'+(data.page+1)+'">Nästa →</a>':''}</div>`;
    const filter = $('#inbox-filter');
    filter.addEventListener('change', () => {
      $$('.inbox-item', view).forEach((item) => {
        const value = filter.value;
        item.hidden = value !== 'all' && item.dataset.status !== value && item.dataset.category !== value && item.dataset.priority !== value;
      });
    });
    view.onclick = async (event) => {
      const item = event.target.closest('[data-open-message]');
      if (!item) return;
      const message = msgs.find((entry) => entry._id === item.dataset.openMessage);
      if (!message) return;
      if(trash){
        const md=modal('Meddelande i papperskorgen',`<div class="email-view"><div class="email-view__subject">${esc(message.subject||'Inget ämne')}</div><p>Från: ${esc(message.name)} · ${esc(message.email)}</p><p class="muted">Flyttat: ${fmt(message.trashedAt)} · Gallras: ${fmt(message.purgeAt)}</p><div class="email-view__body">${esc(message.message)}</div></div><div class="actions"><button type="button" class="btn btn-primary" id="restore-message">Återställ till inkorgen</button></div>`,true);
        $('#restore-message',md.el).onclick=async e=>{const btn=e.currentTarget;btn.disabled=true;try{await api('/api/admin/messages/'+message._id+'/restore','POST',{});md.close();toast('Meddelandet återställdes.');await routes.messages(arg);}catch(error){toast(error.message,true);btn.disabled=false;}};
        return;
      }
      const currentStatus = message.status || (message.read ? 'in_progress' : 'new');
      const isPrivacyAccess = message.category === 'privacy' && message.requestType === 'access';
      const box = modal(message.category === 'privacy' ? 'Begäran om personuppgifter' : 'Meddelande', `
        <div class="email-view">
          <div class="email-view__subject">${esc(message.subject || 'Inget ämne')}</div>
          <div class="email-view__meta"><div><strong>Från</strong><span>${esc(message.name)} · <a href="mailto:${esc(message.email)}">${esc(message.email)}</a></span></div><div><strong>Mottaget</strong><span>${fmt(message.createdAt)}</span></div>${message.category === 'privacy' ? `<div><strong>Begäran</strong><span>${esc(message.requestType || 'Övrig integritetsfråga')}</span></div>` : ''}</div>
          <div class="email-view__body">${esc(message.message)}</div>
        </div>
        <div class="inbox-controls">
          <div class="field"><label for="msg-status">Status</label><select id="msg-status"><option value="new" ${currentStatus === 'new' ? 'selected' : ''}>Nytt</option><option value="in_progress" ${currentStatus === 'in_progress' ? 'selected' : ''}>Pågår</option><option value="answered" ${currentStatus === 'answered' ? 'selected' : ''}>Besvarat</option><option value="closed" ${currentStatus === 'closed' ? 'selected' : ''}>Avslutat</option></select></div>
          <div class="field"><label for="msg-priority">Prioritet</label><select id="msg-priority"><option value="normal" ${(message.priority || 'normal') === 'normal' ? 'selected' : ''}>Normal</option><option value="high" ${message.priority === 'high' ? 'selected' : ''}>Hög</option><option value="urgent" ${message.priority === 'urgent' ? 'selected' : ''}>Akut</option></select></div>
          <div class="field"><label for="msg-category">Kategori</label><select id="msg-category"><option value="general" ${(message.category || 'general') === 'general' ? 'selected' : ''}>Allmänt</option><option value="membership" ${message.category === 'membership' ? 'selected' : ''}>Medlemskap</option><option value="privacy" ${message.category === 'privacy' ? 'selected' : ''}>Integritet</option><option value="technical" ${message.category === 'technical' ? 'selected' : ''}>Teknik</option><option value="other" ${message.category === 'other' ? 'selected' : ''}>Övrigt</option></select></div>
          ${isPrivacyAccess ? `<label class="verify-check"><input id="msg-identity-verified" type="checkbox" ${message.identityVerified ? 'checked' : ''}> Jag har kontrollerat personens identitet separat och säkert</label><p class="muted small">Skapa inte ett registerutdrag förrän identiteten är kontrollerad. Kortlivad webbläsarstatistik hämtas av besökaren själv på integritetssidan. Medlemsuppgifter hanteras i eBas.</p>` : ''}
          <div class="actions inbox-actions"><a class="btn btn-sm" href="mailto:${esc(message.email)}?subject=${encodeURIComponent('Re: ' + (message.subject || 'Ditt meddelande'))}">Svara via e-post</a><button type="button" class="btn btn-sm btn-primary" id="save-message">Spara ändringar</button><button type="button" class="btn btn-sm btn-danger" id="trash-message">Flytta till papperskorg</button>${isPrivacyAccess ? '<button type="button" class="btn btn-sm" id="export-message" ' + (message.identityVerified ? '' : 'disabled') + '>Skapa registerutdrag</button>' : ''}</div>
        </div>`, true);
      try {
        if (!message.read) {
          await api('/api/admin/messages/' + message._id, 'PATCH', { read: true });
          message.read = true;
          badgeUpdate();
        }
      } catch (error) { toast(error.message, true); }
      $('#trash-message',box.el).onclick=async e=>{if(!confirm('Flytta meddelandet till papperskorgen? Det gallras automatiskt efter två månader.'))return;const btn=e.currentTarget;btn.disabled=true;try{await api('/api/admin/messages/'+message._id,'DELETE');box.close();toast('Meddelandet flyttades till papperskorgen.');await routes.messages(arg);badgeUpdate();}catch(error){toast(error.message,true);btn.disabled=false;}};
      const verified = $('#msg-identity-verified', box.el);
      verified?.addEventListener('change', () => { const exportButton = $('#export-message', box.el); if (exportButton) exportButton.disabled = !verified.checked; });
      $('#save-message', box.el).addEventListener('click', async (saveEvent) => {
        const button = saveEvent.currentTarget;
        button.disabled = true;
        try {
          const update = {
            status: $('#msg-status', box.el).value,
            priority: $('#msg-priority', box.el).value,
            category: $('#msg-category', box.el).value,
          };
          if (verified) update.identityVerified = verified.checked;
          await api('/api/admin/messages/' + message._id, 'PATCH', update);
          toast('Mejlet har uppdaterats.');
          box.close();
          await routes.messages(arg);
        } catch (error) { toast(error.message, true); button.disabled = false; }
      });
      $('#export-message', box.el)?.addEventListener('click', async (exportEvent) => {
        const button = exportEvent.currentTarget;
        button.disabled = true;
        try {
          if (verified?.checked && !message.identityVerified) {
            await api('/api/admin/messages/' + message._id, 'PATCH', { identityVerified: true });
            message.identityVerified = true;
          }
          const data = await api('/api/admin/messages/' + message._id + '/export');
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'registerutdrag-' + new Date().toISOString().slice(0, 10) + '.json';
          link.click();
          URL.revokeObjectURL(url);
          toast('Registerutdraget har skapats. Granska filen och dela den via en säker, verifierad kanal.');
        } catch (error) { toast(error.message, true); }
        button.disabled = false;
      });
    };
  };

  function pageLinks(name,d,filter=''){
    const prefix='#'+name+'/'+(filter?filter+':':'');
    return '<div class="cms-pagination">'+(d.page>1?'<a class="btn" href="'+prefix+(d.page-1)+'">← Föregående</a>':'')+'<span>Sida '+d.page+' av '+d.pages+'</span>'+(d.page<d.pages?'<a class="btn" href="'+prefix+(d.page+1)+'">Nästa →</a>':'')+'</div>';
  }
  const avatarMarkup=(url,name)=> /^\/api\/avatars\/[a-f0-9]{32}$/.test(url||'')?'<img class="cms-avatar" src="'+esc(url)+'" alt="">':'<span class="cms-avatar initials">'+esc((name||'?').slice(0,1))+'</span>';
  routes.comments=async arg=>{
    const [typeArg,filterArg,page]=String(arg||'news:all:1').split(':');
    const type=typeArg==='confession'?'confession':'news',filter=['all','visible','hidden'].includes(filterArg)?filterArg:'all';
    const d=await api('/api/admin/comments?type='+type+'&page='+(Number(page)||1)+(filter==='hidden'?'&hidden=true':filter==='visible'?'&hidden=false':''));
    view.innerHTML=`<div class="page-head"><div><h1>Kommentarer</h1><p class="muted">Moderera nyheter och Confessions på ett ställe.</p></div><div class="inbox-count">${d.total} kommentarer</div></div><nav class="account-tabs"><a class="${type==='news'?'active':''}" href="#comments/news:all:1">Nyheter</a><a class="${type==='confession'?'active':''}" href="#comments/confession:all:1">Confessions</a></nav><nav class="account-tabs"><a class="${filter==='all'?'active':''}" href="#comments/${type}:all:1">Alla</a><a class="${filter==='visible'?'active':''}" href="#comments/${type}:visible:1">Synliga</a><a class="${filter==='hidden'?'active':''}" href="#comments/${type}:hidden:1">Dolda</a></nav><section class="card moderation-list">${d.items.map(c=>`<article class="moderation-row"><div class="moderation-person">${avatarMarkup(c.avatarUrl,c.author)}<div><strong>${esc(c.author)}</strong><small>${esc(c.schoolClass||'Ingen klass')} · ${fmt(c.createdAt)}</small></div><span class="badge ${c.hidden?'draft':'pub'}">${c.hidden?'Dold':'Synlig'}</span></div><small class="muted">${type==='news'?'Nyhet: ':''}${esc(c.article)}</small><p class="moderation-text">${esc(c.body)}</p><div class="actions"><button class="btn btn-sm ${c.hidden?'':'btn-danger'}" data-comment="${esc(c.id)}" data-hidden="${!c.hidden}" data-decision-removal="${c.decisionRemoval===true}">${c.hidden?'Återställ kommentar':'Dölj kommentar'}</button></div></article>`).join('')||'<p class="muted">Inga kommentarer här ännu.</p>'}</section>${pageLinks('comments',d,type+':'+filter)}`;
    view.onclick=async e=>{const btn=e.target.closest('[data-comment]');if(!btn)return;const hidden=btn.dataset.hidden==='true',reason=!hidden&&btn.dataset.decisionRemoval==='true'?prompt('Motivering till återställning (minst 5 tecken):'):undefined;if(reason===null)return;btn.disabled=true;try{await api('/api/admin/comments/'+btn.dataset.comment+'?type='+type,'PATCH',{hidden,reason});toast('Kommentaren uppdaterades.');await routes.comments(arg);}catch(error){toast(error.message,true);btn.disabled=false;}};
  };
  routes.reports=async arg=>{
    const [folder,pageArg,filterArg]=String(arg||'inbox:1:all').split(':'),trash=folder==='trash',page=Math.max(1,Number(pageArg)||1);
    const labels={new:'Nytt',in_progress:'Pågår',answered:'Besvarat',closed:'Avslutat'},priorities={normal:'Normal',high:'Hög',urgent:'Akut'},contacts={name:'Namn',email:'E-post',phone:'Telefonnummer'};
    const filter=Object.hasOwn(labels,filterArg)||filterArg==='urgent'?filterArg:'all',folderKey=trash?'trash':'inbox';
    const href=(p,f=filter)=>'#reports/'+folderKey+':'+p+':'+f;
    const d=await api('/api/admin/reports?folder='+folderKey+'&page='+page+(filter==='urgent'?'&priority=urgent':filter!=='all'?'&status='+filter:''));
    if(page>d.pages){location.hash=href(d.pages);return;}
    view.innerHTML=`<div class="page-head"><div><h1>${trash?'Rapporteringar · Papperskorg':'Rapporteringar'}</h1><p class="muted">${trash?'Återställ rapporter innan de gallras efter två månader.':'Hantera privata kommentarsrapporter precis som meddelanden.'}</p></div><div class="inbox-count">${d.total} rapporter</div></div>
    <nav class="account-tabs"><a href="#reports/inbox:1:all" class="${trash?'':'active'}">Inkorg · ${d.inboxCount}</a><a href="#reports/trash:1:all" class="${trash?'active':''}">Papperskorg · ${d.trashCount}</a></nav>
    ${trash?'<div class="card trash-info"><strong>Automatisk gallring</strong><p class="muted">Rapporter tas bort automatiskt efter två kalendermånader i papperskorgen. De kan återställas innan dess.</p></div>':''}
    <div class="inbox-toolbar"><label for="report-filter">Visa</label><select id="report-filter">${[['all','Alla rapporter'],...Object.entries(labels),['urgent','Akuta']].map(([key,label])=>`<option value="${key}" ${filter===key?'selected':''}>${label}</option>`).join('')}</select></div>
    <section class="inbox-list">${d.items.map(r=>`<button type="button" class="inbox-item ${r.read?'':'is-unread'} ${r.priority==='urgent'?'is-urgent':''}" data-open-report="${esc(r.id)}">${avatarMarkup(r.author?.avatarUrl,r.author?.name||'?')}<span class="inbox-item__main"><span class="inbox-item__line"><strong>${esc(r.author?.name||'Okänd kommentarsförfattare')}</strong><time>${trash?'Gallras '+fmt(r.purgeAt):fmt(r.createdAt)}</time></span><span class="inbox-item__subject">Kommentar · ${r.type==='news'?'Nyheter':'Confessions'} · ${esc(r.author?.schoolClass||'Klass saknas')}</span><span class="inbox-item__preview">Skriven ${r.commentCreatedAt?fmt(r.commentCreatedAt):'vid okänd tidpunkt'} · Rapporterad av ${esc(r.reporterName||'Okänd')}</span><span class="inbox-item__preview">${esc(r.reason)}</span><span class="inbox-item__tags"><span class="inbox-tag status-${esc(r.status)}">${labels[r.status]}</span><span class="inbox-tag priority-${esc(r.priority)}">${priorities[r.priority]}</span></span></span><span class="inbox-item__chevron">›</span></button>`).join('')||'<section class="card muted">'+(trash?'Papperskorgen är tom.':'Inga rapporter i detta urval.')+'</section>'}</section>
    <div class="cms-pagination">${d.page>1?'<a class="btn" href="'+href(d.page-1)+'">← Föregående</a>':''}<span>Sida ${d.page} av ${d.pages}</span>${d.page<d.pages?'<a class="btn" href="'+href(d.page+1)+'">Nästa →</a>':''}</div>`;
    $('#report-filter').onchange=e=>location.hash=href(1,e.target.value);
    view.onclick=async e=>{
      const item=e.target.closest('[data-open-report]');if(!item)return;const r=d.items.find(x=>x.id===item.dataset.openReport);if(!r)return;
      const link=r.contactKind==='email'?'mailto:'+encodeURIComponent(r.contactValue)+'?subject='+encodeURIComponent('Re: Din kommentarsrapport'):r.contactKind==='phone'?'tel:'+encodeURIComponent(r.contactValue.replace(/[ ()-]/g,'')):null;
      const md=modal(trash?'Rapport i papperskorgen':'Kommentarsrapport',`<div class="email-view"><div class="email-view__subject">Rapport · ${r.type==='news'?'Nyheter':'Confessions'}</div><div class="email-view__meta"><div><strong>Rapportörens namn</strong><span>${esc(r.reporterName||'Ej angivet (äldre rapport)')}</span></div><div><strong>${r.contactKind==='name'?'Kontaktuppgift':contacts[r.contactKind]||'Kontaktuppgift'}</strong><span>${esc(r.contactKind==='name'?'Ej angiven':r.contactValue||'Ingen kontaktuppgift angiven (äldre rapport)')}</span></div><div><strong>Mottaget</strong><span>${fmt(r.createdAt)}</span></div><div><strong>Kontaktuppgifter</strong><span class="muted">Inte verifierade</span></div><div><strong>Gallras</strong><span>${fmt(r.expiresAt)}</span></div></div><strong>Anledning</strong><div class="email-view__body">${esc(r.reason)}</div><strong>Rapporterad kommentar</strong><section class="card"><small class="muted">Kommentarens författare</small>${r.author?`<div class="moderation-person">${avatarMarkup(r.author.avatarUrl,r.author.name)}<div><strong>${esc(r.author.name)}</strong><small>${esc(r.author.schoolClass||'Ingen klass angiven')}</small></div></div>`:'<p class="muted">Författarens konto finns inte längre eller kunde inte hittas.</p>'}<p class="muted small">Kommentaren skrevs: ${r.commentCreatedAt?fmt(r.commentCreatedAt):'Tidpunkt saknas'}</p>${r.subject?`<p class="muted small">${r.subject.state?.warningCount||0} aktiva varningar${r.subject.state?.banned?' · Avstängd':''}${r.subject.state?.mutePermanent||r.subject.state?.muteUntil&&new Date(r.subject.state.muteUntil)>new Date()?' · Timeout':''}</p><a class="btn btn-sm" href="#moderation/user:${esc(r.subject.id)}" data-report-profile>Öppna kontomoderering</a>`:''}</section><div class="email-view__body">${r.comment?esc(r.comment.body):'Kommentaren är borttagen.'}</div>${r.comment?.hidden?'<p class="muted small">Kommentaren är dold.</p>':''}</div>
      ${trash?'<div class="actions"><button type="button" class="btn btn-primary" id="restore-report">Återställ till inkorgen</button></div>':`<div class="inbox-controls"><div class="field"><label for="report-status">Status</label><select id="report-status">${Object.entries(labels).map(([v,l])=>`<option value="${v}" ${r.status===v?'selected':''}>${l}</option>`).join('')}</select></div><div class="field"><label for="report-priority">Prioritet</label><select id="report-priority">${Object.entries(priorities).map(([v,l])=>`<option value="${v}" ${r.priority===v?'selected':''}>${l}</option>`).join('')}</select></div><div class="actions inbox-actions">${link?'<a class="btn btn-sm" href="'+esc(link)+'">'+(r.contactKind==='email'?'Svara via e-post':'Ring upp')+'</a>':''}<button type="button" class="btn btn-sm btn-primary" id="save-report">Spara ändringar</button>${d.canModerate&&r.comment&&!r.comment.hidden?'<button type="button" class="btn btn-sm" id="hide-report">Dölj kommentar och avsluta</button>':''}${d.canModerate&&r.comment?.hidden&&!r.comment.removed?'<button type="button" class="btn btn-sm" id="restore-comment">Återställ kommentar</button>':''}<button type="button" class="btn btn-sm btn-danger" id="trash-report">Flytta till papperskorg</button></div></div>${d.canDiscipline&&r.subject?`<details class="cms-discipline-form" open><summary>Åtgärder mot kommentarens författare · ${esc(r.subject.name)}</summary><form id="report-discipline"><p class="muted small">Granska kommentaren och rapporten före beslut. Tre aktiva varningar leder till permanent kontoavstängning. Motiveringen visas för användaren.</p>${d.canModerate&&r.comment&&!r.comment.removed?'<label class="check"><input type="checkbox" name="remove"> Ta bort kommentaren från offentlig visning</label>':''}<label class="check"><input type="checkbox" name="warning"> Utfärda en kontovarning</label><div class="field"><label for="report-mute">Timeout (skrivspärr)</label><select id="report-mute" name="mute"><option value="none">Ingen</option><option value="24h">24 timmar</option><option value="7d">7 dagar</option><option value="30d">30 dagar</option><option value="permanent">Permanent</option><option value="custom">Anpassad tid</option></select></div><div class="field" id="discipline-until" hidden><label>Spärren upphör</label><input type="datetime-local" name="until"></div><label class="check"><input type="checkbox" name="ban"> Stäng av kontot permanent</label><div class="field"><label>Motivering till beslutet</label><textarea name="reason" minlength="5" maxlength="1000" required rows="4" placeholder="Beskriv regelbrottet och varför åtgärden är motiverad. Ange inga privata uppgifter om rapportören."></textarea></div><div class="actions"><button type="submit" class="btn btn-danger">Utfärda beslut</button><a class="btn" href="#moderation/user:${esc(r.subject.id)}" id="discipline-history">Se tidigare beslut</a></div></form></details>`:''}`}`,true);
      const url='/api/admin/reports/'+r.id;
      $('[data-report-profile]',md.el)?.addEventListener('click',()=>md.close());
      const perform=(id,action,success,question)=>{const btn=$('#'+id,md.el);if(!btn)return;btn.onclick=async()=>{if(question&&!confirm(question))return;btn.disabled=true;try{await action();md.close();toast(success);await routes.reports(arg);}catch(error){toast(error.message,true);btn.disabled=false;}};};
      if(trash){perform('restore-report',()=>api(url+'/restore','POST',{}),'Rapporten återställdes.');return;}
      perform('save-report',()=>api(url,'PATCH',{status:$('#report-status',md.el).value,priority:$('#report-priority',md.el).value}),'Rapporten uppdaterades.');
      perform('hide-report',()=>api(url,'PATCH',{action:'hide'}),'Kommentaren doldes och rapporten avslutades.','Dölj kommentaren och avsluta rapporten?');
      const restoreComment=$('#restore-comment',md.el);if(restoreComment)restoreComment.onclick=async()=>{const reason=r.comment.decisionRemoval?prompt('Motivering till återställning (minst 5 tecken):'):undefined;if(reason===null)return;restoreComment.disabled=true;try{await api('/api/admin/comments/'+r.commentId+'?type='+r.type,'PATCH',{hidden:false,reason});md.close();toast('Kommentaren har återställts.');await routes.reports(arg);}catch(e){toast(e.message,true);restoreComment.disabled=false;}};
      perform('trash-report',()=>api(url,'DELETE'),'Rapporten flyttades till papperskorgen.','Flytta rapporten till papperskorgen? Den gallras automatiskt efter två månader.');
      const discipline=$('#report-discipline',md.el);if(discipline){const until=$('#discipline-until',discipline);discipline.elements.mute.onchange=()=>{const custom=discipline.elements.mute.value==='custom';until.hidden=!custom;discipline.elements.until.required=custom;};$('#discipline-history',discipline).onclick=()=>md.close();discipline.onsubmit=guard($('button[type=submit]',discipline),async ev=>{ev.preventDefault();if(!discipline.reportValidity())return;const form=discipline.elements,custom=form.mute.value==='custom';if(!confirm('Utfärda de valda åtgärderna? Kontot kan överklaga beslutet.'))return;await api('/api/admin/moderation/reports/'+r.id,'POST',{warning:form.warning.checked,ban:form.ban.checked,remove:form.remove?.checked===true,mute:form.mute.value,until:custom?new Date(form.until.value).toISOString():undefined,reason:form.reason.value});md.close();toast('Beslutet har registrerats.');await routes.reports(arg);});}
      if(!r.read){try{await api(url,'PATCH',{read:true});r.read=true;item.classList.remove('is-unread');}catch(error){toast(error.message,true);}}
    };
  };
  routes.moderation=async arg=>{
    const [modeArg,value,queryArg]=String(arg||'users:1').split(':'),types={warning:'Kontovarning',mute:'Skrivspärr',ban:'Kontoavstängning',removal:'Kommentar borttagen'},appeals={pending:'Under granskning',accepted:'Godkänd',denied:'Nekad'};
    if(modeArg==='user'&&/^[a-f0-9]{24}$/i.test(value||'')){
      const d=await api('/api/admin/moderation/users/'+value),u=d.user,s=d.state;
      const staff=id=>esc(d.staff?.[id]||id||'Okänd');
      view.innerHTML=`<div class="page-head"><div><a href="#moderation" class="btn btn-sm">← Kontomoderering</a><div class="moderation-person">${avatarMarkup(u.avatarUrl,u.name)}<div><h1>${esc(u.name)}</h1>${u.isAdmin?'<span class="badge">Administratör</span>':''}<p class="muted">${esc(u.email)} · ${esc(u.schoolClass||'Ingen klass')}</p></div></div></div><div class="actions"><span class="inbox-count">${s.warningCount||0} aktiva varningar</span><button class="btn btn-primary" id="manual-action">+ Utfärda åtgärd</button></div></div><section class="card cms-moderation-summary"><strong>${s.banned?'Konto avstängt':s.mutePermanent?'Permanent skrivspärr':s.muteUntil&&new Date(s.muteUntil)>new Date()?'Skrivspärr till '+fmt(s.muteUntil):'Ingen aktiv spärr'}</strong><p class="muted">${s.pendingAppeals||0} väntande överklaganden · ${d.items.length} beslut</p></section><div class="cms-case-list">${d.items.map(c=>`<article class="card cms-case"><div class="confession-admin-top"><strong>${types[c.type]||'Beslut'}</strong><span class="badge ${c.revokedAt?'draft':c.active?'sched':'pub'}">${c.revokedAt?'Återkallad':c.active?'Aktiv':'Avslutad'}</span></div><small class="muted">${fmt(c.createdAt)} · ${c.reportId?'Rapport':'Manuellt beslut'} · Utfärdat av ${staff(c.issuedBy)}${c.until?' · Gäller till '+fmt(c.until):c.type==='ban'||c.type==='mute'?' · Permanent':''}</small><strong>Beslutsmotivering</strong><p class="confession-admin-text">${esc(c.reason)}</p>${c.commentBody?`<details><summary>Rapporterad kommentar och underlag</summary><p class="muted small">${c.commentType==='news'?'Nyheter':'Confessions'} · Rapport ${esc(c.reportId||'')}</p><p class="confession-admin-text">${esc(c.commentBody)}</p><p class="muted small">Rapporteringsanledning (uppgift från rapportör)</p><p class="confession-admin-text">${esc(c.reportReason||'')}</p></details>`:''}${c.appeal?`<div class="cms-appeal"><strong>Överklagan · ${appeals[c.appeal.status]}</strong><small class="muted">${fmt(c.appeal.submittedAt)}</small><p class="confession-admin-text">${esc(c.appeal.body)}</p>${c.appeal.decidedAt?`<small class="muted">Beslut ${fmt(c.appeal.decidedAt)} · ${staff(c.appeal.reviewedBy)}</small><p class="confession-admin-text">${esc(c.appeal.decisionReason)}</p>`:''}</div>`:''}${c.revokedAt?`<p class="muted small">Återkallat ${fmt(c.revokedAt)} av ${staff(c.revokedBy)}: ${esc(c.revocationReason||'')}</p>`:''}${!c.revokedAt?`<div class="actions">${c.appeal?.status==='pending'?((c.type!=='removal'||d.canRestore)?'<button class="btn btn-primary" data-case="'+esc(c.id)+'" data-review="accept">Godkänn överklagan</button>':'')+'<button class="btn" data-case="'+esc(c.id)+'" data-review="deny">Neka överklagan</button>':(c.type!=='removal'||d.canRestore)?'<button class="btn" data-case="'+esc(c.id)+'" data-review="revoke">Återkalla beslut</button>':''}</div>`:''}</article>`).join('')||'<section class="card muted">Inga beslut finns.</section>'}</div>`;
      $('#manual-action').onclick=()=>{
        const md=modal('Ny kontoåtgärd',`<form id="manual-discipline"><div class="moderation-person">${avatarMarkup(u.avatarUrl,u.name)}<div><strong>${esc(u.name)}</strong><small>${esc(u.schoolClass||'Ingen klass')} · ${s.warningCount||0} aktiva varningar</small></div></div><p class="muted small">Välj en eller flera åtgärder. Tre aktiva varningar leder till kontoavstängning. Motiveringen visas för användaren.</p><label class="check"><input type="checkbox" name="warning"> Utfärda kontovarning</label><div class="field"><label for="manual-mute">Timeout (skrivspärr)</label><select id="manual-mute" name="mute"><option value="none">Ingen</option><option value="24h">24 timmar</option><option value="7d">7 dagar</option><option value="30d">30 dagar</option><option value="permanent">Permanent</option><option value="custom">Anpassad tid</option></select></div><div class="field" id="manual-until" hidden><label for="manual-date">Spärren upphör</label><input id="manual-date" type="datetime-local" name="until"></div><label class="check"><input type="checkbox" name="ban"> Stäng av kontot permanent</label><div class="field"><label for="manual-reason">Grund och motivering (obligatoriskt)</label><textarea id="manual-reason" name="reason" minlength="5" maxlength="1000" required rows="4" placeholder="Beskriv vilken regel som brutits, vad som hände och varför åtgärden är motiverad."></textarea><p class="muted small">Ange endast relevanta uppgifter. Användaren kan läsa motiveringen och överklaga beslutet.</p></div><div class="actions"><button type="submit" class="btn btn-danger">Utfärda beslut</button></div></form>`,true);
        const form=$('#manual-discipline',md.el),f=form.elements,requestId=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
        f.mute.onchange=()=>{const custom=f.mute.value==='custom';$('#manual-until',form).hidden=!custom;f.until.required=custom;};
        form.onsubmit=guard($('button[type=submit]',form),async ev=>{ev.preventDefault();if(!form.reportValidity())return;if(!f.warning.checked&&!f.ban.checked&&f.mute.value==='none')throw Error('Välj minst en åtgärd.');if(!confirm('Utfärda valda åtgärder för '+u.name+'?'))return;await api('/api/admin/moderation/users/'+u.id+'/actions','POST',{requestId,warning:f.warning.checked,ban:f.ban.checked,mute:f.mute.value,until:f.mute.value==='custom'?new Date(f.until.value).toISOString():undefined,reason:f.reason.value});md.close();toast('Beslutet har registrerats.');await routes.moderation(arg);});
      };
      view.onclick=e=>{const btn=e.target.closest('[data-review]');if(!btn)return;const action=btn.dataset.review,c=d.items.find(x=>x.id===btn.dataset.case);if(!c)return;const title=action==='accept'?'Godkänn överklagan':action==='deny'?'Neka överklagan':'Återkalla beslut';const md=modal(title,`<form id="case-review"><p>${esc(types[c.type])} · ${esc(u.name)}</p><p class="muted">Motiveringen visas för användaren under Kontostatus. ${action!=='deny'?'Beslutet upphör att gälla.':''}</p><div class="field"><label for="case-reason">Motivering</label><textarea id="case-reason" name="reason" minlength="5" maxlength="1000" required rows="5"></textarea></div><div class="actions"><button type="submit" class="btn btn-primary">Bekräfta beslut</button></div></form>`,true);const form=$('#case-review',md.el);form.onsubmit=guard($('button[type=submit]',form),async ev=>{ev.preventDefault();if(!form.reportValidity())return;const result=await api('/api/admin/moderation/users/'+u.id+'/cases/'+c.id+'/review','POST',{action,reason:form.elements.reason.value});md.close();toast(result.restorationUnavailable?'Beslutet återkallades, men kommentaren kunde inte återställas.':'Beslutet har uppdaterats.',!!result.restorationUnavailable);await routes.moderation(arg);});};return;
    }
    const modes=[['users','Användare & åtgärder'],['appeals','Överklaganden'],['bans','Avstängningar'],['mutes','Skrivspärrar'],['warnings','Varningar'],['all','Alla beslut']],mode=modes.some(x=>x[0]===modeArg)?modeArg:'users',page=Math.max(1,Number(value)||1),q=mode==='users'?decodeURIComponent(queryArg||'').slice(0,100):'',d=await api('/api/admin/moderation?mode='+mode+'&page='+page+'&q='+encodeURIComponent(q));
    const userHref=p=>'#moderation/users:'+p+':'+encodeURIComponent(q);
    view.innerHTML=`<div class="page-head"><div><h1>Kontomoderering</h1><p class="muted">Välj en användare för att utfärda en åtgärd med motivering, även utan en rapport. Granska tidigare beslut och överklaganden.</p></div><div class="inbox-count">${d.total} konton</div></div><nav class="account-tabs">${modes.map(([v,l])=>`<a href="#moderation/${v}:1" class="${v===mode?'active':''}">${l}</a>`).join('')}</nav>${mode==='users'?`<form id="moderation-search" class="card"><div class="field"><label for="moderation-q">Sök användare för att utfärda en åtgärd</label><input type="search" id="moderation-q" name="q" maxlength="100" placeholder="Namn, klass eller e-post" value="${esc(q)}"></div><div class="actions"><button class="btn btn-primary" type="submit">Sök</button><a class="btn" href="#moderation/users:1">Rensa</a></div></form>`:''}<section class="card cms-moderation-intro"><strong>Tre aktiva varningar = kontoavstängning</strong><p class="muted">Beslut kräver granskning och motivering. Användaren kan alltid läsa beslutet och överklaga. Avstängningar hävs endast av behöriga administratörer.</p></section><div class="inbox-list">${d.items.map(u=>`<a class="inbox-item" href="#moderation/user:${esc(u.id)}">${avatarMarkup(u.avatarUrl,u.name)}<span class="inbox-item__main"><span class="inbox-item__line"><strong>${esc(u.name)}</strong>${u.isAdmin?'<span class="inbox-tag">Administratör</span>':''}</span><span class="inbox-item__preview">${esc(u.email)} · ${esc(u.schoolClass||'')}</span><span class="inbox-item__tags"><span class="inbox-tag">${u.state.warningCount||0} varningar</span>${u.state.banned?'<span class="inbox-tag priority-urgent">Avstängd</span>':''}${u.state.mutePermanent||u.state.muteUntil&&new Date(u.state.muteUntil)>new Date()?'<span class="inbox-tag">Skrivspärr</span>':''}${u.state.pendingAppeals?'<span class="inbox-tag">'+u.state.pendingAppeals+' väntande överklaganden</span>':''}</span></span><span class="inbox-item__chevron">${mode==='users'?'Hantera ›':'›'}</span></a>`).join('')||'<section class="card muted">Inga konton i detta urval.</section>'}</div>${mode==='users'?`<div class="cms-pagination">${page>1?`<a class="btn" href="${esc(userHref(page-1))}">← Föregående</a>`:''}<span>Sida ${d.page} av ${d.pages}</span>${page<d.pages?`<a class="btn" href="${esc(userHref(page+1))}">Nästa →</a>`:''}</div>`:pageLinks('moderation',d,mode)}`;
    if(mode==='users')$('#moderation-search').onsubmit=e=>{e.preventDefault();location.hash='#moderation/users:1:'+encodeURIComponent(e.currentTarget.elements.q.value.trim());};
  };
  routes.avatars=async arg=>{
    const d=await api('/api/admin/avatars?page='+(Number(arg)||1));
    view.innerHTML=`<div class="page-head"><div><h1>Profilbilder</h1><p class="muted">Granska uppladdade bilder och ta bort olämpliga profilbilder. Användaren får då en standardavatar.</p></div><div class="inbox-count">${d.total} bilder</div></div><div class="avatar-gallery">${d.items.map(u=>`<article class="card avatar-card">${avatarMarkup(u.avatarUrl,u.name)}<strong>${esc(u.name)}</strong><span class="muted small">${esc(u.schoolClass||'Ingen klass')}</span><button class="btn btn-sm btn-danger" data-avatar="${esc(u.id)}">Ta bort profilbild</button></article>`).join('')||'<section class="card muted">Inga profilbilder att granska.</section>'}</div>${pageLinks('avatars',d)}`;
    view.onclick=async e=>{const btn=e.target.closest('[data-avatar]');if(!btn||!confirm('Ta bort profilbilden? Kontot påverkas inte i övrigt.'))return;btn.disabled=true;try{await api('/api/admin/avatars/'+btn.dataset.avatar,'DELETE');toast('Profilbilden togs bort.');await routes.avatars(arg);}catch(error){toast(error.message,true);btn.disabled=false;}};
  };
  routes.sessions=async arg=>{
    const d=await api('/api/admin/sessions?page='+(Number(arg)||1));
    view.innerHTML=`<div class="page-head"><div><h1>Inloggade sessioner</h1><p class="muted">Hantera aktiva sessioner för konton du har rätt att hantera. Inga IP-adresser eller sessionstokens visas.</p></div><div class="inbox-count">${d.total} aktiva</div></div><section class="card"><div class="users-table-wrap"><table><thead><tr><th>Användare</th><th>Enhet</th><th>Inloggad</th><th>Upphör</th><th></th></tr></thead><tbody>${d.items.map(s=>`<tr><td><strong>${esc(s.name)}</strong></td><td>${esc(s.device)}</td><td>${fmt(s.createdAt)}</td><td>${fmt(s.expiresAt)}</td><td><button class="btn btn-sm btn-danger" data-session="${esc(s.id)}">Logga ut enheten</button></td></tr>`).join('')}</tbody></table></div>${d.items.length?'':'<p class="muted">Inga aktiva sessioner.</p>'}</section>${pageLinks('sessions',d)}`;
    view.onclick=async e=>{const btn=e.target.closest('[data-session]');if(!btn||!confirm('Avsluta den här sessionen? Användaren behöver logga in igen.'))return;btn.disabled=true;try{await api('/api/admin/sessions/'+btn.dataset.session,'DELETE');toast('Sessionen avslutades.');await routes.sessions(arg);}catch(error){toast(error.message,true);btn.disabled=false;}};
  };
  routes.gallery=async arg=>{
    const [filter,page]=String(arg||'all:1').split(':');
    const d=await api('/api/admin/gallery?page='+(Number(page)||1)+(filter==='draft'||filter==='published'?'&status='+filter:''));
    view.innerHTML=`<div class="page-head"><div><h1>Galleri</h1><p class="muted">Dela minnen från elevkårens aktiviteter. Hantera bilder, titlar och beskrivningar.</p></div><div class="actions"><a href="/galleri" target="_blank" rel="noopener" class="btn">Visa galleriet ↗</a><button type="button" id="gallery-add" class="btn btn-primary">+ Ny bild</button></div></div><nav class="account-tabs">${[['all','Alla'],['published','Publicerade'],['draft','Utkast']].map(([k,l])=>`<a href="#gallery/${k}:1" class="${filter===k?'active':''}">${l}</a>`).join('')}</nav><p class="muted">${d.total} bilder</p><div class="cms-gallery-grid">${d.items.map(item=>`<article class="card cms-gallery-card"><img src="${esc(item.imageUrl)}" alt="${esc(item.alt)}" loading="lazy"><div class="cms-gallery-top"><span class="badge ${item.status==='published'?'pub':'draft'}">${item.status==='published'?'Publicerad':'Utkast'}</span></div><h2>${esc(item.title)}</h2><p>${esc(item.description)}</p><div class="actions"><button type="button" class="btn btn-sm" data-gallery-edit="${esc(item.id)}">Redigera</button><button type="button" class="btn btn-sm btn-danger" data-gallery-delete="${esc(item.id)}">Ta bort</button></div></article>`).join('')||'<section class="card muted">Inga bilder ännu. Lägg till den första!</section>'}</div>${pageLinks('gallery',d,filter)}`;
    const open=item=>{
      const md=modal(item?'Redigera bild':'Ny galleribild',`<form id="gallery-form"><div class="field"><label for="gallery-title">Titel</label><input id="gallery-title" name="title" required maxlength="120" value="${esc(item?.title||'')}"></div><div class="field"><label for="gallery-description">Beskrivning</label><textarea id="gallery-description" name="description" rows="4" maxlength="1500">${esc(item?.description||'')}</textarea></div><div class="field"><label for="gallery-alt">Alternativtext (beskriv motivet)</label><input id="gallery-alt" name="alt" required maxlength="200" value="${esc(item?.alt||'')}"></div><div class="field"><label for="gallery-file">Bildfil · JPG, PNG eller WEBP</label><input id="gallery-file" type="file" accept="image/jpeg,image/png,image/webp" ${item?'':'required'}><div class="hint">Bilden komprimeras automatiskt och metadata tas bort.</div><div class="cms-gallery-preview" id="gallery-preview">${item?'<img src="'+esc(item.imageUrl)+'" alt="">':'Välj en bild'}</div></div><div class="field"><label for="gallery-status">Status</label><select id="gallery-status" name="status"><option value="draft" ${item?.status!=='published'?'selected':''}>Utkast</option><option value="published" ${item?.status==='published'?'selected':''}>Publicerad</option></select></div><label class="permission-choice"><input type="checkbox" name="confirmRights"><span>Jag har rätt att publicera bilden och har kontrollerat att personer på bilden får visas offentligt.</span></label><div class="actions"><button class="btn btn-primary" type="submit">Spara bild</button></div></form>`,true);
      const form=$('#gallery-form',md.el),file=$('#gallery-file',md.el),preview=$('#gallery-preview',md.el),submit=$('button[type=submit]',form);let image,processing=false;
      file.onchange=async()=>{image=undefined;const selected=file.files[0];if(!selected)return;processing=true;submit.disabled=true;file.disabled=true;
        try{if(!['image/jpeg','image/png','image/webp'].includes(selected.type)||selected.size>15*1024*1024)throw Error('Välj en JPG, PNG eller WEBP på högst 15 MB.');
          const bmp=await createImageBitmap(selected);try{const k=Math.min(1,1600/Math.max(bmp.width,bmp.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*k));c.height=Math.max(1,Math.round(bmp.height*k));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bmp,0,0,c.width,c.height);
          for(const q of [.85,.7,.55,.4]){image=c.toDataURL('image/jpeg',q);if(image.length<=800023)break;}if(!image||image.length>800023)throw Error('Bilden är för stor efter komprimering. Välj en mindre bild.');
          preview.replaceChildren();const img=document.createElement('img');img.src=image;img.alt='Förhandsvisning';preview.append(img);
          }finally{bmp.close();}
        }catch(e){image=undefined;file.value='';toast(e.message,true);}finally{processing=false;submit.disabled=false;file.disabled=false;}};
      form.onsubmit=guard(submit,async e=>{e.preventDefault();if(processing||(!item&&!image))throw Error('Välj en bild först.');const data={title:form.elements.title.value,description:form.elements.description.value,alt:form.elements.alt.value,status:form.elements.status.value,confirmRights:form.elements.confirmRights.checked};if(image)data.image=image;if(data.status==='published'&&!data.confirmRights)throw Error('Bekräfta att bilden får publiceras.');await api('/api/admin/gallery'+(item?'/'+item.id:''),item?'PUT':'POST',data);md.close();toast('Bilden sparades.');await routes.gallery(arg);});
    };
    $('#gallery-add').onclick=()=>open();
    view.onclick=async e=>{const edit=e.target.closest('[data-gallery-edit]'),del=e.target.closest('[data-gallery-delete]');if(edit)open(d.items.find(i=>i.id===edit.dataset.galleryEdit));if(del&&confirm('Ta bort bilden permanent från galleriet?')){del.disabled=true;try{await api('/api/admin/gallery/'+del.dataset.galleryDelete,'DELETE');toast('Bilden togs bort.');await routes.gallery(arg);}catch(error){toast(error.message,true);del.disabled=false;}}};
  };
  routes.confessions=async arg=>{
    const [tab,monthArg,pageArg]=String(arg||'pending:all:1').split(':');
    const status=tab==='published'?'published':'pending',month=/^\d{4}-(0[1-9]|1[0-2])$/.test(monthArg||'')?monthArg:'all';
    const page=Math.max(1,Number(pageArg)||1);
    const d=await api('/api/admin/confessions?status='+status+'&page='+page+(status==='published'&&month!=='all'?'&month='+month:''));
    if(page>d.pages){location.hash='#confessions/'+status+':'+month+':'+d.pages;return;}
    const monthName=m=>new Date(m+'-15T12:00:00Z').toLocaleDateString('sv-SE',{year:'numeric',month:'long',timeZone:'Europe/Stockholm'});
    view.innerHTML=`<div class="page-head"><div><h1>Confessions</h1><p class="muted">Granska anonyma texter innan de blir offentliga.</p></div><a class="btn" href="/confessions" target="_blank" rel="noopener">Visa publika sidan ↗</a></div>
      <div class="confession-admin-summary"><section class="card"><span class="muted small">Väntar på granskning</span><strong>${d.pending}</strong></section><section class="card"><span class="muted small">Publicerade</span><strong>${d.published}</strong></section></div>
      <nav class="account-tabs"><a href="#confessions/pending:all:1" class="${status==='pending'?'active':''}">Att granska · ${d.pending}</a><a href="#confessions/published:all:1" class="${status==='published'?'active':''}">Publicerade · ${d.published}</a></nav>
      <section class="card confession-moderation-note"><strong>Granska med omsorg</strong><p class="muted">Publicera aldrig hot, rykten, kränkningar, sexuellt innehåll, känsliga uppgifter eller detaljer som kan identifiera en elev. Vid oro för någons säkerhet, följ skolans rutiner och kontakta ansvarig vuxen. Godkänn endast trygga texter. Nekade texter tas bort direkt.</p></section>
      ${status==='published'?'<div class="field confession-month-field"><label for="confession-admin-month">Publiceringsmånad</label><select id="confession-admin-month"><option value="all">Alla månader</option>'+d.months.map(m=>'<option value="'+esc(m)+'" '+(m===month?'selected':'')+'>'+esc(monthName(m))+'</option>').join('')+'</select></div>':''}
      <div class="confession-admin-list">${d.items.map(c=>`<article class="card confession-admin-card"><div class="confession-admin-top"><span class="badge ${status==='pending'?'sched':'pub'}">${status==='pending'?'Väntar':'Publicerad'}</span><small class="muted">${fmt(status==='pending'?c.createdAt:c.publishedAt)}</small></div><p class="confession-admin-text">${esc(c.body)}</p><div class="actions"><button type="button" class="btn btn-primary" data-confession-edit="${esc(c.id)}">${status==='pending'?'Granska & godkänn':'Redigera'}</button><button type="button" class="btn btn-danger" data-confession-delete="${esc(c.id)}">${status==='pending'?'Neka & radera':'Radera'}</button>${status==='published'?'<button type="button" class="btn" data-confession-replies="'+esc(c.id)+'">Kommentarer</button>':''}</div></article>`).join('')||'<section class="card muted">'+(status==='pending'?'Inga texter väntar på granskning.':'Inga publicerade texter i detta urval.')+'</section>'}</div>${pageLinks('confessions',d,status+':'+month)}`;
    const filter=$('#confession-admin-month');if(filter)filter.onchange=()=>location.hash='#confessions/published:'+filter.value+':1';
    view.onclick=async e=>{
      const edit=e.target.closest('[data-confession-edit]'),del=e.target.closest('[data-confession-delete]'),replies=e.target.closest('[data-confession-replies]');
      if(replies){
        const id=replies.dataset.confessionReplies,md=modal('Kommentarer', '<div id="admin-reply-list" class="cms-reply-list"><p class="muted">Laddar…</p></div>',true),target=$('#admin-reply-list',md.el);let page=1;
        const load=async()=>{try{const data=await api('/api/admin/confessions/'+id+'/comments?page='+page);target.innerHTML=`<p class="muted">${data.total} kommentarer · Sida ${data.page} av ${data.pages}</p>${data.items.map(c=>`<article class="card cms-reply"><strong>${esc(c.author.name)}</strong><small class="muted">${esc(c.author.schoolClass)} · ${fmt(c.createdAt)}</small><p class="confession-admin-text">${esc(c.body)}</p><div class="actions"><span class="badge ${c.hidden?'draft':'pub'}">${c.hidden?'Dold':'Synlig'}</span><button type="button" class="btn" data-reply-id="${esc(c.id)}" data-reply-hidden="${c.hidden?'false':'true'}" data-decision-removal="${c.decisionRemoval===true}">${c.hidden?'Återställ':'Dölj'}</button></div></article>`).join('')||'<p class="muted">Inga kommentarer ännu.</p>'}<div class="actions"><button type="button" class="btn" data-reply-page="${page-1}" ${page<=1?'disabled':''}>Föregående</button><button type="button" class="btn" data-reply-page="${page+1}" ${page>=data.pages?'disabled':''}>Nästa</button></div>`;}catch(error){target.textContent=error.message;}};
        target.onclick=async ev=>{const action=ev.target.closest('[data-reply-id]'),pagination=ev.target.closest('[data-reply-page]');if(pagination){page=Number(pagination.dataset.replyPage);await load();}if(action){const hidden=action.dataset.replyHidden==='true',reason=!hidden&&action.dataset.decisionRemoval==='true'?prompt('Motivering till återställning (minst 5 tecken):'):undefined;if(reason===null)return;action.disabled=true;try{await api('/api/admin/confessions/'+id+'/comments/'+action.dataset.replyId,'PATCH',{hidden,reason});await load();toast('Kommentaren uppdaterades.');}catch(error){toast(error.message,true);action.disabled=false;}}};await load();return;
      }
      if(edit){const c=d.items.find(x=>x.id===edit.dataset.confessionEdit);if(!c)return;
        const md=modal(status==='pending'?'Granska text':'Redigera publicerad text',`<form id="confession-review"><div class="field"><label for="confession-review-text">Text (kan redigeras för att skydda andra)</label><textarea id="confession-review-text" name="body" rows="8" minlength="5" maxlength="1000" required>${esc(c.body)}</textarea></div><p class="muted small">Publicera inte information som kan identifiera någon. Kontrollera även att texten inte innehåller kränkningar eller hot.</p><label class="permission-choice"><input type="checkbox" name="reviewed" required><span>Jag har granskat texten och bedömer att den är lämplig att visa offentligt.</span></label><div class="actions"><button type="submit" class="btn btn-primary">${status==='pending'?'Godkänn och publicera':'Spara ändringar'}</button></div></form>`,true);
        const form=$('#confession-review',md.el),button=$('button[type=submit]',form);form.onsubmit=guard(button,async ev=>{ev.preventDefault();await api('/api/admin/confessions/'+c.id,'PATCH',{action:status==='pending'?'approve':'edit',body:form.elements.body.value,reviewed:form.elements.reviewed.checked});md.close();toast(status==='pending'?'Texten publicerades.':'Texten uppdaterades.');await routes.confessions(arg);});
      }
      if(del&&confirm(status==='pending'?'Neka texten och radera den permanent?':'Radera den publicerade texten permanent?')){del.disabled=true;try{await api('/api/admin/confessions/'+del.dataset.confessionDelete+'?action='+(status==='pending'?'reject':'remove'),'DELETE');toast('Texten raderades.');await routes.confessions(arg);}catch(error){toast(error.message,true);del.disabled=false;}}
    };
  };
  /* ---------- Router ---------- */
  async function badgeUpdate() {
    try { const s = await api('/api/admin/stats'); const b = $('#badge'); b.hidden = !s.unread; b.textContent = s.unread; } catch {}
  }
  async function router() {
    if (analyticsRefreshTimer) { clearInterval(analyticsRefreshTimer); analyticsRefreshTimer = null; }
    const [name, arg] = (location.hash.slice(1) || 'dashboard').split('/');
    const required = { dashboard: 'dashboard', posts: 'posts', gallery:'gallery', confessions:'confessions', editor: 'posts', board: 'board', messages: 'messages', users: 'users', membership: 'membership', analytics: 'analytics', comments:'comments',reports:'reports',moderation:'moderation',avatars:'avatars',sessions:'sessions', settings: 'settings' };
    const permission = required[name];
    const accountAccess=hasPermission('users')||hasPermission('admin_manage')||hasPermission('admin_create');
    if (permission && !(name==='users'?accountAccess:hasPermission(permission))) {
      const firstAllowed = ['dashboard', 'posts', 'gallery', 'confessions', 'board', 'messages', 'membership', 'analytics', 'settings', 'users','comments','reports','moderation','avatars','sessions'].find((key) => key==='users'?accountAccess:hasPermission(key));
      if (firstAllowed && location.hash !== '#' + firstAllowed) { location.hash = '#' + firstAllowed; return; }
      view.innerHTML = '<section class="card"><h2>Ingen åtkomst</h2><p class="muted">Ditt konto har ännu inte fått behörighet till något avsnitt. Kontakta huvudadministratören.</p></section>';
      return;
    }
    $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === (name === 'editor' ? 'posts' : name)));
    $('#side').classList.remove('open');
    view.onclick = null;
    view.innerHTML = '<p class="muted">Laddar…</p>';
    try { await (routes[name] || routes.dashboard)(arg); }
    catch (e) { view.innerHTML = `<div class="card"><strong>${esc(e.message)}</strong></div>`; }
    window.scrollTo(0, 0);
    badgeUpdate();
  }
  async function loadMe() {
    me = await api('/api/auth/me');
    if (me.isAdmin !== true) { location.replace('/profil'); throw Error('Ingen administratörsbehörighet.'); }
    $('#me').textContent = me.name || me.email;
    $$('[data-permission]').forEach((link) => { link.hidden = link.dataset.permission==='users'?!(hasPermission('users')||hasPermission('admin_manage')||hasPermission('admin_create')):!hasPermission(link.dataset.permission); });
    document.body.classList.add('ready');
  }
  $('#logout').onclick = async () => { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); location.href = '/login.html'; };
  $('#menu-btn').onclick = () => $('#side').classList.toggle('open');
  addEventListener('hashchange', router);
  loadMe().then(router).catch((e) => { document.body.classList.add('ready'); view.innerHTML = `<div class="card"><strong>${esc(e.message)}</strong><p class="muted">Försök ladda om sidan.</p></div>`; });
})();
