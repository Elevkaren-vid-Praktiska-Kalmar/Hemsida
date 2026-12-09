const User=require('../models/User');
const {hasPermission}=require('../middleware/auth');
const {isAdmin,isProtectedAccount}=require('./accounts');
function canManageAccount(actor,target){
  if(!actor||!target||!isAdmin(actor)||isProtectedAccount(target)||String(actor._id)===String(target._id))return false;
  if(!isAdmin(target))return hasPermission(actor,'users');
  return hasPermission(actor,'admin_manage')&&User.PERMISSION_KEYS.every(k=>target.permissions?.[k]!==true||hasPermission(actor,k));
}
function mayGrant(actor,requested){
  return requested&&typeof requested==='object'&&!Array.isArray(requested)&&Object.entries(requested).every(([k,v])=>User.PERMISSION_KEYS.includes(k)&&typeof v==='boolean'&&(!v||hasPermission(actor,k)));
}
module.exports={canManageAccount,mayGrant};
