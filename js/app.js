(() => {
  'use strict';
  document.documentElement.classList.add('js');

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (d) => new Date(d).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' });
  async function api(url, opts) {
    const r = await fetch(url, opts);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Något gick fel.');
    return j;
  }

  let S = {};
  const NAV = [['/', 'Hem'], ['/om-oss.html', 'Om oss'], ['/styrelsen.html', 'Styrelsen'], ['/nyheter.html', 'Nyheter'], ['/kontakt.html', 'Kontakt']];

  /* ---------- Header & footer (samma på alla sidor) ---------- */
  function buildChrome() {
    const path = location.pathname.replace(/\/$/, '') || '/';
    const active = (href) => (href === '/' ? path === '/' || path === '/index.html' : path === href || path === href.replace('.html', '') || (href === '/nyheter.html' && path.startsWith('/nyheter/')));
    $('#site-header').innerHTML = `
      <header class="site-header" id="hdr"><div class="container nav">
        <a class="brand" href="/" aria-label="Elevkåren – startsida"><img src="/images/logo-64.png" width="48" height="48" alt=""><span>Elevkåren<small>Praktiska Gymnasiet Kalmar</small></span></a>
        <nav class="nav-links" id="nav" aria-label="Huvudmeny">${NAV.map(([h, t], i) => `<a href="${h}" style="--i:${i}" ${active(h) ? 'class="active" aria-current="page"' : ''}>${t}</a>`).join('')}<div class="nav-cta" style="--i:${NAV.length}"><a class="btn btn-light" href="/bli-medlem.html">Bli medlem</a><a class="btn btn-outline" href="/login.html">Logga in</a></div></nav>
        <div class="nav-actions">
          <a class="btn btn-outline btn-sm" href="/login.html">Logga in</a>
          <a class="btn btn-light btn-sm" href="/bli-medlem.html">Bli medlem</a>
          <button class="burger" id="burger" aria-label="Öppna meny" aria-expanded="false"><span></span><span></span></button>
        </div>
      </div></header><div class="progress" id="progress" aria-hidden="true"></div>`;
    $('#site-footer').innerHTML = `
      <footer class="site-footer"><div class="container">
        <div class="foot-grid">
          <div class="foot-brand"><img src="/images/logo-256.png" alt="" width="84" height="84"><p>Elevkåren vid Praktiska Gymnasiet Kalmar – vi gör skoltiden bättre.</p></div>
          <div><h4>Utforska</h4><ul>${NAV.map(([h, t]) => `<li><a href="${h}">${t}</a></li>`).join('')}<li><a href="/bli-medlem.html">Bli medlem</a></li></ul></div>
          <div><h4>Kontakt</h4><ul><li><a href="mailto:${esc(S.contactEmail || '')}">${esc(S.contactEmail || '')}</a></li>${S.phone ? `<li>${esc(S.phone)}</li>` : ''}<li>${esc(S.address || '')}</li></ul></div>
          <div><h4>Följ oss</h4><ul>${social().map(([n, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${n}</a></li>`).join('') || '<li style="opacity:.6">–</li>'}</ul></div>
        </div>
        <div class="foot-bottom"><span>© ${new Date().getFullYear()} Elevkåren vid Praktiska Gymnasiet Kalmar</span><a href="/login.html">Logga in</a></div>
      </div></footer>`;

    const hdr = $('#hdr'), bar = $('#progress');
    let ticking = false;
    const onScroll = () => {
      ticking = false;
      hdr.classList.toggle('scrolled', scrollY > 30);
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    };
    onScroll();
    addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
    addEventListener('resize', onScroll, { passive: true });
    const burger = $('#burger');
    const setMenu = (o) => {
      hdr.classList.toggle('open', o);
      burger.setAttribute('aria-expanded', o);
      burger.setAttribute('aria-label', o ? 'Stäng meny' : 'Öppna meny');
      document.body.style.overflow = o ? 'hidden' : '';
    };
    burger.addEventListener('click', () => setMenu(!hdr.classList.contains('open')));
    $('#nav').addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && hdr.classList.contains('open')) setMenu(false); });
    matchMedia('(min-width: 1021px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });
    document.querySelectorAll('[data-member-link]').forEach((a) => S.memberLink && (a.href = S.memberLink));
  }
  const social = () => [['Instagram', S.instagram], ['Facebook', S.facebook], ['TikTok', S.tiktok]].filter(([, u]) => u);

  /* ---------- Animationer ---------- */
  let io, hot;
  // På touchskärmar finns ingen hover – där spelas samma effekter upp när
  // ett kort glider in i mitten av skärmen.
  const touch = matchMedia('(hover: none)').matches;
  const HOT = '.card-news, .do, .person, .value, .step, .benefit, .emblem-frame';
  function reveal() {
    const els = document.querySelectorAll('.reveal:not(.in)');
    if (!('IntersectionObserver' in window)) return els.forEach((e) => e.classList.add('in'));
    io = io || new IntersectionObserver((en) => en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    els.forEach((e) => io.observe(e));
    if (touch) {
      hot = hot || new IntersectionObserver((en) => en.forEach((x) => x.target.classList.toggle('is-hot', x.isIntersecting)), { rootMargin: '-42% 0px -42% 0px' });
      document.querySelectorAll(HOT).forEach((e) => { if (!e.dataset.hot) { e.dataset.hot = 1; hot.observe(e); } });
    }
  }
  // Glans över knappar vid tryck (motsvarar hover-glansen på dator)
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.btn');
    if (!b) return;
    b.classList.remove('tap'); void b.offsetWidth; b.classList.add('tap');
    setTimeout(() => b.classList.remove('tap'), 800);
  });

  /* ---------- Renderare ---------- */
  const postCard = (p) => `
    <a class="card-news reveal" href="/nyheter/${esc(p.slug)}">
      <div class="card-news__img">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : `<img class="ph" src="/images/logo-256.png" alt="">`}</div>
      <div class="card-news__body">
        <div class="meta"><span>${esc(p.category)}</span><time datetime="${esc(p.publishedAt)}">${fmt(p.publishedAt)}</time></div>
        <h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p><span class="more">Läs mer →</span>
      </div>
    </a>`;
  const person = (m) => `
    <article class="person reveal">
      <div class="person__img"><img src="${esc(m.image || '/images/placeholder-person.svg')}" alt="${esc(m.name)}" loading="lazy"></div>
      <h3>${esc(m.name)}</h3><p class="role">${esc(m.role)}</p>
      ${m.email ? `<a class="mail" href="mailto:${esc(m.email)}">${esc(m.email)}</a>` : ''}
    </article>`;

  async function loadBoard() {
    const el = $('#board');
    if (!el) return;
    try {
      const list = await api('/api/board');
      el.innerHTML = list.length ? list.map(person).join('') : '<div class="empty">Styrelsen presenteras snart.</div>';
    } catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
    reveal();
  }

  /* ---------- Sidor ---------- */
  const pages = {
    async home() {
      $('#hero-title').textContent = S.heroTitle || $('#hero-title').textContent;
      $('#hero-sub').textContent = S.heroSubtitle || $('#hero-sub').textContent;
      const words = ['Gemenskap', 'Inflytande', 'Möjligheter', 'Minnen för livet', 'Elevkåren Kalmar'];
      $('#ticker').innerHTML = [...words, ...words, ...words, ...words].map((w) => `<span>${w}</span>`).join('');
      const imgs = S.heroImages || [];
      if (imgs.length) {
        $('#hero').classList.add('has-photos');
        const box = $('#hero-slides');
        box.innerHTML = imgs.map((u) => `<div class="hero-slide" style="background-image:url('${esc(u)}')"></div>`).join('');
        const slides = [...box.children];
        let i = 0;
        slides[0].classList.add('on');
        if (slides.length > 1) setInterval(() => { slides[i].classList.remove('on'); i = (i + 1) % slides.length; slides[i].classList.add('on'); }, 6500);
      }
      try {
        const { posts } = await api('/api/posts?limit=3');
        $('#latest-news').innerHTML = posts.length ? posts.map(postCard).join('') : '<div class="empty">Inga nyheter ännu – titta in snart!</div>';
      } catch (e) { $('#latest-news').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
      loadBoard();
    },
    async about() {},
    async board() { loadBoard(); },
    async news() {
      let page = 1, cat = '';
      const list = $('#news-list'), more = $('#more'), chips = $('#chips');
      async function load(reset) {
        try {
          const d = await api(`/api/posts?limit=9&page=${page}${cat ? '&category=' + encodeURIComponent(cat) : ''}`);
          if (reset) {
            list.innerHTML = '';
            list.classList.toggle('featured', !cat && d.posts.length >= 3);
            chips.innerHTML = ['', ...d.categories].map((c) => `<button class="chip ${c === cat ? 'on' : ''}" data-c="${esc(c)}">${c ? esc(c) : 'Alla'}</button>`).join('');
          }
          if (d.posts.length) list.insertAdjacentHTML('beforeend', d.posts.map(postCard).join(''));
          else if (reset) list.innerHTML = '<div class="empty">Inga nyheter hittades.</div>';
          more.hidden = page >= d.pages;
          reveal();
        } catch (e) { list.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
      }
      chips.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; cat = b.dataset.c; page = 1; load(true); });
      more.addEventListener('click', () => { page++; load(false); });
      load(true);
    },
    async article() {
      const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
      const box = $('#article');
      try {
        const p = await api('/api/posts/' + encodeURIComponent(slug));
        document.title = `${p.title} – Elevkåren Praktiska Gymnasiet Kalmar`;
        box.innerHTML = `
          <section class="article-hero"><div class="container">
            <div class="meta"><span>${esc(p.category)}</span><time datetime="${esc(p.publishedAt)}">${fmt(p.publishedAt)}</time></div>
            <h1>${esc(p.title)}</h1>${p.summary ? `<p class="lead">${esc(p.summary)}</p>` : ''}
          </div></section>
          ${p.image ? `<img class="article-cover" src="${esc(p.image)}" alt="">` : ''}
          <div class="article-body">${p.content}</div>
          <div class="article-foot"><a class="btn btn-outline-dark" href="/nyheter.html">← Alla nyheter</a></div>`;
        const { posts } = await api('/api/posts?limit=4');
        const rel = posts.filter((x) => x.slug !== p.slug).slice(0, 3);
        if (rel.length) { $('#related').innerHTML = rel.map(postCard).join(''); $('#related-wrap').hidden = false; reveal(); }
      } catch (e) {
        document.title = 'Artikeln hittades inte';
        box.innerHTML = `<section class="article-hero"><div class="container"><h1>Artikeln hittades inte</h1><p class="lead">Den kan ha tagits bort eller ännu inte publicerats.</p><p style="margin-top:30px"><a class="btn btn-light" href="/nyheter.html">Till nyheterna</a></p></div></section>`;
      }
    },
    async member() {},
    async contact() {
      $('#c-email').textContent = S.contactEmail; $('#c-email').href = 'mailto:' + S.contactEmail;
      $('#c-address').textContent = S.address || '';
      if (S.phone) { $('#c-phone-wrap').hidden = false; $('#c-phone').textContent = S.phone; $('#c-phone').href = 'tel:' + S.phone.replace(/\s/g, ''); }
      if (social().length) { $('#c-social-wrap').hidden = false; $('#c-social').innerHTML = social().map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${n}</a>`).join(' · '); }
      const form = $('#contact-form'), msg = $('#form-msg');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button');
        btn.disabled = true; msg.hidden = true;
        try {
          await api('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
          msg.className = 'notice ok'; msg.textContent = 'Tack! Ditt meddelande har skickats. Vi återkommer så snart vi kan.'; form.reset();
        } catch (ex) { msg.className = 'notice'; msg.textContent = ex.message; }
        msg.hidden = false; btn.disabled = false;
      });
    },
  };

  (async function init() {
    try { S = await api('/api/settings'); } catch {}
    buildChrome();
    const aboutEl = $('#about-text');
    if (aboutEl && S.aboutText) aboutEl.textContent = S.aboutText;
    reveal();
    const fn = pages[document.body.dataset.page];
    if (fn) fn();
  })();
})();
