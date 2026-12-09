const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const Session = require('../models/Session');
const AccountAnalytics = require('../models/AccountAnalytics');
const { getUser, requireAuth } = require('../middleware/auth');
const { h, str, isEmail } = require('../utils');
const { profileInput,validPassword,deviceLabel,publicProfile } = require('../utils/accounts');
const { withAnalyticsWrite } = require('../utils/analytics-write');
const {decodeAvatar}=require('../utils/profile-image');
const Comment=require('../models/Comment');
const ConfessionComment=require('../models/ConfessionComment');
const Post=require('../models/Post');
const limiter = rateLimit({ windowMs:15*60000,limit:10,standardHeaders:true,legacyHeaders:false,message:{error:'För många försök. Försök igen om en stund.'} });
const registerLimiter = rateLimit({windowMs:60*60000,limit:5,standardHeaders:true,legacyHeaders:false,message:{error:'För många registreringsförsök. Försök igen senare.'}});
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing',12);
const cookieOptions = () => ({httpOnly:true,sameSite:'strict',secure:process.env.COOKIE_SECURE==='true',path:'/'});
router.use((req,res,next)=>{
  res.set('Cache-Control','no-store');
  // JSON-only mutations (except legacy logout); reject cross-site browser requests.
  if (!['GET','HEAD'].includes(req.method) && req.get('sec-fetch-site')==='cross-site') return res.status(403).json({error:'Otillåten begäran.'});
  if (['POST','PUT','DELETE'].includes(req.method) && !['/logout','/sessions/all'].includes(req.path) && !req.path.startsWith('/sessions/') && !req.is('application/json')) return res.status(400).json({error:'Ogiltig begäran.'});
  next();
});
async function signIn(req,res,user) {
  if (req.cookies?.token) {
    await getUser(req);
    if (req.session) await Session.deleteOne({_id:req.session._id});
  }
  const sid=crypto.randomUUID(), expiresAt=new Date(Date.now()+12*3600000);
  await Session.create({sid,userId:user._id,version:user.authVersion||0,device:deviceLabel(req.get('user-agent')||''),expiresAt});
  const token=jwt.sign({id:String(user._id),sid},process.env.JWT_SECRET,{expiresIn:'12h',algorithm:'HS256'});
  res.cookie('token',token,{...cookieOptions(),maxAge:12*3600000});
  res.json({ok:true,user:publicProfile(user)});
}
router.post('/register',registerLimiter,h(async(req,res)=>{
  const email=str(req.body.email,200).toLowerCase(), profile=profileInput(req.body);
  if (!profile || !isEmail(email) || !validPassword(req.body.password) || req.body.acceptTerms!==true) return res.status(400).json({error:'Kontrollera alla uppgifter, villkoren och lösenordet (minst 10 tecken, högst 72 byte).'});
  if (email === String(process.env.ADMIN_EMAIL||'').trim().toLowerCase() || await User.exists({email})) return res.status(409).json({error:'Något gick fel.'});
  let user;
  try {
    user=await User.create({...profile,email,passwordHash:await bcrypt.hash(req.body.password,12),role:'custom',permissions:{},selfRegistered:true,personalAnalytics:false});
  } catch (error) {
    if (error.code===11000) return res.status(409).json({error:'Något gick fel.'});
    throw error;
  }
  await signIn(req,res,user);
}));
router.post('/login',limiter,h(async(req,res)=>{
  const email=str(req.body.email,200).toLowerCase(), password=String(req.body.password||'');
  const user=await User.findOne({email});
  const ok=Buffer.byteLength(password,'utf8')<=72 && await bcrypt.compare(password,user?user.passwordHash:DUMMY_HASH);
  if (!user || !ok) return res.status(401).json({error:'E-postadress eller lösenord är felaktigt.'});
  await signIn(req,res,user);
}));
router.post('/logout',h(async(req,res)=>{
  await getUser(req);
  if(req.session) await Session.deleteOne({_id:req.session._id});
  res.clearCookie('token',cookieOptions());res.json({ok:true});
}));
router.get('/me',requireAuth,(req,res)=>res.json(publicProfile(req.user)));
router.put('/profile',requireAuth,h(async(req,res)=>{
  if(req.user.moderationState?.banned)return res.status(403).json({error:'Kontot är avstängt. Se Kontostatus.'});
  const profile=profileInput(req.body);
  if(!profile)return res.status(400).json({error:'Kontrollera namn, telefonnummer och klass.'});

  // Email is deliberately not changed without a verification workflow.
  await User.updateOne({_id:req.user._id},{$set:profile},{runValidators:true});
  res.json(publicProfile(await User.findById(req.user._id)));
}));
const avatarLimiter=rateLimit({windowMs:15*60000,limit:12,standardHeaders:true,legacyHeaders:false,message:{error:'För många bildändringar. Försök igen senare.'}});
router.put('/avatar',requireAuth,avatarLimiter,h(async(req,res)=>{
  if(req.user.moderationState?.banned)return res.status(403).json({error:'Kontot är avstängt. Se Kontostatus.'});
  const data=decodeAvatar(req.body?.image);
  if(!data)return res.status(400).json({error:'Välj en giltig JPG-bild som är högst 512 × 512 pixlar och 300 KB.'});
  const u=await User.findOneAndUpdate({_id:req.user._id},{$set:{avatarKey:crypto.randomBytes(16).toString('hex'),avatarData:data}},{new:true});
  if(!u)return res.status(401).json({error:'Du är inte inloggad.'});
  res.json(publicProfile(u));
}));
router.delete('/avatar',requireAuth,avatarLimiter,h(async(req,res)=>{
  const u=await User.findOneAndUpdate({_id:req.user._id},{$set:{avatarKey:''},$unset:{avatarData:1}},{new:true});
  if(!u)return res.status(401).json({error:'Du är inte inloggad.'});
  res.json(publicProfile(u));
}));
router.get('/comments',requireAuth,h(async(req,res)=>{
  const rows=await Comment.find({userId:req.user._id}).sort({createdAt:-1}).select('postId body hidden createdAt').lean();
  const posts=await Post.find({_id:{$in:rows.map(c=>c.postId)}}).select('title slug status publishedAt').lean();
  const byId=new Map(posts.map(p=>[String(p._id),p]));
  res.json(rows.map(c=>{const p=byId.get(String(c.postId));return {id:String(c._id),postId:String(c.postId),body:c.body,hidden:c.hidden,createdAt:c.createdAt,article:p?.title||'Borttagen artikel',slug:p?.status==='published'&&new Date(p.publishedAt)<=new Date()?p.slug:''};}));
}));
router.get('/confession-comments',requireAuth,h(async(req,res)=>{
 const rows=await ConfessionComment.find({userId:req.user._id}).sort({createdAt:-1}).select('confessionId body hidden createdAt').lean();
 res.json(rows.map(c=>({id:String(c._id),confessionId:String(c.confessionId),body:c.body,hidden:c.hidden,createdAt:c.createdAt,article:'Confessions'})));
}));
router.get('/sessions',requireAuth,h(async(req,res)=>{
  const sessions=await Session.find({userId:req.user._id,version:req.user.authVersion||0,expiresAt:{$gt:new Date()}}).sort({createdAt:-1}).lean();
  res.json(sessions.map(s=>({id:String(s._id),device:s.device,createdAt:s.createdAt,expiresAt:s.expiresAt,current:String(s._id)===String(req.session._id)})));
}));
router.delete('/sessions/all',requireAuth,h(async(req,res)=>{
  await User.updateOne({_id:req.user._id},{$inc:{authVersion:1}});
  await Session.deleteMany({userId:req.user._id});res.clearCookie('token',cookieOptions());res.json({ok:true});
}));
router.delete('/sessions/:id',requireAuth,h(async(req,res)=>{
  const s=await Session.findOneAndDelete({_id:req.params.id,userId:req.user._id});
  if(!s)return res.status(404).json({error:'Sessionen hittades inte.'});
  const current=String(s._id)===String(req.session._id);if(current)res.clearCookie('token',cookieOptions());res.json({ok:true,current});
}));
router.put('/password',requireAuth,limiter,h(async(req,res)=>{
  const u=await User.findById(req.user._id);
  if(!u||!validPassword(req.body.password)||!await bcrypt.compare(String(req.body.currentPassword||''),u.passwordHash))return res.status(400).json({error:'Kontrollera nuvarande och nytt lösenord.'});
  await User.updateOne({_id:u._id},{$set:{passwordHash:await bcrypt.hash(req.body.password,12)},$inc:{authVersion:1}});
  await Session.deleteMany({userId:u._id});res.clearCookie('token',cookieOptions());res.json({ok:true});
}));
router.get('/analytics',requireAuth,h(async(req,res)=>{
  const rows=await AccountAnalytics.find({userId:req.user._id,expiresAt:{$gt:new Date()}}).sort({day:-1}).select('-_id day pageViews clicks seconds').lean();
  res.json({enabled:req.user.personalAnalytics===true,rows});
}));
router.put('/analytics',requireAuth,h(async(req,res)=>{
  if(typeof req.body.enabled!=='boolean')return res.status(400).json({error:'Ogiltigt val.'});
  await withAnalyticsWrite(()=>User.updateOne({_id:req.user._id},{$set:{personalAnalytics:req.body.enabled,analyticsConsentAt:req.body.enabled?new Date():null}}));
  res.json({ok:true});
}));
router.delete('/analytics',requireAuth,h(async(req,res)=>{
  if(req.body?.confirmation!=='RADERA MIN STATISTIK')return res.status(400).json({error:'Bekräfta raderingen.'});
  await withAnalyticsWrite(async()=>{
    await User.updateOne({_id:req.user._id},{$set:{personalAnalytics:false,analyticsConsentAt:null}});
    await AccountAnalytics.deleteMany({userId:req.user._id});
  });res.json({ok:true});
}));
module.exports=router;
