const router = require('express').Router();
const bcrypt = require('bcryptjs');
const multer = require('multer');
const slugify = require('slugify');
const { requireAuth } = require('../middleware/auth');
const { h, str, isEmail, safeImage, safeUrl, cleanHtml } = require('../utils');
const Post = require('../models/Post');
const Member = require('../models/Member');
const User = require('../models/User');
const Setting = require('../models/Setting');
const Message = require('../models/Message');
const Media = require('../models/Media');

router.use(requireAuth);

const notFound = (res) => res.status(404).json({ error: 'Hittades inte.' });

/* ---------- Bilduppladdning (lagras i MongoDB) ---------- */
const EXT = { 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1, 'image/gif': 1 };
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3.5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    EXT[file.mimetype] ? cb(null, true) : cb(Object.assign(new Error('Endast JPG, PNG, WEBP eller GIF är tillåtet.'), { status: 400 })),
});
function looksLikeImage(buf) {
  const hex = buf.subarray(0, 12).toString('hex');
  return hex.startsWith('ffd8ff') || hex.startsWith('89504e47') || hex.startsWith('47494638') || (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250');
}

router.post(
  '/upload',
  upload.single('image'),
  h(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Ingen fil skickades.' });
    if (!looksLikeImage(req.file.buffer)) return res.status(400).json({ error: 'Filen är inte en giltig bild.' });
    const m = await Media.create({ data: req.file.buffer, contentType: req.file.mimetype, size: req.file.size });
    res.json({ url: '/api/media/' + m._id });
  })
);

/* ---------- Dashboard ---------- */
router.get(
  '/stats',
  h(async (req, res) => {
    const [published, drafts, members, unread, users, recent] = await Promise.all([
      Post.countDocuments({ status: 'published' }),
      Post.countDocuments({ status: 'draft' }),
      Member.countDocuments(),
      Message.countDocuments({ read: false }),
      User.countDocuments(),
      Post.find().sort({ updatedAt: -1 }).limit(5).select('title status publishedAt slug'),
    ]);
    res.json({ published, drafts, members, unread, users, recent });
  })
);

/* ---------- Nyheter ---------- */
async function uniqueSlug(title, excludeId) {
  const base = slugify(title, { lower: true, strict: true, locale: 'sv' }) || 'nyhet';
  let slug = base;
  let i = 2;
  while (await Post.exists({ slug, _id: { $ne: excludeId } })) slug = `${base}-${i++}`;
  return slug;
}

function postData(b) {
  const d = new Date(b.publishedAt);
  return {
    title: str(b.title, 200),
    summary: str(b.summary, 500),
    content: cleanHtml(b.content),
    image: safeImage(b.image),
    category: str(b.category, 50) || 'Nyheter',
    status: b.status === 'published' ? 'published' : 'draft',
    publishedAt: isNaN(d) ? new Date() : d,
  };
}

router.get('/posts', h(async (req, res) => res.json(await Post.find().sort({ publishedAt: -1 }).select('-content'))));

router.get(
  '/posts/:id',
  h(async (req, res) => {
    const p = await Post.findById(req.params.id);
    p ? res.json(p) : notFound(res);
  })
);

router.post(
  '/posts',
  h(async (req, res) => {
    const d = postData(req.body);
    if (!d.title) return res.status(400).json({ error: 'Rubrik krävs.' });
    d.slug = await uniqueSlug(d.title);
    d.author = req.user.name;
    res.status(201).json(await Post.create(d));
  })
);

router.put(
  '/posts/:id',
  h(async (req, res) => {
    const d = postData(req.body);
    if (!d.title) return res.status(400).json({ error: 'Rubrik krävs.' });
    const p = await Post.findByIdAndUpdate(req.params.id, d, { new: true });
    p ? res.json(p) : notFound(res);
  })
);

router.patch(
  '/posts/:id/status',
  h(async (req, res) => {
    const status = req.body.status === 'published' ? 'published' : 'draft';
    const p = await Post.findByIdAndUpdate(req.params.id, { status }, { new: true });
    p ? res.json(p) : notFound(res);
  })
);

router.delete(
  '/posts/:id',
  h(async (req, res) => {
    const p = await Post.findByIdAndDelete(req.params.id);
    p ? res.json({ ok: true }) : notFound(res);
  })
);

/* ---------- Styrelsen ---------- */
function memberData(b) {
  const email = str(b.email, 200).toLowerCase();
  return { name: str(b.name, 120), role: str(b.role, 120), email: isEmail(email) ? email : '', image: safeImage(b.image) };
}

router.get('/members', h(async (req, res) => res.json(await Member.find().sort({ order: 1, createdAt: 1 }))));

router.put(
  '/members/reorder',
  h(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    await Member.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id }, update: { order: i } } })));
    res.json({ ok: true });
  })
);

