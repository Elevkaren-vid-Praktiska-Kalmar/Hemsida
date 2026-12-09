// Gemensam Express-app. Används av server.js (lokalt) och Cloudflare Worker.
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const connectDB = require('./config/db');
const seed = require('./config/seed');
const { authPage, requireAuth } = require('./middleware/auth');

let ready = null;
async function ensureReady() {
  for (const key of ['MONGODB_URI', 'JWT_SECRET']) {
    if (!process.env[key]) throw Object.assign(new Error(`Servern saknar miljövariabeln ${key}.`), { userFacing: true });
  }
  await connectDB();
  // Seed once, but check connectivity on every request. This is a no-op
  // while connected and shares an in-flight reconnect during a disconnect.
  if (!ready) ready = Promise.resolve().then(seed).catch(e=>{ready=null;throw e;});
  await ready;
}

module.exports = function create({ withSite = false, compress = true, env = process.env } = {}) {
  const app = express();
  // Runtime bindings are passed explicitly by the Cloudflare Worker. Do not copy
  // request data or secrets into persistent storage.
  app.locals.runtimeEnv = env;
  app.ensureReady = ensureReady;
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'img-src': ["'self'", 'data:', 'blob:', 'https:'],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'connect-src': ["'self'", 'wss://praktiskaelevkaren.se', 'wss://www.praktiskaelevkaren.se'],
          'font-src': ["'self'", 'https://fonts.gstatic.com'],
          'upgrade-insecure-requests': null,
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );
  // Cloudflare handles edge compression. Disable Express compression in the
  // Worker because compressed Node HTTP responses are corrupted by the bridge.
  if (compress) app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // --- API (ansluter till databasen vid behov) ---
  app.use('/api', async (req, res, next) => {
    res.set('X-API-Revision','reactions-v1');
    res.set('Cache-Control','no-store');
    try {
      await ensureReady();
      next();
    } catch (e) {
      console.error('Database unavailable:', e.name, typeof e.code==='number'?e.code:'');
      res.status(503).json({
        error: e.userFacing ? e.message : 'Kunde inte ansluta till databasen. Kontrollera MONGODB_URI och att MongoDB Atlas tillåter anslutningar (Network Access).',
      });
    }
  });
  // Explicit mounts for the moderation API. Keep the public and protected
  // namespaces separate and ahead of the generic routers and API fallback.
  app.use('/api/reactions', require('./routes/reactions'));
  app.use('/api/confessions', require('./routes/confession-comments'));
  app.use('/api/confessions', require('./routes/confessions-public'));
  app.use('/api/comment-reports', require('./routes/comment-reports'));
  app.use('/api/admin/reports', requireAuth, require('./routes/comment-reports-admin'));
  app.use('/api/admin/confessions', requireAuth, require('./routes/confessions-admin'));
  app.use('/api/auth/account-status', require('./routes/account-status'));
  app.use('/api/admin/moderation', requireAuth, require('./routes/account-moderation-admin'));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api', require('./routes/public'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Hittades inte.' }));

  // --- Webbplatsen (endast när vi kör egen server; Cloudflare Pages serverar statiska filer) ---
  if (withSite) {
    // __dirname only exists in the local Node.js server, not in the Worker runtime.
    const ROOT = __dirname;
    app.use('/admin', authPage, express.static(path.join(ROOT, 'admin')));
    app.get('/nyheter/:slug', (req, res) => res.sendFile(path.join(ROOT, 'nyhet.html')));
    // Släpp bara igenom publika filer – aldrig server.js, .env, package.json m.m.
    const allow = /^\/(?:[\w-]+(?:\.html)?|(?:css|js|images)\/[\w./-]+|robots\.txt)?$/;
    app.use((req, res, next) => (allow.test(req.path) && !req.path.includes('..') ? next() : res.status(404).sendFile(path.join(ROOT, '404.html'))));
    app.use(express.static(ROOT, { extensions: ['html'], maxAge: '1h', dotfiles: 'ignore' }));
    app.use((req, res) => res.status(404).sendFile(path.join(ROOT, '404.html')));
  }

  // --- Felhantering ---
  app.use((err, req, res, next) => {
    let status = Number.isInteger(err.status)&&err.status>=400&&err.status<=599?err.status:500;
    let message = err.message;
    if (err.name === 'MulterError') {
      status = 400;
      message = err.code === 'LIMIT_FILE_SIZE' ? 'Bilden är för stor.' : 'Uppladdningen misslyckades.';
    } else if (err.name === 'CastError') {
      status = 404;
      message = 'Hittades inte.';
    } else if (err.code === 11000) {
      status = 409;
      message = 'Posten finns redan.';
    } else if (err.type === 'entity.parse.failed') {
      status = 400;
      message = 'Ogiltig begäran.';
    } else if (status === 500) {
      console.error('API failure', req.method, err.name, typeof err.code==='number'?err.code:'');
      message = 'Ett serverfel inträffade.';
    }
    if (req.path.startsWith('/api')) return res.status(status).json({ error: message });
    res.status(status).send(message);
  });

  return app;
};
