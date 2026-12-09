const router = require('express').Router();
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Media = require('../models/Media');
const rateLimit = require('express-rate-limit');
const Post = require('../models/Post');
const Member = require('../models/Member');
const Setting = require('../models/Setting');
const Message = require('../models/Message');
const AnalyticsDaily = require('../models/AnalyticsDaily');
const AnalyticsVisitorDay = require('../models/AnalyticsVisitorDay');
const AnalyticsRecentEvent = require('../models/AnalyticsRecentEvent');
const { withAnalyticsWrite } = require('../utils/analytics-write');
const { getUser, requireAuth } = require('../middleware/auth');
const User=require('../models/User');
const Comment=require('../models/Comment');
const {avatarUrl}=require('../utils/accounts');
const AccountAnalytics = require('../models/AccountAnalytics');
const { h, str, isEmail } = require('../utils');
const { normalizeMemberInput, submitMemberToEbas } = require('../services/ebas');

router.use('/gallery',require('./gallery-public'));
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

router.get('/avatars/:key',h(async(req,res)=>{
  if(!/^[0-9a-f]{32}$/.test(req.params.key))return res.status(404).end();
  const user=await User.findOne({avatarKey:req.params.key}).select('avatarKey +avatarData');
  if(!user?.avatarData)return res.status(404).end();
  res.set({'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.send(user.avatarData);
}));
router.get('/health', (req, res) => res.json({ ok: true }));
// Privacy-first analytics: no analytics request is accepted until the visitor has
// actively selected "all". Raw visitor hashes live for at most 48 hours; only
// anonymous daily totals are retained for up to 730 days.
const analyticsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 180,
  standardHeaders: true,
  legacyHeaders: false,
});

function analyticsPath(value) {
  const raw = String(value || '').slice(0, 240);
  if (!raw.startsWith('/') || raw.startsWith('//')) return '';
  const clean = raw.split(/[?#]/)[0].replace(/\/{2,}/g, '/');
  if (/^\/(?:admin|api|login|profil|confessions)(?:\/|\.html$|$)/i.test(clean)) return '';
  return clean.replace(/[^a-zA-Z0-9/_\-.åäöÅÄÖ]/g, '').slice(0, 180) || '/';
}

function analyticsTarget(value) {
  const raw = String(value || '').slice(0, 500);
  try {
    const url = new URL(raw, 'https://praktiskaelevkaren.se');
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    if (url.hostname === 'praktiskaelevkaren.se' || url.hostname === 'www.praktiskaelevkaren.se') {
      const path = analyticsPath(url.pathname);
      return path;
    }
    return (url.hostname + url.pathname).slice(0, 220);
  } catch {
    return '';
  }
}

function analyticsKey(value) {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 24);
}

router.post(
  '/analytics/event',
  analyticsLimiter,
  h(async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
    if (req.cookies?.site_consent !== 'all') return res.status(204).end();

    const visitorId = String(req.cookies?.site_analytics_id || '');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(visitorId)) {
      return res.status(204).end();
    }

    const type = String(req.body?.type || '');
    const path = analyticsPath(req.body?.path);
    if (!path || !['pageview', 'click', 'duration'].includes(type)) return res.status(400).json({ error: 'Ogiltig statistikpost.' });
    if (type === 'click' && !analyticsTarget(req.body?.target)) return res.status(400).json({ error: 'Ogiltig länk.' });

    await withAnalyticsWrite(async () => {
    if ((await Setting.get()).analyticsEnabled === false) return res.status(204).end();
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    // Authenticated account activity is kept separate from anonymous aggregates.
    // Opt-out means no collection while signed in, even with browser cookie consent.
    const account = await getUser(req);
    if (account) {
      if (account.personalAnalytics === true) {
        const field = type === 'pageview' ? 'pageViews' : type === 'click' ? 'clicks' : 'seconds';
        const count = type === 'duration' ? Math.max(1,Math.min(3600,Math.round(Number(req.body?.seconds)||1))) : 1;
        await AccountAnalytics.updateOne({userId:account._id,day},{$inc:{[field]:count},$setOnInsert:{expiresAt:new Date(now.getTime()+30*86400000)}},{upsert:true});
      }
      return res.status(204).end();
    }
    const visitorHash = analyticsKey(visitorId + ':' + day);
    const pathKey = analyticsKey(path);
    const expiresAt = new Date(now.getTime() + 730 * 24 * 60 * 60 * 1000);
    const shortExpiry = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const update = { $setOnInsert: { day, expiresAt }, $set: { updatedAt: now } };

    if (type === 'pageview') {
      update.$inc = { pageViews: 1, [`pageViewsByPath.${pathKey}`]: 1 };
      update.$set[`pageLabels.${pathKey}`] = path;
      try {
        await AnalyticsVisitorDay.create({ day, visitorHash, expiresAt: shortExpiry });
        await AnalyticsDaily.updateOne({ day }, { $inc: { uniqueVisitors: 1 }, $setOnInsert: { day, expiresAt } }, { upsert: true });
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    } else if (type === 'click') {
      const target = analyticsTarget(req.body?.target);
      const targetKey = analyticsKey(target);
      update.$inc = { [`clicksByTarget.${targetKey}`]: 1 };
      update.$set[`linkLabels.${targetKey}`] = target;
    } else {
      const seconds = Math.max(1, Math.min(3600, Math.round(Number(req.body?.seconds) || 0)));
      if (!seconds) return res.status(400).json({ error: 'Ogiltig tidsuppgift.' });
      update.$inc = {
        totalDurationSeconds: seconds,
        durationSamples: 1,
        [`durationByPath.${pathKey}.seconds`]: seconds,
        [`durationByPath.${pathKey}.samples`]: 1,
      };
      update.$set[`pageLabels.${pathKey}`] = path;
    }

    await AnalyticsDaily.updateOne({ day }, update, { upsert: true });
    await AnalyticsRecentEvent.create({
      type,
      visitorHash,
      path,
      target: type === 'click' ? analyticsTarget(req.body?.target) : '',
      seconds: type === 'duration' ? Math.max(1, Math.min(3600, Math.round(Number(req.body?.seconds) || 1))) : 0,
      createdAt: now,
      expiresAt: shortExpiry,
    });
    res.status(204).end();
    });
  })
);

