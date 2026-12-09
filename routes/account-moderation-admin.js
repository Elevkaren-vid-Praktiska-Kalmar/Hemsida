const router=require('express').Router();
const {requirePermission,hasPermission}=require('../middleware/auth');
const {h}=require('../utils');
const User=require('../models/User'),Report=require('../models/CommentReport'),News=require('../models/Comment'),Reply=require('../models/ConfessionComment');
const {activeReports}=require('../utils/report-inbox');
const {active,summarize}=require('../utils/moderation-state');
const {readUser,assertTarget,canDisciplineAccount,validId,error,issue,review}=require('../utils/account-moderation');
const {isAdmin,isProtectedAccount,avatarUrl}=require('../utils/accounts');
router.use(requirePermission('moderation'),(req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD'].includes(req.method)&&(!req.is('application/json')||req.get('sec-fetch-site')==='cross-site'))return res.status(400).json({error:'Ogiltig begäran.'});next();});
const model=type=>type==='news'?News:Reply;
router.get('/',h(async(req,res)=>{
 const mode=['appeals','bans','mutes','warnings','all','users'].includes(req.query.mode)?req.query.mode:'all';
 const permitted=hasPermission(req.user,'admin_manage')?User.PERMISSION_KEYS.filter(k=>!hasPermission(req.user,k)):User.PERMISSION_KEYS;
 const filter={role:{$ne:'superadmin'},_id:{$ne:req.user._id},$and:[{$or:[{selfRegistered:true},... (permitted.length?[{$and:permitted.map(k=>({['permissions.'+k]:{$ne:true}}))}]:[{}])]}]};
 if(process.env.ADMIN_EMAIL)filter.email={$ne:process.env.ADMIN_EMAIL.trim().toLowerCase()};
 if(mode!=='users')filter['moderationCases.0']={$exists:true};
 const q=typeof req.query.q==='string'?req.query.q.trim().slice(0,100):'';
 if(q){const literal=new RegExp(Array.from(q,c=>'.*+?^$(){}|[]\\'.includes(c)?'\\'+c:c).join(''),'i');filter.$and.push({$or:['name','email','schoolClass'].map(k=>({[k]:literal}))});}
 if(mode==='appeals')filter['moderationState.pendingAppeals']={$gt:0};
 if(mode==='bans')filter['moderationState.banned']=true;
 if(mode==='mutes')filter.$and.push({$or:[{'moderationState.mutePermanent':true},{'moderationState.muteUntil':{$gt:new Date()}}]});
 if(mode==='warnings')filter['moderationState.warningCount']={$gt:0};
 const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
 const [rows,total]=await Promise.all([User.find(filter).select('name schoolClass email role permissions selfRegistered moderationState avatarKey').sort({updatedAt:-1,_id:-1}).skip((page-1)*25).limit(25).lean(),User.countDocuments(filter)]);
 res.json({items:rows.filter(u=>canDisciplineAccount(req.user,u)).map(u=>({id:String(u._id),name:u.name,schoolClass:u.schoolClass,email:u.email,avatarUrl:avatarUrl(u),isAdmin:isAdmin(u),state:u.moderationState||{}})),page,pages:Math.max(1,Math.ceil(total/25)),total});
}));
router.get('/users/:id',h(async(req,res)=>{if(!validId(req.params.id))throw error(404,'Kontot hittades inte.');const u=await readUser(req.params.id);assertTarget(u,req.user);const cases=u.moderationCases||[];const ids=[...new Set(cases.flatMap(c=>[c.issuedBy,c.revokedBy,c.appeal?.reviewedBy]).filter(validId))];const staff=await User.find({_id:{$in:ids}}).select('name').lean();res.json({user:{id:String(u._id),name:u.name,email:u.email,schoolClass:u.schoolClass,avatarUrl:avatarUrl(u),isAdmin:isAdmin(u)},state:summarize(cases),canRestore:hasPermission(req.user,'comments'),staff:Object.fromEntries(staff.map(a=>[String(a._id),a.name])),items:cases.slice().reverse().map(c=>({...c,active:active(c)}))});}));
router.post('/users/:id/actions',h(async(req,res)=>{
 if(!validId(req.params.id))throw error(404,'Kontot hittades inte.');
 if(!validId(req.body?.requestId)||req.body?.remove===true)throw error(400,'Ogiltig manuell åtgärd.');
 const result=await issue(req.params.id,req.user,{manualRequestId:req.body.requestId},req.body||{});
 res.json({ok:true,state:result.state});
}));
router.post('/reports/:id',requirePermission('reports'),h(async(req,res)=>{
 if(!validId(req.params.id))throw error(404,'Rapporten hittades inte.');
 const r=await Report.findOne({_id:req.params.id,...activeReports()}).select('+subjectUserId +commentSnapshot').lean();
 if(!r)throw error(404,'Rapporten hittades inte.');
 if(req.body?.remove===true&&!hasPermission(req.user,'comments'))throw error(403,'Kommentarsbehörighet krävs för att ta bort en kommentar.');
 const Model=model(r.type),comment=await Model.findById(r.commentId).select('body userId hidden').lean();
 const userId=comment?.userId||r.subjectUserId;if(!userId)throw error(404,'Kommentaren och dess författare kunde inte hittas.');
 const result=await issue(userId,req.user,{reportId:r._id,type:r.type,commentId:r.commentId,commentBody:comment?.body||r.commentSnapshot||'',reportReason:r.reason},req.body||{});
 for(const c of result.result.issued.filter(x=>x.type==='removal')){
  if(!hasPermission(req.user,'comments'))throw error(403,'Kommentarsbehörighet krävs.');
  if(!c.revokedAt){await Model.updateOne({_id:r.commentId,userId,hidden:false},{$set:{hidden:true,moderationCaseId:c.id}});const current=await readUser(userId);if((current?.moderationCases||[]).find(x=>x.id===c.id)?.revokedAt)await Model.updateOne({_id:r.commentId,userId,moderationCaseId:c.id},{$set:{hidden:false},$unset:{moderationCaseId:1}});}
 }
 await Report.updateOne({_id:r._id,...activeReports()},{$set:{status:'closed',read:true}});
 res.json({ok:true,state:result.state});
}));
router.post('/users/:id/cases/:caseId/review',h(async(req,res)=>{
 if(!validId(req.params.id)||!validId(req.params.caseId))throw error(404,'Beslutet hittades inte.');
 const u=await readUser(req.params.id);assertTarget(u,req.user);const c=(u.moderationCases||[]).find(x=>x.id===req.params.caseId);
 if(c?.type==='removal'&&req.body?.action!=='deny'&&!hasPermission(req.user,'comments'))throw error(403,'Kommentarsbehörighet krävs för att återställa kommentaren.');
 const result=await review(req.params.id,req.params.caseId,req.user,req.body?.action,req.body?.reason);
 for(const restored of result.result.restored){const Model=model(restored.commentType);const filter={_id:restored.commentId,userId:req.params.id};const write=await Model.updateOne({...filter,moderationCaseId:restored.id},{$set:{hidden:false},$unset:{moderationCaseId:1}});if(!write.matchedCount&&!await Model.exists({...filter,hidden:false,moderationCaseId:null}))return res.json({ok:true,state:result.state,restorationUnavailable:true});}
 res.json({ok:true,state:result.state});
}));
module.exports=router;
