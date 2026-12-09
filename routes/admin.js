const router = require('express').Router();
const bcrypt = require('bcryptjs');
const multer = require('multer');
const slugify = require('slugify');
const { requireAuth, requirePermission, requireAnyPermission, hasPermission } = require('../middleware/auth');
const { h, str, isEmail, safeImage, safeUrl, cleanHtml } = require('../utils');
const { permissionsFor } = require('../utils/permissions');
const Post = require('../models/Post');
const Member = require('../models/Member');
const User = require('../models/User');
const Setting = require('../models/Setting');
const Message = require('../models/Message');
const AnalyticsDaily = require('../models/AnalyticsDaily');
const AnalyticsRecentEvent = require('../models/AnalyticsRecentEvent');
const AnalyticsVisitorDay = require('../models/AnalyticsVisitorDay');
const { withAnalyticsWrite } = require('../utils/analytics-write');
const Session = require('../models/Session');
const AccountAnalytics = require('../models/AccountAnalytics');
const { validPassword, canManage, isAdmin, isProtectedAccount } = require('../utils/accounts');
const Media = require('../models/Media');
const Comment=require('../models/Comment');
const ConfessionComment=require('../models/ConfessionComment');
const CommentReport=require('../models/CommentReport');
const {avatarUrl}=require('../utils/accounts');
const {setCommentVisibility,validId:validModerationId}=require('../utils/account-moderation');
const {trashDates,activeMessages,liveTrash}=require('../utils/message-trash');

router.use(requireAuth);
router.use((req,res,next)=>isAdmin(req.user)&&!req.user.moderationState?.banned?next():res.status(403).json({error:'Du saknar administratörsbehörighet.'}));
router.use('/gallery',require('./gallery-admin'));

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
  requireAnyPermission('posts', 'board', 'settings'),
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
  requirePermission('dashboard'),
  h(async (req, res) => {
    const [published, drafts, members, unread, users, recent] = await Promise.all([
      Post.countDocuments({ status: 'published' }),
      Post.countDocuments({ status: 'draft' }),
      Member.countDocuments(),
      Message.countDocuments({ read: false, ...activeMessages() }),
      User.countDocuments(),
      Post.find().sort({ updatedAt: -1 }).limit(5).select('title status publishedAt slug'),
    ]);
    res.json({ published, drafts, members, unread, users, recent });
  })
);