// Browser-local privacy tools: never accept a visitor ID supplied in the body.
const browserPrivacyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: true, legacyHeaders: false });
router.post('/analytics/privacy', browserPrivacyLimiter, h(async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' });
  if (!req.is('application/json') || !['export', 'delete'].includes(req.body?.action)) return res.status(400).json({ error: 'Ogiltig begäran.' });
  const id = String(req.cookies?.site_analytics_id || '');
  const now = new Date();
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  const hashes = valid ? [0,1,2].map(n => analyticsKey(id + ':' + new Date(now.getTime() - n * 86400000).toISOString().slice(0,10))) : [];
  const query = { visitorHash: { $in: hashes } };
  if (req.body.action === 'delete') {
    await withAnalyticsWrite(async () => {
      await AnalyticsRecentEvent.deleteMany(query); await AnalyticsVisitorDay.deleteMany(query);
    });
    const secure = process.env.COOKIE_SECURE === 'true' || req.secure;
    res.clearCookie('site_analytics_id', { path: '/', sameSite: 'lax', secure });
    res.cookie('site_consent', 'essential', { path: '/', sameSite: 'lax', secure, maxAge: 365 * 86400000 });
    return res.json({ ok: true });
  }
  const events = await AnalyticsRecentEvent.find({ ...query, expiresAt: { $gt: now } }).select('-_id type path target seconds createdAt expiresAt').sort({ createdAt: 1 }).lean();
  const visitorDays = await AnalyticsVisitorDay.find({ ...query, expiresAt: { $gt: now } }).select('-_id day expiresAt').lean();
  res.json({ generatedAt: now, events, visitorDays, note: 'Bara denna webbläsares kvarvarande uppgifter. Sammanställda dagsvärden kan inte knytas till en enskild person.' });
}));
 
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

