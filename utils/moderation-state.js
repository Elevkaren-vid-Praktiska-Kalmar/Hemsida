'use strict';
const active=(c,now=new Date())=>!c.revokedAt&&(!c.until||new Date(c.until)>now);
function summarize(cases,now=new Date()){
 const live=cases.filter(c=>active(c,now)),mutes=live.filter(c=>c.type==='mute');
 const muteTimes=mutes.filter(c=>c.until).map(c=>new Date(c.until).getTime());
 return {warningCount:live.filter(c=>c.type==='warning').length,banned:live.some(c=>c.type==='ban'),mutePermanent:mutes.some(c=>!c.until),muteUntil:muteTimes.length?new Date(Math.max(...muteTimes)):null,pendingAppeals:cases.filter(c=>c.appeal?.status==='pending').length};
}
function commentRestriction(user,now=new Date()){
 const s=user?.moderationState;
 if(s?.banned)return {type:'ban',until:null};
 if(s?.mutePermanent)return {type:'mute',until:null};
 if(s?.muteUntil&&new Date(s.muteUntil)>now)return {type:'mute',until:s.muteUntil};
 return null;
}
function restrictionMessage(r){return r?.type==='ban'?'Ditt konto är avstängt. Se Kontostatus för beslut och överklagan.':'Du har en aktiv skrivspärr. Se Kontostatus för beslut och överklagan.';}
function blockComment(user,res){const restriction=commentRestriction(user);if(!restriction)return false;res.status(403).json({error:restrictionMessage(restriction),code:restriction.type==='ban'?'ACCOUNT_BANNED':'ACCOUNT_MUTED',restriction});return true;}
module.exports={active,summarize,commentRestriction,restrictionMessage,blockComment};