/* ---------- Integritetsvänlig webbplatsstatistik ---------- */
router.get(
  '/analytics',
  requirePermission('analytics'),
  h(async (req, res) => {
    const range = String(req.query.range || '7d');
    const durations = { '24h': 24 * 60 * 60 * 1000, '7d': 7 * 86400000, '30d': 30 * 86400000, '1y': 365 * 86400000, '2y': 730 * 86400000 };
    if (!Object.hasOwn(durations, range)) return res.status(400).json({ error: 'Ogiltigt tidsintervall.' });

    const now = new Date();
    const start = new Date(now.getTime() - durations[range]);
    let pageViews = 0, uniqueVisitors = 0, totalDurationSeconds = 0, durationSamples = 0;
    const pages = new Map(), links = new Map(), pageDurations = new Map();
    let updatedAt = null;

    if (range === '24h') {
      const events = await AnalyticsRecentEvent.find({ createdAt: { $gte: start, $lte: now } })
        .select('type visitorHash path target seconds createdAt')
        .limit(25000).lean();
      const visitors = new Set();
      for (const event of events) {
        if (!updatedAt || event.createdAt > updatedAt) updatedAt = event.createdAt;
        if (event.type === 'pageview') {
          pageViews++;
          visitors.add(event.visitorHash);
          pages.set(event.path, (pages.get(event.path) || 0) + 1);
        } else if (event.type === 'click') {
          links.set(event.target, (links.get(event.target) || 0) + 1);
        } else if (event.type === 'duration') {
          totalDurationSeconds += event.seconds || 0;
          durationSamples++;
          const current = pageDurations.get(event.path) || { seconds: 0, samples: 0 };
          current.seconds += event.seconds || 0;
          current.samples++;
          pageDurations.set(event.path, current);
        }
      }
      uniqueVisitors = visitors.size;
    } else {
      const fromDay = start.toISOString().slice(0, 10);
      const toDay = now.toISOString().slice(0, 10);
      const days = await AnalyticsDaily.find({ day: { $gte: fromDay, $lte: toDay } }).lean();
      for (const day of days) {
        pageViews += day.pageViews || 0;
        uniqueVisitors += day.uniqueVisitors || 0;
        totalDurationSeconds += day.totalDurationSeconds || 0;
        durationSamples += day.durationSamples || 0;
        if (!updatedAt || (day.updatedAt && day.updatedAt > updatedAt)) updatedAt = day.updatedAt;
        for (const [key, count] of Object.entries(day.pageViewsByPath || {})) {
          const label = day.pageLabels?.[key] || '/';
          pages.set(label, (pages.get(label) || 0) + Number(count || 0));
        }
        for (const [key, count] of Object.entries(day.clicksByTarget || {})) {
          const label = day.linkLabels?.[key] || 'Okänd länk';
          links.set(label, (links.get(label) || 0) + Number(count || 0));
        }
        for (const [key, duration] of Object.entries(day.durationByPath || {})) {
          const label = day.pageLabels?.[key] || '/';
          const current = pageDurations.get(label) || { seconds: 0, samples: 0 };
          current.seconds += Number(duration?.seconds || 0);
          current.samples += Number(duration?.samples || 0);
          pageDurations.set(label, current);
        }
      }
    }

    const top = (map) => [...map.entries()].map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count).slice(0, 8);
    res.set('Cache-Control', 'no-store');
    res.json({
      range, pageViews, uniqueVisitors,
      enabled: (await Setting.get()).analyticsEnabled !== false,
      visitorMetric: range === '24h' ? 'unika webbläsare (uppskattning)' : 'unika webbläsare per dag, summerat',
      averageDurationSeconds: durationSamples ? Math.round(totalDurationSeconds / durationSamples) : 0,
      averageDurationByPage: [...pageDurations.entries()].map(([label, value]) => ({ label, seconds: value.samples ? Math.round(value.seconds / value.samples) : 0, samples: value.samples })).sort((a, b) => b.samples - a.samples).slice(0, 8),
      topPages: top(pages),
      topLinks: top(links),
      updatedAt,
      refreshedAt: now,
    });
  })
);

router.delete('/analytics', requirePermission('analytics'), h(async (req, res) => {
  if (req.user.role !== 'superadmin') return res.status(403).json({ error: 'Endast huvudadministratören kan nollställa statistiken.' });
  if (req.body?.confirmation !== 'RADERA STATISTIK') return res.status(400).json({ error: 'Bekräfta raderingen uttryckligen.' });
  const result = await withAnalyticsWrite(async () => {
    const [daily, visitors, events, accounts] = await Promise.all([AnalyticsDaily.deleteMany({}), AnalyticsVisitorDay.deleteMany({}), AnalyticsRecentEvent.deleteMany({}), AccountAnalytics.deleteMany({})]);
    return { daily: daily.deletedCount, visitors: visitors.deletedCount, events: events.deletedCount, accounts: accounts.deletedCount };
  });
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, deleted: result });
}));
router.put('/analytics/settings', requirePermission('analytics'), h(async (req, res) => {
  if (req.user.role !== 'superadmin') return res.status(403).json({ error: 'Endast huvudadministratören kan ändra insamlingen.' });
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'Ogiltigt val.' });
  await withAnalyticsWrite(async () => {
    const s = await Setting.get(); s.analyticsEnabled = req.body.enabled; await s.save();
  });
  res.json({ ok: true, enabled: req.body.enabled });
}));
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

router.get('/posts', requirePermission('posts'), h(async (req, res) => res.json(await Post.find().sort({ publishedAt: -1 }).select('-content'))));

router.get(
  '/posts/:id',
  requirePermission('posts'),
  h(async (req, res) => {
    const p = await Post.findById(req.params.id);
    p ? res.json(p) : notFound(res);
  })
);