const commentLimiter=rateLimit({windowMs:15*60000,limit:20,standardHeaders:true,legacyHeaders:false,message:{error:'Du har skickat för många kommentarer. Försök igen senare.'}});
router.get('/posts/:slug/comments',h(async(req,res)=>{
  res.set('Cache-Control','no-store');
  const post=await Post.findOne({slug:req.params.slug,...published()}).select('_id').lean();
  if(!post)return res.status(404).json({error:'Artikeln hittades inte.'});
  const account=await getUser(req);
  const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
  const query={postId:post._id,$or:[{hidden:false},...(account?[{userId:account._id}]:[])]};
  const rows=await Comment.find(query).sort({createdAt:-1,_id:-1}).skip((page-1)*25).limit(26).lean();
  const authors=await User.find({_id:{$in:rows.map(c=>c.userId)}}).select('name firstName lastName schoolClass avatarKey').lean();
  const byId=new Map(authors.map(a=>[String(a._id),a]));
  res.json({hasMore:rows.length>25,comments:rows.slice(0,25).filter(c=>byId.has(String(c.userId))).map(c=>{
    const author=byId.get(String(c.userId));
    return {id:String(c._id),body:c.body,createdAt:c.createdAt,hidden:c.hidden===true,own:!!account&&String(account._id)===String(c.userId),author:{name:author.name||'Användare',schoolClass:author.schoolClass||'',avatarUrl:avatarUrl(author)}};
  })});
}));
router.post('/posts/:slug/comments',requireAuth,commentLimiter,h(async(req,res)=>{
  if(require('../utils/moderation-state').blockComment(req.user,res))return;
  if(!req.is('application/json')||req.get('sec-fetch-site')==='cross-site')return res.status(400).json({error:'Ogiltig begäran.'});
  const body=typeof req.body?.body==='string'?req.body.body.trim():'';
  if(!body||body.length>1000||req.body.publicConfirmed!==true)return res.status(400).json({error:'Skriv en kommentar och bekräfta att den blir offentlig.'});
  const post=await Post.findOne({slug:req.params.slug,...published()}).select('_id').lean();
  if(!post)return res.status(404).json({error:'Artikeln hittades inte.'});
  const row=await Comment.create({postId:post._id,userId:req.user._id,body});
  res.status(201).json({id:String(row._id)});
}));
router.delete('/comments/:id',requireAuth,h(async(req,res)=>{
  if(req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Otillåten begäran.'});
  const row=await Comment.findOneAndDelete({_id:req.params.id,userId:req.user._id});
  if(!row)return res.status(404).json({error:'Kommentaren hittades inte.'});
  res.json({ok:true});
}));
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
    const email = str(req.body.email, 200).toLowerCase();
    const message = str(req.body.message, 5000);
    if (!name || !isEmail(email) || message.length < 5) {
      return res.status(400).json({ error: 'Fyll i namn, en giltig e-postadress och ett meddelande.' });
    }
    const category = ['general', 'membership', 'technical', 'other'].includes(req.body.category) ? req.body.category : 'general';
    await Message.create({ name, email, subject: str(req.body.subject, 200), message, category });
    res.json({ ok: true });
  })
);


const privacyRequestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'För många begäranden har skickats. Försök igen senare.' },
});

const privacyRequestTypes = {
  access: 'Registerutdrag',
  rectification: 'Rättelse',
  erasure: 'Radering',
  restriction: 'Begränsning av behandling',
  objection: 'Invändning mot behandling',
  withdrawal: 'Återkalla samtycke',
};

router.post(
  '/privacy-request',
  privacyRequestLimiter,
  h(async (req, res) => {
    if (req.body.website) return res.json({ ok: true });
    const name = str(req.body.name, 120);
    const email = str(req.body.email, 200).toLowerCase();
    const requestType = String(req.body.requestType || '');
    const details = str(req.body.details, 2000);
    if (!name || !isEmail(email) || !privacyRequestTypes[requestType]) {
      return res.status(400).json({ error: 'Fyll i namn, giltig e-postadress och välj vilken typ av begäran du vill skicka.' });
    }
    await Message.create({
      name,
      email,
      subject: 'Begäran om personuppgifter – ' + privacyRequestTypes[requestType],
      message: details || 'Ingen ytterligare information angavs.',
      category: 'privacy',
      requestType,
      status: 'new',
      priority: 'high',
      identityVerified: false,
    });
    res.status(201).json({ ok: true });
  })
);

module.exports = router;
