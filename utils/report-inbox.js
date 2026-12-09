'use strict';
const {isEmail}=require('../utils');
const {trashDates}=require('./message-trash');
const statuses=['new','in_progress','answered','closed'];
const priorities=['normal','high','urgent'];
const contactLabels={name:'Namn',email:'E-post',phone:'Telefonnummer'};
const activeReports=(now=new Date())=>({trashedAt:null,expiresAt:{$gt:now}});
const trashReports=(now=new Date())=>({trashedAt:{$ne:null},purgeAt:{$gt:now},expiresAt:{$gt:now}});
const retention=(now=new Date())=>new Date(now.getTime()+90*86400000);
function reportTrashDates(now=new Date()){const dates=trashDates(now);return {...dates,expiresAt:dates.purgeAt};}
function normalizedStatus(s){return s==='open'?'new':s==='resolved'||s==='dismissed'?'closed':statuses.includes(s)?s:'new';}
function statusFilter(s){return s==='new'?{$in:['new','open']}:s==='closed'?{$in:['closed','resolved','dismissed']}:s;}
function reportInput(body){
 if(!body||!['email','phone'].includes(body.contactKind)||typeof body.reporterName!=='string'||typeof body.contactValue!=='string'||typeof body.reason!=='string'||body.website)return null;
 const reporterName=body.reporterName.trim();
 if(reporterName.length<2||reporterName.length>120||/[\u0000-\u001f\u007f]/.test(reporterName))return null;
 const contactKind=body.contactKind,contactValue=body.contactValue.trim(),reason=body.reason.trim();
 if(reason.length<5||reason.length>500||!contactValue||contactValue.length>200||/[\u0000-\u001f\u007f]/.test(contactValue)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(reason))return null;
 if(contactKind==='email'&&!isEmail(contactValue))return null;
 if(contactKind==='phone'&&(!/^\+?[0-9 ()-]+$/.test(contactValue)||contactValue.replace(/\D/g,'').length<6||contactValue.replace(/\D/g,'').length>15))return null;
 return {reporterName,contactKind,contactValue,reason};
}
module.exports={statuses,priorities,contactLabels,activeReports,trashReports,retention,reportTrashDates,normalizedStatus,statusFilter,reportInput};
