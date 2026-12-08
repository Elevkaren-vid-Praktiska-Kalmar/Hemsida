const { str } = require('../utils');
const User = require('../models/User');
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
function isAdmin(u) { return Boolean(u && (u.role === 'superadmin' || User.PERMISSION_KEYS.some(k => u.permissions?.[k] === true))); }
function canManage(actor,target) { return actor.role === 'superadmin' || (!isAdmin(target) || String(actor._id) === String(target._id)); }
function publicProfile(u) { return { id:u._id,name:u.name,firstName:u.firstName||'',lastName:u.lastName||'',email:u.email,phone:u.phone||'',schoolClass:u.schoolClass||'',role:u.role,permissions:u.permissions||{},isAdmin:isAdmin(u),personalAnalytics:u.personalAnalytics===true,avatarColor:u.avatarColor||'navy',selfRegistered:u.selfRegistered===true }; }
module.exports = {profileInput,validPassword,deviceLabel,isAdmin,canManage,publicProfile};