router.post(
  '/posts',
  requirePermission('posts'),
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
  requirePermission('posts'),
  h(async (req, res) => {
    const d = postData(req.body);
    if (!d.title) return res.status(400).json({ error: 'Rubrik krävs.' });
    const p = await Post.findByIdAndUpdate(req.params.id, d, { new: true });
    p ? res.json(p) : notFound(res);
  })
);

router.patch(
  '/posts/:id/status',
  requirePermission('posts'),
  h(async (req, res) => {
    const status = req.body.status === 'published' ? 'published' : 'draft';
    const p = await Post.findByIdAndUpdate(req.params.id, { status }, { new: true });
    p ? res.json(p) : notFound(res);
  })
);

router.delete(
  '/posts/:id',
  requirePermission('posts'),
  h(async (req, res) => {
    const p = await Post.findByIdAndDelete(req.params.id);
    if(p)await Comment.deleteMany({postId:p._id});
    p ? res.json({ ok: true }) : notFound(res);
  })
);

/* ---------- Styrelsen ---------- */
function memberData(b) {
  const email = str(b.email, 200).toLowerCase();
  return { name: str(b.name, 120), role: str(b.role, 120), email: isEmail(email) ? email : '', image: safeImage(b.image) };
}

router.get('/members', requirePermission('board'), h(async (req, res) => {
  const members = await Member.find().sort({ order: 1, createdAt: 1 }).lean();
  res.json(Array.isArray(members) ? members : []);
}));

router.put(
  '/members/reorder',
  requirePermission('board'),
  h(async (req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids : [];
    await Member.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id }, update: { order: i } } })));
    res.json({ ok: true });
  })
);

router.post(
  '/members',
  requirePermission('board'),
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
  requirePermission('board'),
  h(async (req, res) => {
    const d = memberData(req.body);
    if (!d.name || !d.role) return res.status(400).json({ error: 'Namn och befattning krävs.' });
    const m = await Member.findByIdAndUpdate(req.params.id, d, { new: true });
    m ? res.json(m) : notFound(res);
  })
);

router.delete(
  '/members/:id',
  requirePermission('board'),
  h(async (req, res) => {
    const m = await Member.findByIdAndDelete(req.params.id);
    m ? res.json({ ok: true }) : notFound(res);
  })
);

/* ---------- Användare och behörigheter ---------- */
const {canManageAccount,mayGrant}=require('../utils/admin-delegation');
const MIN_PW = 10;

router.get('/users', requireAnyPermission('users','admin_manage','admin_create'), h(async (req, res) => {
  const kind=String(req.query.kind||'user');
  if(!['user','admin'].includes(kind))return res.status(400).json({error:'Ogiltig kontotyp.'});
  if(!hasPermission(req.user,kind==='admin'?'admin_manage':'users'))return res.status(403).json({error:'Du saknar behörighet.'});
  const users = (await User.find({role:{$ne:'superadmin'}}).sort({createdAt:1}).select('_id name firstName lastName email phone schoolClass role permissions createdAt selfRegistered personalAnalytics avatarColor')).filter(u=>canManageAccount(req.user,u)&&isAdmin(u)===(kind==='admin'));
  res.set('Cache-Control','no-store');
  res.json(users);
}));

router.post(
  '/users',
  requirePermission('admin_create'),
  h(async (req, res) => {
    if(req.body.kind!=='admin'||!mayGrant(req.user,req.body.permissions))return res.status(403).json({error:'Du kan endast tilldela dina egna behörigheter.'});
    const permissions=permissionsFor(req.user,req.body.permissions);
    if(!Object.values(permissions).some(Boolean))return res.status(400).json({error:'Välj minst en administrativ behörighet.'});
    const email = str(req.body.email, 200).toLowerCase();
    const password = String(req.body.password || '');
    if (!isEmail(email)) return res.status(400).json({ error: 'Ogiltig e-postadress.' });
    if (!validPassword(password)) return res.status(400).json({ error: `Lösenordet måste vara minst ${MIN_PW} tecken.` });
    if (email === String(process.env.ADMIN_EMAIL||'').trim().toLowerCase() || await User.exists({ email })) return res.status(409).json({ error: 'E-postadressen kan inte användas.' });

    const u = await User.create({
      email,
      name: str(req.body.name, 100) || 'Administratör',
      firstName:str(req.body.firstName,60),lastName:str(req.body.lastName,60),phone: str(req.body.phone,40), schoolClass: str(req.body.schoolClass,40),
      passwordHash: await bcrypt.hash(password, 12),
      role: 'custom',
      permissions, selfRegistered:false,
    });
    res.status(201).json({
      _id: u._id,
      email: u.email,
      name: u.name,
      role: u.role,
      permissions: u.permissions,
      createdAt: u.createdAt,
    });
  })
);

