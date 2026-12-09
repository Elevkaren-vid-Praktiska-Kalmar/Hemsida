const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const rateLimit = require('express-rate-limit');
const totp=require('../utils/totp');
const QRCode=require('qrcode');
const webauthn=require('../utils/webauthn');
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
async function signIn(req,res,user,extra={}) {
  if (req.cookies?.token) {
    await getUser(req);
    if (req.session) await Session.deleteOne({_id:req.session._id});
  }
  const sid=crypto.randomUUID(), expiresAt=new Date(Date.now()+12*3600000);
  await Session.create({sid,userId:user._id,version:user.authVersion||0,device:deviceLabel(req.get('user-agent')||''),expiresAt});
  const token=jwt.sign({id:String(user._id),sid},process.env.JWT_SECRET,{expiresIn:'12h',algorithm:'HS256'});
  res.cookie('token',token,{...cookieOptions(),maxAge:12*3600000});
  res.json({ok:true,user:publicProfile(user),...extra});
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
  if(user.twoFactorEnabled||webauthn.hasKeys(user)){
    const challenge=jwt.sign({purpose:'totp-login',id:String(user._id),version:user.authVersion||0,jti:crypto.randomUUID()},process.env.JWT_SECRET,{algorithm:'HS256',expiresIn:'5m'});
    return res.json({ok:false,twoFactorRequired:true,challenge,totpAvailable:user.twoFactorEnabled===true,keyAvailable:webauthn.hasKeys(user)});
  }
  await signIn(req,res,user);
}));
const factorLimiter=rateLimit({windowMs:15*60000,limit:30,standardHeaders:true,legacyHeaders:false,message:{error:'För många säkerhetsförsök. Försök igen senare.'}});
const factorFields='+twoFactorSecret +twoFactorPending +twoFactorPendingSid +twoFactorPendingExpires +twoFactorRecovery +twoFactorLastStep +securityKeys';
const versionFilter=u=>({_id:u._id,...((u.authVersion||0)===0?{$or:[{authVersion:0},{authVersion:{$exists:false}}]}:{authVersion:u.authVersion})});
async function factorAttempt(u){
 const filter=versionFilter(u),window=Math.floor(Date.now()/900000);
 await User.updateOne({...filter,twoFactorAttemptWindow:{$ne:window}},{$set:{twoFactorAttemptWindow:window,twoFactorAttempts:0}});
 const count=await User.updateOne({...filter,twoFactorAttemptWindow:window,twoFactorAttempts:{$lt:10}},{$inc:{twoFactorAttempts:1}});
 if(!count.matchedCount)throw Object.assign(Error('För många verifieringsförsök. Försök igen om en stund.'),{status:429});
}
async function consumeFactor(u,code){
 await factorAttempt(u);
 const filter=versionFilter(u);
 const digest=totp.recoveryDigest(code);
 if(digest){
   const write=await User.updateOne({...filter,twoFactorRecovery:digest},{$pull:{twoFactorRecovery:digest}});
   return write.matchedCount===1;
 }
 if(!u.twoFactorEnabled)return false;
 let step=null;
 try{step=totp.verify(totp.unseal(u.twoFactorSecret,u._id),code);}catch{}
 if(step===null)return false;
 const write=await User.updateOne({...filter,twoFactorEnabled:true,twoFactorSecret:u.twoFactorSecret,$and:[{$or:[{twoFactorLastStep:{$lt:step}},{twoFactorLastStep:{$exists:false}}]}]},{$set:{twoFactorLastStep:step}});
 return write.matchedCount===1;
}
router.post('/login/2fa',factorLimiter,h(async(req,res)=>{
 let c;try{c=jwt.verify(String(req.body.challenge||''),process.env.JWT_SECRET,{algorithms:['HS256']});}catch{}
 if(c?.purpose!=='totp-login'||typeof c.id!=='string'||!/^[a-f0-9]{24}$/i.test(c.id))return res.status(401).json({error:'Inloggningsförsöket har gått ut. Börja om.'});
 const u=await User.findById(c.id).select(factorFields);
 if(!u||(!u.twoFactorEnabled&&!webauthn.hasKeys(u))||(u.authVersion||0)!==c.version)return res.status(401).json({error:'Inloggningsförsöket har gått ut. Börja om.'});
 if(!await consumeFactor(u,req.body.code))return res.status(400).json({error:'Koden är felaktig eller har redan använts. Försök med nästa kod.'});
 await signIn(req,res,u);
}));
router.get('/2fa',requireAuth,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select('+twoFactorRecovery');
 res.json({enabled:u?.twoFactorEnabled===true,keyCount:u?.securityKeyCount||0,recoveryRemaining:u?.twoFactorRecovery?.length||0});
}));
async function passwordOK(u,password){return typeof password==='string'&&Buffer.byteLength(password,'utf8')<=72&&await bcrypt.compare(password,u.passwordHash);}
// WebAuthn is a second factor after the password, not a bypass for it.
async function loginChallenge(req){
 let c;try{c=jwt.verify(String(req.body.challenge||''),process.env.JWT_SECRET,{algorithms:['HS256']});}catch{}
 if(c?.purpose!=='totp-login'||typeof c.id!=='string'||!/^[a-f0-9]{24}$/i.test(c.id)||typeof c.jti!=='string')throw Object.assign(Error('Inloggningsförsöket har gått ut. Börja om.'),{status:401});
 const u=await User.findById(c.id).select(factorFields);
 if(!u||!webauthn.hasKeys(u)||(u.authVersion||0)!==c.version)throw Object.assign(Error('Inloggningsförsöket har gått ut. Börja om.'),{status:401});
 return {u,binding:c.jti};
}
function assertCurrentSession(req,u){if(!u||req.session.version!==(u.authVersion||0))throw Object.assign(Error('Logga in igen.'),{status:401});}
async function sensitiveFactor(req,u){
 assertCurrentSession(req,u);
 if(!u.twoFactorEnabled&&!webauthn.hasKeys(u))return true;
 if(req.body.grant){await webauthn.take(u,req.session.sid,'grant',req.body.grant);return true;}
 return consumeFactor(u,req.body.code);
}
async function requireSensitive(req,u){
 if(!await sensitiveFactor(req,u))throw Object.assign(Error('Bekräfta med en giltig verifieringskod, reservkod eller registrerad säkerhetsnyckel.'),{status:400});
}
async function rotateSession(req,res,fresh,extra={}){
 await Session.deleteMany({userId:fresh._id,version:{$ne:fresh.authVersion}});
 await signIn(req,res,fresh,extra);
}
router.post('/login/key/options',factorLimiter,h(async(req,res)=>{
 const {u,binding}=await loginChallenge(req);
 res.json(await webauthn.authentication(req,u,binding,'login'));
}));
router.post('/login/key/verify',factorLimiter,h(async(req,res)=>{
 const {u,binding}=await loginChallenge(req);
 await factorAttempt(u);
 await webauthn.authenticate(req,u,binding,'login',req.body.token,req.body.response);
 await signIn(req,res,u);
}));
router.get('/keys',requireAuth,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select('+securityKeys');
 res.json({items:webauthn.keys(u).map(k=>({id:k.id,name:k.name,createdAt:k.createdAt,lastUsedAt:k.lastUsedAt||null,backedUp:k.backedUp===true}))});
}));
router.post('/keys/authorize/options',requireAuth,factorLimiter,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select(factorFields);
 if(!u||!await passwordOK(u,req.body.password))return res.status(400).json({error:'Kontrollera ditt lösenord.'});
 assertCurrentSession(req,u);
 res.json(await webauthn.authentication(req,u,req.session.sid,'manage'));
}));
router.post('/keys/authorize/verify',requireAuth,factorLimiter,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select(factorFields);
 assertCurrentSession(req,u);
 await factorAttempt(u);
 await webauthn.authenticate(req,u,req.session.sid,'manage',req.body.token,req.body.response);
 res.json({grant:await webauthn.remember(u,req.session.sid,'grant')});
}));
router.post('/keys/register/options',requireAuth,factorLimiter,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select(factorFields);
 if(!u||!await passwordOK(u,req.body.password))return res.status(400).json({error:'Kontrollera ditt lösenord.'});
 const name=str(req.body.name,60);if(!name)return res.status(400).json({error:'Ange ett namn för nyckeln.'});
 await requireSensitive(req,u);
 res.json(await webauthn.registration(req,u,req.session.sid,name,req.body.external===true));
}));
router.post('/keys/register/verify',requireAuth,factorLimiter,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select(factorFields);
 assertCurrentSession(req,u);
 const k=await webauthn.register(req,u,req.session.sid,req.body.token,req.body.response);
 const first=!u.twoFactorEnabled&&!webauthn.hasKeys(u),recovery=first?totp.recoveryCodes():null;
 const fresh=await User.findOneAndUpdate({...versionFilter(u),'securityKeys.id':{$ne:k.id},'securityKeys.9':{$exists:false}},{$push:{securityKeys:k},$set:{securityKeyCount:webauthn.keys(u).length+1,...(first?{twoFactorRecovery:recovery.map(totp.recoveryDigest)}:{})},$unset:{twoFactorPending:1,twoFactorPendingSid:1,twoFactorPendingExpires:1},$inc:{authVersion:1}},{new:true});
 if(!fresh)return res.status(409).json({error:'Kontot ändrades. Försök igen.'});
 await rotateSession(req,res,fresh,recovery?{recoveryCodes:recovery}:{});
}));
router.post('/keys/remove',requireAuth,factorLimiter,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select(factorFields);
 if(!u||!await passwordOK(u,req.body.password))return res.status(400).json({error:'Kontrollera ditt lösenord.'});
 const k=webauthn.keys(u).find(x=>x.id===req.body.id);if(!k)return res.status(404).json({error:'Nyckeln hittades inte.'});
 await requireSensitive(req,u);
 const count=webauthn.keys(u).length-1,last=!count&&!u.twoFactorEnabled;
 const fresh=await User.findOneAndUpdate({...versionFilter(u),'securityKeys.id':k.id},{$pull:{securityKeys:{id:k.id}},$set:{securityKeyCount:count},$unset:{twoFactorPending:1,twoFactorPendingSid:1,twoFactorPendingExpires:1,...(last?{twoFactorRecovery:1,twoFactorAttemptWindow:1,twoFactorAttempts:1}:{})},$inc:{authVersion:1}},{new:true});
 if(!fresh)return res.status(409).json({error:'Kontot ändrades. Försök igen.'});
 await rotateSession(req,res,fresh);
}));
router.post('/2fa/setup',requireAuth,factorLimiter,h(async(req,res)=>{
 const u=await User.findById(req.user._id);
 if(!u||!await passwordOK(u,req.body.password))return res.status(400).json({error:'Kontrollera ditt lösenord.'});
 if(u.twoFactorEnabled)return res.status(409).json({error:'Tvåstegsverifiering är redan aktiverad.'});
 assertCurrentSession(req,u);
 if(webauthn.hasKeys(u))await requireSensitive(req,u);
 const secret=totp.secret(),uri=totp.uri(secret,u.email),pending=totp.seal(secret,u._id);
 const svg=await QRCode.toString(uri,{type:'svg',margin:4,errorCorrectionLevel:'M'});
 const update=await User.updateOne({...versionFilter(u),twoFactorEnabled:{$ne:true}},{$set:{twoFactorPending:pending,twoFactorPendingSid:req.session.sid,twoFactorPendingExpires:new Date(Date.now()+10*60000)}});
 if(!update.matchedCount)return res.status(409).json({error:'Kontot ändrades. Börja om.'});
 res.json({secret,uri,qr:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')});
}));
router.post('/2fa/enable',requireAuth,factorLimiter,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select(factorFields);
 if(!u||u.twoFactorEnabled||u.twoFactorPendingSid!==req.session.sid||!u.twoFactorPending||!u.twoFactorPendingExpires||u.twoFactorPendingExpires<=new Date())return res.status(400).json({error:'Installationen har gått ut. Börja om.'});
 assertCurrentSession(req,u);
 if(!await passwordOK(u,req.body.password))return res.status(400).json({error:'Kontrollera ditt lösenord.'});
 const step=totp.verify(totp.unseal(u.twoFactorPending,u._id),req.body.code);
 if(step===null)return res.status(400).json({error:'Koden är felaktig. Kontrollera tiden på din enhet.'});
 const recovery=totp.recoveryCodes();
 const fresh=await User.findOneAndUpdate({...versionFilter(u),twoFactorEnabled:{$ne:true},twoFactorPending:u.twoFactorPending,twoFactorPendingSid:req.session.sid,twoFactorPendingExpires:{$gt:new Date()}},{$set:{twoFactorEnabled:true,twoFactorSecret:u.twoFactorPending,twoFactorLastStep:step,twoFactorRecovery:recovery.map(totp.recoveryDigest)},$unset:{twoFactorPending:1,twoFactorPendingSid:1,twoFactorPendingExpires:1,twoFactorAttemptWindow:1,twoFactorAttempts:1},$inc:{authVersion:1}},{new:true});
 if(!fresh)return res.status(409).json({error:'Installationen ändrades. Börja om.'});
 await Session.deleteMany({userId:u._id,version:{$ne:fresh.authVersion}});
 await signIn(req,res,fresh,{recoveryCodes:recovery});
}));
router.post('/2fa/disable',requireAuth,factorLimiter,h(async(req,res)=>{
 const u=await User.findById(req.user._id).select(factorFields);
 if(!u||!u.twoFactorEnabled||!await passwordOK(u,req.body.password))return res.status(400).json({error:'Kontrollera lösenordet och att tvåstegsverifiering är aktiverad.'});
 await requireSensitive(req,u);
 const fresh=await User.findOneAndUpdate({...versionFilter(u),twoFactorEnabled:true,twoFactorSecret:u.twoFactorSecret},{$set:{twoFactorEnabled:false},$unset:{twoFactorSecret:1,...(!webauthn.hasKeys(u)?{twoFactorRecovery:1}:{}),twoFactorLastStep:1,twoFactorPending:1,twoFactorPendingSid:1,twoFactorPendingExpires:1,twoFactorAttemptWindow:1,twoFactorAttempts:1},$inc:{authVersion:1}},{new:true});
 if(!fresh)return res.status(409).json({error:'Kontot ändrades. Försök igen.'});
 await Session.deleteMany({userId:u._id,version:{$ne:fresh.authVersion}});
 await signIn(req,res,fresh);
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
  const u=await User.findById(req.user._id).select(factorFields);
  if(!u||!validPassword(req.body.password)||!await passwordOK(u,req.body.currentPassword))return res.status(400).json({error:'Kontrollera nuvarande och nytt lösenord.'});
  await requireSensitive(req,u);
  const write=await User.updateOne(versionFilter(u),{$set:{passwordHash:await bcrypt.hash(req.body.password,12)},$unset:{twoFactorPending:1,twoFactorPendingSid:1,twoFactorPendingExpires:1},$inc:{authVersion:1}});
  if(!write.matchedCount)return res.status(409).json({error:'Kontot ändrades. Försök igen.'});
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
