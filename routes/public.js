const router = require('express').Router();
const mongoose = require('mongoose');
const Media = require('../models/Media');
const rateLimit = require('express-rate-limit');
const Post = require('../models/Post');
const Member = require('../models/Member');
const Setting = require('../models/Setting');
const Message = require('../models/Message');
const { h, str, isEmail } = require('../utils');
const { normalizeMemberInput, submitMemberToEbas } = require('../services/ebas');

const published = () => ({ status: 'published', publishedAt: { $lte: new Date() } });

router.get(
  '/media/:id',
  h(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();
    const m = await Media.findById(req.params.id);
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': m.contentType, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    res.send(m.data);
  })
);

router.get('/health', (req, res) => res.json({ ok: true }));

// Membership details pass through this Worker to eBas and are never written to MongoDB.
const membershipLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'För många registreringsförsök. Försök igen senare eller använd eBas direkt.' },
});

router.post(
  '/membership/register',
  membershipLimiter,
  h(async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache', 'Referrer-Policy': 'no-referrer' });
    if (req.body.website) return res.json({ ok: true }); // honeypot mot spam

    const settings = await Setting.get();
    if (settings.websiteRegistrationEnabled === false) {
      return res.status(503).json({
        error: 'Webbregistreringen är för närvarande avstängd. Registrera dig via eBas i stället.',
        websiteRegistrationEnabled: false,
        memberLink: settings.memberLink,
      });
    }

    const normalized = normalizeMemberInput(req.body);
    if (!normalized.ok) return res.status(400).json({ error: normalized.error });

    const env = req.app.locals.runtimeEnv || process.env;
    const result = await submitMemberToEbas(normalized.member, {
      apiKey: env.EBAS_API_KEY,
      associationNumber: env.EBAS_ASSOCIATION_NUMBER,
    });
    if (!result.ok) {
      return res.status(result.unavailable ? 503 : 502).json({
        error: result.unavailable
          ? 'Webbregistreringen är inte tillgänglig just nu. Använd eBas-registreringen i stället.'
          : 'eBas kunde inte ta emot registreringen. Kontrollera uppgifterna eller använd eBas-registreringen.',
      });
    }
    res.json({ ok: true });
  })
);

router.get(
  '/settings',
  h(async (req, res) => {
    const s = (await Setting.get()).toObject();
    res.set('Cache-Control', 'no-store');
    delete s._id;
    delete s.__v;
    delete s.key;
    res.json(s);
  })
);

function publicMember(member) {
  return {
    _id: String(member._id),
    name: typeof member.name === 'string' ? member.name : '',
    role: typeof member.role === 'string' ? member.role : '',
    email: typeof member.email === 'string' ? member.email : '',
    image: typeof member.image === 'string' ? member.image : '',
    order: Number.isFinite(member.order) ? member.order : 0,
  };
}

router.get(
  '/board',
  h(async (req, res) => {
    const members = await Member.find()
      .sort({ order: 1, createdAt: 1 })
      .select('_id name role email image order')
      .lean();

    // Board details are public, but should never be served from a stale API cache.
    res.set('Cache-Control', 'no-store');
    res.json(members.map(publicMember));
  })
);

router.get(
  '/posts',
  h(async (req, res) => {
    const limit = Math.min(parseInt(req.query.limit) || 9, 50);
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const q = published();
    if (req.query.category) q.category = String(req.query.category);
    const [posts, total, categories] = await Promise.all([
      Post.find(q).sort({ publishedAt: -1 }).skip((page - 1) * limit).limit(limit).select('-content'),
      Post.countDocuments(q),
      Post.distinct('category', published()),
    ]);
    res.json({ posts, total, pages: Math.ceil(total / limit), categories });
  })
);

router.get(
  '/posts/:slug',
  h(async (req, res) => {
    const post = await Post.findOne({ slug: String(req.params.slug), ...published() });
    if (!post) return res.status(404).json({ error: 'Artikeln hittades inte.' });
    res.json(post);
  })
);

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Du har skickat för många meddelanden. Försök igen senare.' },
});

router.post(
  '/contact',
  contactLimiter,
  h(async (req, res) => {
    if (req.body.website) return res.json({ ok: true }); // honeypot mot spam
    const name = str(req.body.name, 120);
    const email = str(req.body.email, 200);
    const message = str(req.body.message, 5000);
    if (!name || !isEmail(email) || message.length < 5) {
      return res.status(400).json({ error: 'Fyll i namn, en giltig e-postadress och ett meddelande.' });
    }
    await Message.create({ name, email, subject: str(req.body.subject, 200), message });
    res.json({ ok: true });
  })
);

module.exports = router;