router.put(
  '/users/:id',
  requireAnyPermission('users','admin_manage'),
  h(async (req, res) => {
    const u = await User.findById(req.params.id);
    if (!u || isProtectedAccount(u)) return notFound(res);
    if (!canManageAccount(req.user,u)) {
      return res.status(403).json({ error: 'Du kan inte ändra detta administratörskonto.' });
    }

    let revoke = false;
    if (req.body.email !== undefined) {
      const email = str(req.body.email, 200).toLowerCase();
      if (!isEmail(email)) return res.status(400).json({ error: 'Ogiltig e-postadress.' });
      if (await User.exists({ email, _id: { $ne: u._id } })) return res.status(409).json({ error: 'E-postadressen används redan.' });
      revoke = email !== u.email;
      if (email === String(process.env.ADMIN_EMAIL||'').trim().toLowerCase() && u.role !== 'superadmin') return res.status(400).json({error:'Adressen är reserverad.'});
      u.email = email;
    }
    if (req.body.name !== undefined) u.name = str(req.body.name, 100) || 'Administratör';
    for (const key of ['phone','schoolClass','firstName','lastName']) if (req.body[key] !== undefined) u[key] = str(req.body[key],key.endsWith('Name')?60:40);
    if (req.body.password) {
      if (!validPassword(req.body.password)) return res.status(400).json({ error: `Lösenordet måste vara minst ${MIN_PW} tecken.` });
      u.passwordHash = await bcrypt.hash(String(req.body.password), 12);
      revoke = true;
    }

    if (req.body.permissions !== undefined) {
      if(!isAdmin(u)||!mayGrant(req.user,req.body.permissions))return res.status(403).json({error:'Vanliga konton kan inte tilldelas administrativa rättigheter.'});
      if (String(req.user._id) === String(u._id)) {
        return res.status(400).json({ error: 'Du kan inte ändra dina egna behörigheter.' });
      }
      const permissions=permissionsFor(req.user,req.body.permissions,u.permissions);
      if(!Object.values(permissions).some(Boolean))return res.status(400).json({error:'Ett administratörskonto måste ha minst en behörighet.'});
      u.permissions=permissions;
    }
    // Rollen superadmin kan inte tilldelas via API:t. Den utses endast vid installation/migrering.
    if (revoke) u.$inc('authVersion',1);
    await u.save();
    if (revoke) await Session.deleteMany({userId:u._id});
    res.json({
      _id: u._id,
      email: u.email,
      name: u.name,
      role: u.role,
      permissions: u.permissions,
      createdAt: u.createdAt,
    });
  })
);

router.delete(
  '/users/:id',
  requireAnyPermission('users','admin_manage'),
  h(async (req, res) => {
    if (String(req.user._id) === req.params.id) return res.status(400).json({ error: 'Du kan inte ta bort din egen inloggning.' });
    const u = await User.findById(req.params.id);
    if (!u || isProtectedAccount(u)) return notFound(res);
    if (!canManageAccount(req.user,u)) return res.status(403).json({error:'Du kan inte ta bort detta konto.'});
    await withAnalyticsWrite(async()=>{
      await User.findByIdAndDelete(req.params.id);
      await Session.deleteMany({userId:u._id});
      await AccountAnalytics.deleteMany({userId:u._id});
      await Comment.deleteMany({userId:u._id});
      await ConfessionComment.deleteMany({userId:u._id});
      await CommentReport.deleteMany({reporterId:u._id});
    });
    res.json({ ok: true });
  })
);