router.post(
  '/members',
  h(async (req, res) => {
    const d = memberData(req.body);
    if (!d.name || !d.role) return res.status(400).json({ error: 'Namn och befattning krävs.' });
    const last = await Member.findOne().sort({ order: -1 });
    d.order = last ? last.order + 1 : 0;
    res.status(201).json(await Member.create(d));
  })
);

router.put(
  '/members/:id',
  h(async (req, res) => {
    const d = memberData(req.body);
    if (!d.name || !d.role) return res.status(400).json({ error: 'Namn och befattning krävs.' });
    const m = await Member.findByIdAndUpdate(req.params.id, d, { new: true });
    m ? res.json(m) : notFound(res);
  })
);

router.delete(
  '/members/:id',
  h(async (req, res) => {
    const m = await Member.findByIdAndDelete(req.params.id);
    m ? res.json({ ok: true }) : notFound(res);
  })
);

/* ---------- Inloggningsuppgifter (admin-användare) ---------- */
const MIN_PW = 10;

router.get('/users', h(async (req, res) => res.json(await User.find().sort({ createdAt: 1 }).select('-passwordHash'))));

router.post(
  '/users',
  h(async (req, res) => {
    const email = str(req.body.email, 200).toLowerCase();
    const password = String(req.body.password || '');
    if (!isEmail(email)) return res.status(400).json({ error: 'Ogiltig e-postadress.' });
    if (password.length < MIN_PW) return res.status(400).json({ error: `Lösenordet måste vara minst ${MIN_PW} tecken.` });
    if (await User.exists({ email })) return res.status(409).json({ error: 'E-postadressen används redan.' });
    const u = await User.create({ email, name: str(req.body.name, 100) || 'Administratör', passwordHash: await bcrypt.hash(password, 12) });
    res.status(201).json({ _id: u._id, email: u.email, name: u.name });
  })
);

router.put(
  '/users/:id',
  h(async (req, res) => {
    const u = await User.findById(req.params.id);
    if (!u) return notFound(res);
    if (req.body.email !== undefined) {
      const email = str(req.body.email, 200).toLowerCase();
      if (!isEmail(email)) return res.status(400).json({ error: 'Ogiltig e-postadress.' });
      if (await User.exists({ email, _id: { $ne: u._id } })) return res.status(409).json({ error: 'E-postadressen används redan.' });
      u.email = email;
    }
    if (req.body.name !== undefined) u.name = str(req.body.name, 100) || 'Administratör';
    if (req.body.password) {
      if (String(req.body.password).length < MIN_PW) return res.status(400).json({ error: `Lösenordet måste vara minst ${MIN_PW} tecken.` });
      u.passwordHash = await bcrypt.hash(String(req.body.password), 12);
    }
    await u.save();
    res.json({ _id: u._id, email: u.email, name: u.name });
  })
);

router.delete(
  '/users/:id',
  h(async (req, res) => {
    if (String(req.user._id) === req.params.id) return res.status(400).json({ error: 'Du kan inte ta bort din egen inloggning.' });
    if ((await User.countDocuments()) <= 1) return res.status(400).json({ error: 'Det måste finnas minst en inloggning.' });
    const u = await User.findByIdAndDelete(req.params.id);
    u ? res.json({ ok: true }) : notFound(res);
  })
);

/* ---------- Inställningar ---------- */
router.get(
  '/settings',
  h(async (req, res) => res.json(await Setting.get()))
);

router.put(
  '/settings',
  h(async (req, res) => {
    const s = await Setting.get();
    const b = req.body;
    ['heroTitle', 'heroSubtitle', 'aboutText', 'contactEmail', 'phone', 'address'].forEach((k) => {
      if (b[k] !== undefined) s[k] = str(b[k], 1000);
    });
    if (b.memberLink !== undefined) {
      const url = safeUrl(b.memberLink);
      if (!url) return res.status(400).json({ error: 'Länken till medlemsregistreringen måste börja med https://' });
      s.memberLink = url;
    }
    ['instagram', 'facebook', 'tiktok'].forEach((k) => {
      if (b[k] !== undefined) s[k] = b[k] === '' ? '' : safeUrl(b[k]);
    });
    if (Array.isArray(b.heroImages)) s.heroImages = b.heroImages.map(safeImage).filter(Boolean).slice(0, 10);
    await s.save();
    res.json(s);
  })
);

/* ---------- Meddelanden ---------- */
router.get('/messages', h(async (req, res) => res.json(await Message.find().sort({ createdAt: -1 }).limit(200))));

router.patch(
  '/messages/:id',
  h(async (req, res) => {
    const m = await Message.findByIdAndUpdate(req.params.id, { read: !!req.body.read }, { new: true });
    m ? res.json(m) : notFound(res);
  })
);

router.delete(
  '/messages/:id',
  h(async (req, res) => {
    const m = await Message.findByIdAndDelete(req.params.id);
    m ? res.json({ ok: true }) : notFound(res);
  })
);

module.exports = router;
