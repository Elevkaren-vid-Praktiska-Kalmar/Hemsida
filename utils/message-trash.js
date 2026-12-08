'use strict';
function trashDates(now=new Date()){
  const purgeAt=new Date(now), day=purgeAt.getUTCDate();
  purgeAt.setUTCDate(1);purgeAt.setUTCMonth(purgeAt.getUTCMonth()+2);
  const last=new Date(Date.UTC(purgeAt.getUTCFullYear(),purgeAt.getUTCMonth()+1,0)).getUTCDate();
  purgeAt.setUTCDate(Math.min(day,last));
  return {trashedAt:now,purgeAt};
}
const activeMessages=()=>({trashedAt:null});
const liveTrash=(now=new Date())=>({trashedAt:{$ne:null},purgeAt:{$gt:now}});
module.exports={trashDates,activeMessages,liveTrash};