router.get('/users/:id/analytics',requireAnyPermission('users','admin_manage'),requirePermission('analytics'),h(async(req,res)=>{
  const u=await User.findById(req.params.id);
  if(!u||!canManageAccount(req.user,u))return notFound(res);
  res.set('Cache-Control','no-store');
  const rows=await AccountAnalytics.find({userId:u._id,expiresAt:{$gt:new Date()}}).select('-_id day pageViews clicks seconds').sort({day:-1}).lean();
  res.json({enabled:u.personalAnalytics===true,rows});
}));
/* ---------- Inställningar ---------- */
router.get(
  '/membership',
  requirePermission('membership'),
  h(async (req, res) => {
    const settings = await Setting.get();
    res.json({
      memberLink: settings.memberLink,
      websiteRegistrationEnabled: settings.websiteRegistrationEnabled !== false,
    });
  })
);

router.put(
  '/membership',
  requirePermission('membership'),
  h(async (req, res) => {
    const settings = await Setting.get();
    const url = safeUrl(req.body.memberLink);
    if (!url) return res.status(400).json({ error: 'Länken till eBas måste börja med https://' });
    if (typeof req.body.websiteRegistrationEnabled !== 'boolean') {
      return res.status(400).json({ error: 'Välj om webbregistreringen ska vara på eller av.' });
    }
    settings.memberLink = url;
    settings.websiteRegistrationEnabled = req.body.websiteRegistrationEnabled;
    await settings.save();
    res.json({
      memberLink: settings.memberLink,
      websiteRegistrationEnabled: settings.websiteRegistrationEnabled,
    });
  })
);

router.get(
  '/settings',
  requirePermission('settings'),
  h(async (req, res) => {
    const settings = (await Setting.get()).toObject();
    delete settings.memberLink;
    res.json(settings);
  })
);

router.put(
  '/settings',
  requirePermission('settings'),
  h(async (req, res) => {
    const s = await Setting.get();
    const b = req.body;
    ['heroTitle', 'heroSubtitle', 'aboutText', 'contactEmail', 'phone', 'address'].forEach((k) => {
      if (b[k] !== undefined) s[k] = str(b[k], 1000);
    });
    ['instagram', 'facebook', 'tiktok'].forEach((k) => {
      if (b[k] !== undefined) s[k] = b[k] === '' ? '' : safeUrl(b[k]);
    });
    if (b.noticeEnabled !== undefined) {
      const allowedPages = ['all','home','about','board','news','article','member','contact','privacy','terms'];
      if (typeof b.noticeEnabled !== 'boolean' || !Number.isInteger(b.noticeMinutes) || b.noticeMinutes < 1 || b.noticeMinutes > 1440 ||
          !Array.isArray(b.noticePages) || b.noticePages.some(p => !allowedPages.includes(p)) ||
          (b.noticeEnabled && (!str(b.noticeTitle, 100) || !str(b.noticeText, 500) || !b.noticePages.length))) {
        return res.status(400).json({ error: 'Ange rubrik, meddelande, giltiga sidor och intervall mellan 1 och 1440 minuter.' });
      }
      s.noticeEnabled = b.noticeEnabled; s.noticeTitle = str(b.noticeTitle, 100); s.noticeText = str(b.noticeText, 500);
      s.noticeMinutes = b.noticeMinutes; s.noticePages = [...new Set(b.noticePages)];
    }
    if (Array.isArray(b.heroImages)) s.heroImages = b.heroImages.map(safeImage).filter(Boolean).slice(0, 10);
    await s.save();
    res.json(s);
  })
);

/* ---------- Meddelanden och begäran om personuppgifter ---------- */
router.get('/messages', requirePermission('messages'), h(async (req, res) => {
  const trash=req.query.folder==='trash';
  const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
  const filter=trash?liveTrash():activeMessages();
  res.set('Cache-Control','no-store');
  const [items,total,inboxCount,trashCount]=await Promise.all([Message.find(filter).sort(trash?{purgeAt:1}:{createdAt:-1}).skip((page-1)*50).limit(50).lean(),Message.countDocuments(filter),Message.countDocuments(activeMessages()),Message.countDocuments(liveTrash())]);
  res.json({items,total,page,pages:Math.max(1,Math.ceil(total/50)),inboxCount,trashCount});
}));

