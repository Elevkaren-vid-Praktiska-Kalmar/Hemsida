'use strict';
const zone='Europe/Stockholm';
function monthKey(date=new Date()){
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit'}).formatToParts(date);
 return parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value;
}
function validMonth(v){return typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);}
function textInput(v){
 if(typeof v!=='string')return null;
 const body=v.trim();
 if(body.length<5||body.length>1000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body))return null;
 return body;
}
function serialize(row,admin=false){return {id:String(row._id),body:row.body,month:row.month,publishedAt:row.publishedAt,...(admin?{status:row.status,createdAt:row.createdAt,updatedAt:row.updatedAt}:{})};}
module.exports={monthKey,validMonth,textInput,serialize};
