(() => {
  'use strict';
  document.documentElement.classList.add('js');

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (d) => new Date(d).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' });
  async function api(url, opts) {
    const r = await fetch(url, opts);
    const raw=(await r.text()).replace(/^\uFEFF/,'').trim();
    let j; try { j=JSON.parse(raw); } catch { throw Error('Servern svarade inte med giltiga uppgifter.'); }
    if (!r.ok) throw new Error(j.error || 'Något gick fel.');
    return j;
  }

  let S = {}, account = null;
  const accountAvatar = a => /^\/api\/avatars\/[0-9a-f]{32}$/.test(a?.avatarUrl||'')?'<img src="'+esc(a.avatarUrl)+'" alt="">':esc((a?.firstName||a?.name||'?').slice(0,1)+(a?.lastName||'').slice(0,1));
  const accountLink = (small=false) => account ? '<a class="profile-avatar avatar-'+(['navy','wine','forest','violet'].includes(account.avatarColor)?account.avatarColor:'navy')+'" href="/profil" aria-label="Min profil" title="Min profil">'+accountAvatar(account)+'</a>' : '<a class="btn btn-outline'+(small?' btn-sm':'')+'" href="/login.html">Logga in</a>';
  const NAV = [['/', 'Hem'], ['/om-oss.html', 'Om oss'], ['/styrelsen.html', 'Styrelsen'], ['/nyheter.html', 'Nyheter'], ['/galleri', 'Galleri'], ['/confessions', 'Confessions'], ['/kontakt.html', 'Kontakt']];

  /* ---------- Header & footer (samma på alla sidor) ---------- */
  function buildChrome() {
    const path = location.pathname.replace(/\/$/, '') || '/';
    const active = (href) => (href === '/' ? path === '/' || path === '/index.html' : path === href || path === href.replace('.html', '') || (href === '/nyheter.html' && path.startsWith('/nyheter/')));
    $('#site-header').innerHTML = `
      <header class="site-header" id="hdr"><div class="container nav">
        <a class="brand" href="/" aria-label="Elevkåren – startsida"><img src="/images/logo-64.png" width="48" height="48" alt=""><span>Elevkåren<small>Praktiska Gymnasiet Kalmar</small></span></a>
        <nav class="nav-links" id="nav" aria-label="Huvudmeny">${NAV.map(([h, t], i) => `<a href="${h}" style="--i:${i}" ${active(h) ? 'class="active" aria-current="page"' : ''}>${t}</a>`).join('')}<div class="nav-cta" style="--i:${NAV.length}"><a class="btn btn-light" href="/bli-medlem.html">Bli medlem</a>${accountLink()}<div class="menu-theme">${window.siteTheme?.markup()||''}</div></div></nav>
        <div class="nav-actions">
          <a class="btn btn-light btn-sm" href="/bli-medlem.html">Bli medlem</a>
          ${accountLink(true)}
          <div class="nav-theme">${window.siteTheme?.markup()||''}</div>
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
        <div class="foot-legal"><a href="/integritet.html">Integritet & cookies</a><a href="/villkor.html">Villkor</a><button type="button" id="cookie-settings">Cookieinställningar</button>${window.siteTheme?.markup()||''}</div>
        <div class="foot-bottom"><span>© ${new Date().getFullYear()} Elevkåren vid Praktiska Gymnasiet Kalmar</span><a href="${account?'/profil':'/login.html'}">${account?'Min profil':'Logga in'}</a></div>
      </div></footer>`;

    window.siteTheme?.apply();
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
    matchMedia('(min-width: 1281px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });
    document.querySelectorAll('[data-member-link]').forEach((a) => S.memberLink && (a.href = S.memberLink));
  }
  const social = () => [['Instagram', S.instagram], ['Facebook', S.facebook], ['TikTok', S.tiktok]].filter(([, u]) => u);


  /* ---------- Medlemsstatus och cookieval ---------- */
  function cookie(name) {
    try {
      const match = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='));
      return match ? decodeURIComponent(match.slice(name.length + 1)) : '';
    } catch { return ''; }
  }
  function setCookie(name, value, maxAge) {
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  }
  function deleteCookie(name) {
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  }
  function makeAnalyticsId() {
    if(document.body.dataset.page==='confessions')return;
    if (cookie('site_analytics_id')) return;
    const id = crypto.randomUUID();
    setCookie('site_analytics_id', id, 30 * 24 * 60 * 60);
  }
  let talkSiloStarted = false;
  let talkSiloReloading = false;
  function loadTalkSilo() {
    if(document.body.dataset.page==='confessions')return;
    // Account pages can display passwords, TOTP keys and recovery codes. Never load third-party widgets there.
    if(document.body.dataset.page==='profile'||/^\/(?:profil|login|admin)(?:\/|\.html|$)/i.test(location.pathname))return;
    // Fail closed at the sole script-loading boundary, even if a future caller
    // forgets to check consent or the browser refuses to persist the choice.
    if (cookie('site_consent') !== 'all') return;
    if (talkSiloStarted || document.querySelector('script[data-talksilo-consent]')) return;
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://talksilo.com/widget.js';
    script.dataset.key = '76990684-baf6-4e52-8bec-e628a6e13adf';
    script.dataset.talksiloConsent = 'true';
    talkSiloStarted = true;
    document.body.appendChild(script);
    // Also respect revocation in another tab, or cookie deletion by the browser.
    const recheck = () => {
      if (cookie('site_consent') !== 'all') {
        analyticsActive = false;
        deleteCookie('site_analytics_id');
        unloadTalkSilo();
      }
    };
    addEventListener('pageshow', recheck);
    addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    setInterval(() => { if (!document.hidden) recheck(); }, 2000);
  }
  function unloadTalkSilo() {
    document.querySelectorAll('script[data-talksilo-consent], iframe[src*="talksilo.com"], [id*="talksilo"], [class*="talksilo"]').forEach((element) => element.remove());
    // Removing a script element does not stop code it has already executed.
    // Reload once after revocation to discard its timers/listeners/connections.
    if (talkSiloStarted && !talkSiloReloading) {
      talkSiloReloading = true;
      location.reload();
    }
  }
  function sendAnalytics(payload) {
    if(document.body.dataset.page==='confessions')return;
    if (S.analyticsEnabled === false || cookie('site_consent') !== 'all' || !cookie('site_analytics_id')) return;
    fetch('/api/analytics/event', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {});
  }
  let analyticsListenersInstalled = false;
  let analyticsActive = false;
  let analyticsCurrentPath = '';
  let analyticsStartedAt = 0;
  let analyticsDurationSent = false;

  function sendAnalyticsDuration() {
    if (!analyticsActive || analyticsDurationSent) return;
    const seconds = Math.floor((performance.now() - analyticsStartedAt) / 1000);
    if (seconds >= 2) sendAnalytics({ type: 'duration', path: analyticsCurrentPath, seconds: Math.min(seconds, 3600) });
    analyticsDurationSent = true;
  }

  function startAnalytics() {
    if(document.body.dataset.page==='confessions')return;
    if (cookie('site_consent') !== 'all') {
      analyticsActive = false;
      return;
    }
    makeAnalyticsId();
    if (location.pathname.startsWith('/admin') || location.pathname.startsWith('/login') || location.pathname.startsWith('/profil')) return;

    analyticsActive = true;
    analyticsCurrentPath = location.pathname.slice(0, 180) || '/';
    analyticsStartedAt = performance.now();
    analyticsDurationSent = false;
    sendAnalytics({ type: 'pageview', path: analyticsCurrentPath });

    if (analyticsListenersInstalled) return;
    analyticsListenersInstalled = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        sendAnalyticsDuration();
        analyticsActive = false;
      } else if (cookie('site_consent') === 'all') {
        analyticsActive = true;
        analyticsStartedAt = performance.now();
        analyticsDurationSent = false;
      }
    });
    addEventListener('pagehide', sendAnalyticsDuration);
    document.addEventListener('click', (event) => {
      if (!analyticsActive || cookie('site_consent') !== 'all') return;
      const anchor = event.target.closest('a[href]');
      if (!anchor || anchor.hasAttribute('data-no-track')) return;
      try {
        const url = new URL(anchor.href, location.origin);
        if (!['http:', 'https:'].includes(url.protocol)) return;
        if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/login') || (url.origin===location.origin && /^\/confessions(?:\/|\.html$|$)/i.test(url.pathname))) return;
        if (url.origin === location.origin && url.pathname === location.pathname && url.hash) return;
        const target = url.origin === location.origin ? url.pathname : url.hostname + url.pathname;
        sendAnalytics({ type: 'click', path: analyticsCurrentPath, target: target.slice(0, 220) });
      } catch {}
    });
  }

  function initCookieConsent() {
    const current = cookie('site_consent');
    const render = () => {
      if (document.getElementById('cookie-consent')) return;
      const overlay = document.createElement('div');
      overlay.className = 'cookie-consent-backdrop';
      overlay.id = 'cookie-consent-backdrop';
      overlay.innerHTML = `
        <section id="cookie-consent" class="cookie-consent" role="dialog" aria-modal="true" aria-labelledby="cookie-consent-title" aria-describedby="cookie-consent-description">
          <div class="cookie-consent__mark" aria-hidden="true">🍪</div>
          <span class="cookie-consent__eyebrow">EN LITEN SAK INNAN DU BÖRJAR</span>
          <h2 id="cookie-consent-title">Mums... kakor!</h2>
          <p id="cookie-consent-description">Innan du kan fortsätta behöver du välja hur webbplatsen får använda kakor. Nödvändiga kakor kommer ihåg ditt val. Med ditt tillstånd kan vi också mäta besök och länkklick för att göra webbplatsen bättre.</p>
          <div class="cookie-consent__details"><span>✓ Nödvändiga kakor – alltid aktiva</span><span>◌ Statistik – bara om du tillåter</span><span>◌ Extern chatt – bara om du tillåter</span></div>
          <a class="cookie-consent__policy" href="/integritet.html">Läs mer i vår integritetspolicy ↗</a>
          <div class="cookie-consent__actions">
            <button type="button" data-consent="essential" class="cookie-btn cookie-btn--quiet">Bara nödvändiga</button>
            <button type="button" data-consent="reject" class="cookie-btn cookie-btn--outline">Avvisa allt</button>
            <button type="button" data-consent="all" class="cookie-btn cookie-btn--primary">Tillåt alla</button>
          </div>
          <p class="cookie-consent__footnote">Du kan ändra ditt val när som helst via Cookieinställningar i sidfoten.</p>
        </section>`;
      document.body.appendChild(overlay);
      document.body.classList.add('cookie-consent-open');
      const buttons = [...overlay.querySelectorAll('[data-consent]')];
      buttons.forEach((button) => button.addEventListener('click', () => {
        const choice = button.dataset.consent === 'all' ? 'all' : button.dataset.consent === 'reject' ? 'rejected' : 'essential';
        setCookie('site_consent', choice, 365 * 24 * 60 * 60);
        if (choice === 'all' && cookie('site_consent') === 'all') {
          makeAnalyticsId();
          loadTalkSilo();
          startAnalytics();
        } else {
          analyticsActive = false;
          // If overwriting the old consent failed, try removing it as well.
          if (choice !== 'all' && cookie('site_consent') === 'all') deleteCookie('site_consent');
          deleteCookie('site_analytics_id');
          unloadTalkSilo();
        }
        document.body.classList.remove('cookie-consent-open');
        overlay.classList.add('is-hiding');
        setTimeout(() => overlay.remove(), 260);
      }));
      requestAnimationFrame(() => overlay.classList.add('is-visible'));
      buttons[0]?.focus();
      overlay.addEventListener('keydown', (event) => {
        if (event.key !== 'Tab') return;
        const focusable = [...overlay.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      });
    };
    const privacyPaths = new Set(['/integritet', '/integritet.html', '/privacy', '/privacy.html', '/privacy-policy', '/privacy-policy.html']);
    const currentPath = location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
    const isPrivacyPage = privacyPaths.has(currentPath);
    // Låt besökaren läsa integritetsinformationen innan ett val om frivilliga kakor krävs.
    // Cookieinställningar i sidfoten kan fortfarande öppna dialogen manuellt.
    if (!isPrivacyPage && document.body.dataset.page!=='confessions' && !['all', 'essential', 'rejected'].includes(current)) render();
    const settings = document.getElementById('cookie-settings');
    settings?.addEventListener('click', render);
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-open-cookie-settings]')) {
        event.preventDefault();
        render();
      }
    });
    if (current === 'all') {
      makeAnalyticsId();
      loadTalkSilo();
      startAnalytics();
    }
  }


  function initSiteNotice() {
    if (!S.noticeEnabled || !S.noticeText || !S.noticeTitle) return;
    const page = /^\/integritet(?:\.html)?$/.test(location.pathname) ? 'privacy' : /^\/villkor(?:\.html)?$/.test(location.pathname) ? 'terms' : document.body.dataset.page;
    if (!S.noticePages?.some(p => p === 'all' || p === page)) return;
    const interval = Math.max(1, Math.min(1440, Number(S.noticeMinutes) || 5)) * 60000;
    const key = 'site_notice_last_shown';
    const show = () => {
      if (document.visibilityState === 'hidden' || document.getElementById('cookie-consent') || document.getElementById('site-notice')) return;
      try {
        const last = Number(sessionStorage.getItem(key)) || 0;
        if (Date.now() - last < interval) return;
        sessionStorage.setItem(key, String(Date.now()));
      } catch { return; }
      const notice = document.createElement('aside');
      notice.id = 'site-notice'; notice.className = 'site-notice'; notice.setAttribute('role','status');
      const close = document.createElement('button'); close.type = 'button'; close.className = 'site-notice-close'; close.textContent = '×'; close.setAttribute('aria-label','Stäng meddelandet');
      const title = document.createElement('strong'); title.textContent = S.noticeTitle;
      const body = document.createElement('p'); body.textContent = S.noticeText;
      notice.append(close,title,body); close.onclick = () => notice.remove(); document.body.appendChild(notice);
      setTimeout(() => notice.remove(),15000);
    };
    setTimeout(show,1500); setInterval(show,Math.min(interval,15000));
  }
  function initBrowserPrivacy() {
    const section = $('#browser-privacy'); if (!section) return;
    const status = $('#browser-privacy-result');
    section.addEventListener('click', async event => {
      const button = event.target.closest('[data-browser-privacy]'); if (!button) return;
      const action = button.dataset.browserPrivacy;
      if (action === 'delete' && !confirm('Radera kvarvarande statistik för denna webbläsare och stäng av frivilliga cookies?')) return;
      button.disabled = true;
      try {
        const data = await api('/api/analytics/privacy', { method:'POST', credentials:'same-origin', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action}) });
        if (action === 'export') {
          const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
          const a = document.createElement('a'); a.href=url; a.download='webblasardata.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
          status.textContent='Registerutdrag för denna webbläsare har hämtats.';
        } else {
          analyticsActive=false; deleteCookie('site_analytics_id'); setCookie('site_consent','essential',365*86400); unloadTalkSilo();
          status.textContent='Kvarvarande webbläsardata har raderats och frivilliga cookies har stängts av.';
        }
      } catch(error) { status.textContent=error.message; } finally { button.disabled=false; }
    });
  }
  function initPrivacyRequestForm() {
    const form = $('#privacy-request-form');
    if (!form) return;
    const result = $('#privacy-request-result');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      result.hidden = true;
      try {
        await api('/api/privacy-request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(new FormData(form))),
        });
        result.className = 'notice ok';
        result.textContent = 'Tack! Din begäran är mottagen. Vi kontaktar dig om vi behöver kontrollera din identitet innan vi lämnar ut uppgifter.';
        form.reset();
      } catch (error) {
        result.className = 'notice';
        result.textContent = error.message;
      }
      result.hidden = false;
      button.disabled = false;
    });
  }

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
    <article class="card-news reveal"><a class="news-card-link" href="/nyheter/${esc(p.slug)}">
      <div class="card-news__img">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy">` : `<img class="ph" src="/images/logo-256.png" alt="">`}</div>
      <div class="card-news__body">
        <div class="meta"><span>${esc(p.category)}</span><time datetime="${esc(p.publishedAt)}">${fmt(p.publishedAt)}</time></div>
        <h3>${esc(p.title)}</h3><p>${esc(p.summary)}</p><span class="more">Läs mer →</span>
      </div>
    </a><div class="news-card-reactions" data-reaction-type="post" data-reaction-id="${esc(p._id)}"></div></article>`;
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
          <div class="article-reactions"><h2>Vad tycker du?</h2><div data-reaction-type="post" data-reaction-id="${esc(p._id)}"></div></div>
          <div class="article-foot"><a class="btn btn-outline-dark" href="/nyheter.html">← Alla nyheter</a></div>`;
        if(typeof window.initArticleComments==='function')window.initArticleComments(p.slug,account);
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
      if(S.contactEmail){$('#c-email').textContent=S.contactEmail;$('#c-email').href='mailto:'+S.contactEmail;}
      if(S.address)$('#c-address').textContent=S.address;
      if (S.phone) { $('#c-phone-wrap').hidden = false; $('#c-phone').textContent = S.phone; $('#c-phone').href = 'tel:' + S.phone.replace(/\s/g, ''); }
      if (social().length) { $('#c-social-wrap').hidden = false; $('#c-social').innerHTML = social().map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${n}</a>`).join(' · '); }
      const form = $('#contact-form'), msg = $('#form-msg');
      const name=$('#f-name'),email=$('#f-email'),body=$('#f-msg'),count=$('#contact-count');
      if(account){if(!name.value)name.value=account.name||'';if(!email.value)email.value=account.email||'';}
      const updateCount=()=>count.textContent=body.value.length+' / 5000';
      body.addEventListener('input',updateCount);updateCount();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type=submit]');
        if(!form.reportValidity())return;
        btn.disabled = true; btn.setAttribute('aria-busy','true'); btn.firstElementChild.textContent='Skickar…'; msg.hidden = true;
        try {
          await api('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) });
          msg.className = 'notice ok contact-result'; msg.textContent = '✓ Tack! Ditt ärende har skickats. Vi återkommer via e-post så snart vi kan.'; form.reset(); if(account){name.value=account.name||'';email.value=account.email||'';}updateCount();
        } catch (ex) { msg.className = 'notice'; msg.textContent = ex.message; }
        msg.hidden = false; msg.focus(); btn.disabled = false; btn.removeAttribute('aria-busy'); btn.firstElementChild.textContent='Skicka meddelande';
      });
    },
  };

  (async function init() {
    await Promise.all([api('/api/settings').then(d=>S=d).catch(()=>{}),api('/api/auth/me',{cache:'no-store',credentials:'same-origin'}).then(d=>account=d).catch(()=>{})]);
    buildChrome();

    initCookieConsent();
    initPrivacyRequestForm();
    initBrowserPrivacy();
    initSiteNotice();
    const aboutEl = $('#about-text');
    if (aboutEl && S.aboutText) aboutEl.textContent = S.aboutText;
    reveal();
    const fn = pages[document.body.dataset.page];
    if (fn) fn();
  })();
})();
