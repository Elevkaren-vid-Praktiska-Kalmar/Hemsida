const User=require('../models/User');
const {avatarUrl}=require('./accounts');
const validId=id=>typeof id==='string'&&/^[a-f0-9]{24}$/i.test(id);
const cleanBody=body=>typeof body==='string'&&body.trim().length>0&&body.trim().length<=1000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body)?body.trim():null;
async function serializeComments(rows,account,admin=false){
 if(!rows.length)return [];
 const authors=await User.find({_id:{$in:rows.map(c=>c.userId)}}).select('name schoolClass avatarKey').lean();
 const people=new Map(authors.map(a=>[String(a._id),a]));
 return rows.filter(c=>admin||people.has(String(c.userId))).map(c=>{
  const a=people.get(String(c.userId));
  return {id:String(c._id),body:c.body,likes:Number(c.likes)||0,createdAt:c.createdAt,hidden:c.hidden===true,...(admin?{decisionRemoval:!!c.moderationCaseId}:{}),own:!!account&&String(account._id)===String(c.userId),author:{name:a?.name||'Borttaget konto',schoolClass:a?.schoolClass||'',avatarUrl:avatarUrl(a)}};
 });
}
// Count and rank published replies in MongoDB, without returning private vote maps.
const rankReplies=[{$addFields:{likes:{$size:{$filter:{input:{$objectToArray:{$ifNull:['$reactionVotes',{}]}},as:'vote',cond:{$eq:['$$vote.v','❤️']}}}}}},{$project:{reactionVotes:0}},{$sort:{likes:-1,createdAt:-1,_id:-1}}];
async function replyPreviews(ids,account){
 const result=Object.fromEntries(ids.map(id=>[String(id),{topComment:null,ownComment:null,total:0,signedIn:!!account,canReply:!!account}]));
 if(!ids.length)return result;
 const Comment=require('../models/ConfessionComment');
 const [groups,own]=await Promise.all([
  Comment.aggregate([{$match:{confessionId:{$in:ids},hidden:false}},...rankReplies,{$group:{_id:'$confessionId',total:{$sum:1},top:{$first:'$$ROOT'}}}]),
  account?Comment.find({confessionId:{$in:ids},userId:account._id}).lean():[]
 ]);
 const serialized=await serializeComments([...groups.map(g=>g.top),...own],account);
 const byId=new Map(serialized.map(c=>[c.id,c]));
 for(const g of groups){const item=result[String(g._id)];item.total=g.total;item.topComment=byId.get(String(g.top._id))||null;}
 for(const c of own){const item=result[String(c.confessionId)];item.ownComment=byId.get(String(c._id))||null;item.canReply=false;}
 return result;
}
module.exports={validId,cleanBody,serializeComments,rankReplies,replyPreviews};