router.patch(
  '/messages/:id',
  requirePermission('messages'),
  h(async (req, res) => {
    const update = {};
    if (typeof req.body.read === 'boolean') update.read = req.body.read;
    if (['new', 'in_progress', 'answered', 'closed'].includes(req.body.status)) update.status = req.body.status;
    if (['normal', 'high', 'urgent'].includes(req.body.priority)) update.priority = req.body.priority;
    if (['general', 'membership', 'privacy', 'technical', 'other'].includes(req.body.category)) update.category = req.body.category;
    if (typeof req.body.identityVerified === 'boolean') update.identityVerified = req.body.identityVerified;
    const m = await Message.findOneAndUpdate({_id:req.params.id,...activeMessages()}, update, { new: true, runValidators: true });
    m ? res.json(m) : notFound(res);
  })
);

router.get(
  '/messages/:id/export',
  requirePermission('messages'),
  h(async (req, res) => {
    const request = await Message.findOne({_id:req.params.id,...activeMessages()}).lean();
    if (!request || request.category !== 'privacy' || request.requestType !== 'access') return res.status(404).json({ error: 'Registerutdraget hittades inte.' });
    if (!request.identityVerified) return res.status(403).json({ error: 'Identiteten måste kontrolleras och markeras som verifierad innan ett registerutdrag kan skapas.' });
    const email = String(request.email || '').toLowerCase();
    const emailMatch = { $expr: { $eq: [{ $toLower: '$email' }, email] }, $or:[activeMessages(),liveTrash()] };
    const related = await Message.find({ ...emailMatch, category: { $ne: 'privacy' } }).sort({ createdAt: 1 }).select('name email subject message createdAt category status').lean();
    res.set('Cache-Control', 'no-store');
    res.json({
      generatedAt: new Date().toISOString(),
      association: 'Elevkåren vid Praktiska Gymnasiet Kalmar',
      dataSubject: { name: request.name, email },
      scope: 'Webbplatsens egna kontaktmeddelanden. Medlemsuppgifter i eBas hanteras av eBas. Statistik lagras som sammanställda dagsvärden och individuella analysuppgifter gallras inom 48 timmar.',
      contactMessages: related,
      privacyRequests: await Message.find({ ...emailMatch, category: 'privacy' }).sort({ createdAt: 1 }).select('subject requestType message createdAt status').lean(),
      note: 'Granska att svaret är fullständigt och inte röjer andras uppgifter. Lämna det via en säker, verifierad kanal. Kvarvarande webbläsarstatistik kan hämtas separat på integritetssidan.'
    });
  })
);

router.delete(
  '/messages/:id',
  requirePermission('messages'),
  h(async (req, res) => {
    await Message.init(); // do not accept trash moves until the TTL index is initialized
    const m=await Message.findOneAndUpdate({_id:req.params.id,...activeMessages()},{$set:trashDates()},{new:true});
    m?res.json({ok:true,purgeAt:m.purgeAt}):notFound(res);
  })
);

