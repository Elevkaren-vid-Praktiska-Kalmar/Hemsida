const { str } = require('../utils');
const User = require('../models/User');
const {commentRestriction}=require('./moderation-state');
function profileInput(body = {}) {
  const firstName = str(body.firstName,60), lastName = str(body.lastName,60);
  const phone = str(body.phone,40), schoolClass = str(body.schoolClass,40);
  if (!firstName || !lastName || !schoolClass || !/^[+0-9 ()-]{6,40}$/.test(phone) || phone.replace(/\D/g,'').length < 6) return null;
  return { firstName,lastName,phone,schoolClass,name: (firstName+' '+lastName).slice(0,100) };
}
function validPassword(p) { return typeof p === 'string' && p.length >= 10 && Buffer.byteLength(p,'utf8') <= 72; }
function deviceLabel(ua = '') {
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS/iPadOS' : /Windows/i.test(ua) ? 'Windows' : /Macintosh/i.test(ua) ? 'Mac' : /Linux/i.test(ua) ? 'Linux' : 'Okänd enhet';
  const browser = /Edg\//i.test(ua) ? 'Edge' : /OPR\//i.test(ua) ? 'Opera' : /Firefox\//i.test(ua) ? 'Firefox' : /Chrome\//i.test(ua) ? 'Chrome' : /Safari\//i.test(ua) ? 'Safari' : 'Webbläsare';
  return browser+' · '+os;
}
function isAdmin(u) { return Boolean(u && u.selfRegistered !== true && (u.role === 'superadmin' || User.PERMISSION_KEYS.some(k => u.permissions?.[k] === true))); }
function isProtectedAccount(u) { return Boolean(u && (u.role === 'superadmin' || (process.env.ADMIN_EMAIL && String(u.email||'').toLowerCase() === process.env.ADMIN_EMAIL.trim().toLowerCase()))); }
function canManage(actor,target) { return Boolean(actor && target && isAdmin(actor) && !isProtectedAccount(target) && (actor.role === 'superadmin' || !isAdmin(target))); }
function publicProfile(u) { return { id:String(u._id),name:String(u.name||''),firstName:u.firstName||'',lastName:u.lastName||'',email:u.email,phone:u.phone||'',schoolClass:u.schoolClass||'',role:u.role,permissions:isAdmin(u)&&!u.moderationState?.banned?Object.fromEntries(User.PERMISSION_KEYS.map(k=>[k,u.role==='superadmin'||u.permissions?.[k]===true])):{},isAdmin:isAdmin(u)&&!u.moderationState?.banned,personalAnalytics:u.personalAnalytics===true,avatarColor:u.avatarColor||'navy',avatarUrl:avatarUrl(u),selfRegistered:u.selfRegistered===true,twoFactorEnabled:u.twoFactorEnabled===true,securityKeyCount:u.securityKeyCount||0,commentRestriction:commentRestriction(u),accountStatusSummary:{warningCount:u.moderationState?.warningCount||0,pendingAppeals:u.moderationState?.pendingAppeals||0} }; }
function avatarUrl(u){return /^[0-9a-f]{32}$/.test(u?.avatarKey||'')?'/api/avatars/'+u.avatarKey:'';}
module.exports = {avatarUrl,profileInput,validPassword,deviceLabel,isAdmin,isProtectedAccount,canManage,publicProfile};
