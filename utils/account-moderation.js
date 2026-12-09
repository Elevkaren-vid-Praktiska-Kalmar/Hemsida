'use strict';
const {Types}=require('mongoose');
const User=require('../models/User');
const {isAdmin,isProtectedAccount}=require('./accounts');
const {hasPermission}=require('../middleware/auth');
const {active,summarize}=require('./moderation-state');
const id=()=>String(new Types.ObjectId());
const validId=value=>typeof value==='string'&&/^[a-f0-9]{24}$/i.test(value);
function error(status,message){return Object.assign(new Error(message),{status});}
function clean(value,min,max){return typeof value==='string'&&value.trim().length>=min&&value.trim().length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)?value.trim():null;}
function canDisciplineAccount(actor,target){
 if(!actor||!target||!hasPermission(actor,'moderation')||isProtectedAccount(target)||String(actor._id)===String(target._id))return false;
 if(!isAdmin(target))return true;
 return hasPermission(actor,'admin_manage')&&User.PERMISSION_KEYS.every(k=>target.permissions?.[k]!==true||hasPermission(actor,k));
}
function assertTarget(u,actor){if(!u)throw error(404,'Kontot hittades inte.');if(!canDisciplineAccount(actor,u))throw error(403,'Du har inte behörighet att moderera detta konto.');}
const projection={name:1,email:1,schoolClass:1,avatarKey:1,role:1,permissions:1,selfRegistered:1,moderationVersion:1,moderationCases:1,moderationState:1};
const readUser=userId=>User.findById(userId).select(projection).lean();
async function mutate(userId,change,staff=false){
 for(let attempt=0;attempt<5;attempt++){
  const u=await readUser(userId);if(!u)throw error(404,'Kontot hittades inte.');if(staff)assertTarget(u,staff);
  const cases=u.moderationCases||[],now=new Date(),result=change(cases,u,now);
  if(result?.unchanged)return {cases,state:summarize(cases,now),result};
  const version=u.moderationVersion||0,filter={_id:u._id,...(version===0?{$or:[{moderationVersion:0},{moderationVersion:{$exists:false}}]}:{moderationVersion:version})};
  const state=summarize(cases,now),write=await User.updateOne(filter,{$set:{moderationCases:cases,moderationState:state},$inc:{moderationVersion:1}},{runValidators:true});
  if(write.matchedCount)return {cases,state,result};
 }
 throw error(409,'Kontot ändrades samtidigt. Försök igen.');
}
function parseIssue(body,now=new Date()){
 const reason=clean(body?.reason,5,1000);if(!reason)throw error(400,'Skriv en beslutsmotivering på 5–1000 tecken.');
 const warning=body.warning===true,ban=body.ban===true,removal=body.remove===true,mute=body.mute||'none';
 if(!['none','24h','7d','30d','permanent','custom'].includes(mute)||(!warning&&!ban&&!removal&&mute==='none'))throw error(400,'Välj minst en åtgärd.');
 let until=null;
 if(mute==='custom'){until=new Date(body.until);if(!Number.isFinite(until.getTime())||until<=now||until.getTime()-now.getTime()>3650*86400000)throw error(400,'Välj en giltig framtida tidpunkt (högst tio år).');}
 else if(['24h','7d','30d'].includes(mute))until=new Date(now.getTime()+({'24h':1,'7d':7,'30d':30}[mute])*86400000);
 return {reason,warning,ban,removal,mute,until};
}
async function issue(userId,actor,source,input){
 const parsed=parseIssue(input),reportId=source.reportId?String(source.reportId):null;
 return mutate(userId,(cases,u,now)=>{
  if(String(actor._id)===String(u._id))throw error(403,'Du kan inte moderera ditt eget konto.');
  const existing=cases.filter(c=>reportId?c.reportId===reportId:c.manualRequestId===source.manualRequestId);
  if(existing.length)return {unchanged:true,issued:existing};
  if(reportId&&parsed.warning&&cases.some(c=>c.type==='warning'&&c.commentId===String(source.commentId)&&c.commentType===source.type&&active(c,now)))throw error(409,'Kommentaren har redan en aktiv kontovarning.');
  if(cases.length>=490)throw error(409,'Kontots beslutshistorik är full. Kontakta huvudadministratören.');
  const issued=[],base={createdAt:now,reason:parsed.reason,issuedBy:String(actor._id),...(reportId?{reportId,commentType:source.type,commentId:String(source.commentId),commentBody:source.commentBody,reportReason:source.reportReason}:{manualRequestId:source.manualRequestId})};
  const add=(type,extra={})=>{const c={...base,id:id(),type,...extra};cases.push(c);issued.push(c);return c;};
  if(parsed.removal)add('removal');
  const warning=parsed.warning?add('warning'):null;
  if(parsed.mute!=='none')add('mute',{until:parsed.until});
  if(parsed.ban&&!cases.some(c=>c.type==='ban'&&active(c,now)))add('ban');
  if(warning&&summarize(cases,now).warningCount>=3&&!cases.some(c=>c.type==='ban'&&active(c,now)))add('ban',{automatic:true,triggerCaseId:warning.id,reason:'Automatisk kontoavstängning efter tre aktiva kontovarningar.'});
  if(!issued.length)throw error(409,'Kontot är redan avstängt.');
  return {issued};
 },actor);
}
async function appeal(userId,caseId,body){
 const reason=clean(body,5,1500);if(!reason)throw error(400,'Skriv en överklagan på 5–1500 tecken.');
 return mutate(userId,(cases,u,now)=>{const c=cases.find(x=>x.id===caseId);if(!c)throw error(404,'Beslutet hittades inte.');if(c.revokedAt||c.appeal)throw error(409,'Beslutet är redan återkallat eller har överklagats.');c.appeal={body:reason,status:'pending',submittedAt:now};return {};});
}
async function review(userId,caseId,actor,action,body){
 const reason=clean(body,5,1000);if(!reason||!['accept','deny','revoke'].includes(action))throw error(400,'Välj ett beslut och skriv en motivering på 5–1000 tecken.');
 return mutate(userId,(cases,u,now)=>{
  const c=cases.find(x=>x.id===caseId);if(!c)throw error(404,'Beslutet hittades inte.');
  if(c.revokedAt&&action!=='deny')return {unchanged:true,restored:c.type==='removal'?[c]:[]};
  if(action!=='revoke'&&c.appeal?.status!=='pending')throw error(409,'Överklagan har redan behandlats.');
  if(c.revokedAt)throw error(409,'Beslutet är redan återkallat.');
  const restored=[],by=String(actor._id);
  const revoke=x=>{x.revokedAt=now;x.revokedBy=by;x.revocationReason=reason;if(x.appeal?.status==='pending')Object.assign(x.appeal,{status:'accepted',decidedAt:now,decisionReason:reason,reviewedBy:by});if(x.type==='removal')restored.push(x);};
  if(action==='deny')Object.assign(c.appeal,{status:'denied',decidedAt:now,decisionReason:reason,reviewedBy:by});
  else{
   revoke(c);
   // A human's withdrawal of a warning may also undo an automatic threshold ban.
   if(c.type==='warning'&&summarize(cases,now).warningCount<3)for(const b of cases.filter(x=>x.type==='ban'&&x.automatic&&active(x,now)))revoke(b);
  }
  return {restored};
 },actor);
}
function ownCase(c){return {id:c.id,type:c.type,reason:c.reason,createdAt:c.createdAt,until:c.until||null,automatic:!!c.automatic,active:active(c),revokedAt:c.revokedAt||null,revocationReason:c.revocationReason||'',commentType:c.commentType,commentBody:c.commentBody||'',appeal:c.appeal?{body:c.appeal.body,status:c.appeal.status,submittedAt:c.appeal.submittedAt,decidedAt:c.appeal.decidedAt||null,decisionReason:c.appeal.decisionReason||''}:null};}
// Restore the actual comment and revoke only the associated removal decision.
async function setCommentVisibility(Model,filter,actor,hidden,reason,type){
 const row=await Model.findOne(filter).select('userId hidden +moderationCaseId').lean();
 if(!row)throw error(404,'Kommentaren finns inte längre och kan inte återställas.');
 if(hidden||!row.moderationCaseId){
  const result=await Model.updateOne({...filter,...(hidden?{}:{moderationCaseId:null})},{$set:{hidden}});
  if(!result.matchedCount)throw error(409,'Kommentaren ändrades samtidigt. Ladda om och försök igen.');
  return;
 }
 if(!hasPermission(actor,'comments')||!hasPermission(actor,'moderation'))throw error(403,'Återställning av ett modereringsbeslut kräver både kommentars- och modereringsbehörighet.');
 const user=await readUser(row.userId);assertTarget(user,actor);
 const c=(user.moderationCases||[]).find(x=>x.id===row.moderationCaseId&&x.type==='removal'&&x.commentId===String(row._id)&&x.commentType===type);
 if(!c)throw error(409,'Kommentaren har ett modereringsbeslut som inte kunde hittas. Kontakta huvudadministratören.');
 await review(row.userId,c.id,actor,'revoke',reason);
 const result=await Model.updateOne({...filter,moderationCaseId:c.id},{$set:{hidden:false},$unset:{moderationCaseId:1}});
 if(!result.matchedCount&&!await Model.exists({...filter,hidden:false,moderationCaseId:null}))throw error(409,'Kommentaren ändrades samtidigt. Ladda om och försök igen.');
}
module.exports={readUser,assertTarget,canDisciplineAccount,validId,error,clean,parseIssue,issue,appeal,review,ownCase,setCommentVisibility};