router.post('/messages/:id/restore',requirePermission('messages'),h(async(req,res)=>{
  const m=await Message.findOneAndUpdate({_id:req.params.id,...liveTrash()},{$set:{trashedAt:null},$unset:{purgeAt:1}},{new:true});
  m?res.json({ok:true}):notFound(res);
}));
const listPage=req=>Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
router.get('/comments',requirePermission('comments'),h(async(req,res)=>{
  const page=listPage(req);
  const filter=req.query.hidden==='true'?{hidden:true}:req.query.hidden==='false'?{hidden:false}:{};
  const isConfession=req.query.type==='confession',Model=isConfession?ConfessionComment:Comment;
  const [rows,total]=await Promise.all([Model.find(filter).select('+moderationCaseId').sort({createdAt:-1}).skip((page-1)*40).limit(40).lean(),Model.countDocuments(filter)]);
  const [authors,posts]=await Promise.all([User.find({_id:{$in:rows.map(r=>r.userId)}}).select('name schoolClass avatarKey').lean(),isConfession?[]:Post.find({_id:{$in:rows.map(r=>r.postId)}}).select('title slug').lean()]);
  const people=new Map(authors.map(a=>[String(a._id),a])),articles=new Map(posts.map(p=>[String(p._id),p]));
  res.set('Cache-Control','no-store');
  res.json({page,pages:Math.max(1,Math.ceil(total/40)),total,items:rows.map(row=>{
    const a=people.get(String(row.userId)),p=articles.get(String(row.postId));
    return {id:String(row._id),body:row.body,hidden:row.hidden,decisionRemoval:!!row.moderationCaseId,createdAt:row.createdAt,author:a?.name||'Borttaget konto',schoolClass:a?.schoolClass||'',avatarUrl:avatarUrl(a),article:isConfession?'Confessions':p?.title||'Borttagen artikel'};
  })});
}));
router.patch('/comments/:id',requirePermission('comments'),h(async(req,res)=>{
  if(!validModerationId(req.params.id)||!req.is('application/json')||req.get('sec-fetch-site')==='cross-site'||typeof req.body?.hidden!=='boolean')return res.status(400).json({error:'Ogiltigt val.'});
  const type=req.query.type==='confession'?'confession':'news',Model=type==='confession'?ConfessionComment:Comment;
  await setCommentVisibility(Model,{_id:req.params.id},req.user,req.body.hidden,req.body.reason,type);res.json({ok:true});
}));
router.get('/avatars',requirePermission('avatars'),h(async(req,res)=>{
  const page=listPage(req);
  const users=(await User.find({avatarKey:{$regex:'^[0-9a-f]{32}$'},role:{$ne:'superadmin'}}).select('name schoolClass avatarKey role permissions selfRegistered email').sort({updatedAt:-1}).lean()).filter(u=>canManage(req.user,u));
  res.set('Cache-Control','no-store');
  res.json({page,pages:Math.max(1,Math.ceil(users.length/30)),total:users.length,items:users.slice((page-1)*30,page*30).map(u=>({id:String(u._id),name:u.name,schoolClass:u.schoolClass,avatarUrl:avatarUrl(u)}))});
}));
router.delete('/avatars/:id',requirePermission('avatars'),h(async(req,res)=>{
  const u=await User.findById(req.params.id);
  if(!u||!canManage(req.user,u))return notFound(res);
  const result=await User.updateOne({_id:u._id,avatarKey:u.avatarKey},{$set:{avatarKey:''},$unset:{avatarData:1}});
  if(!result.matchedCount)return res.status(409).json({error:'Profilbilden har ändrats. Ladda om listan.'});
  res.json({ok:true});
}));
router.get('/sessions',requirePermission('sessions'),h(async(req,res)=>{
  const page=listPage(req);
  const active=await Session.find({expiresAt:{$gt:new Date()}}).select('userId version device createdAt expiresAt').sort({createdAt:-1}).lean();
  const users=await User.find({_id:{$in:active.map(s=>s.userId)}}).select('name role permissions selfRegistered email authVersion').lean();
  const people=new Map(users.filter(u=>canManage(req.user,u)).map(u=>[String(u._id),u]));
  const rows=active.filter(s=>people.has(String(s.userId))&&s.version===(people.get(String(s.userId)).authVersion||0));
  res.set('Cache-Control','no-store');
  res.json({page,pages:Math.max(1,Math.ceil(rows.length/40)),total:rows.length,items:rows.slice((page-1)*40,page*40).map(s=>({id:String(s._id),name:people.get(String(s.userId)).name,device:s.device,createdAt:s.createdAt,expiresAt:s.expiresAt}))});
}));
router.delete('/sessions/:id',requirePermission('sessions'),h(async(req,res)=>{
  const session=await Session.findById(req.params.id);
  const u=session&&await User.findById(session.userId);
  if(!u||!canManage(req.user,u))return notFound(res);
  await Session.deleteOne({_id:session._id,userId:u._id});
  res.json({ok:true});
}));
module.exports = router;
