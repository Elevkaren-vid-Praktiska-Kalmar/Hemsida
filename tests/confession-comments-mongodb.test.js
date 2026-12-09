const test=require('node:test');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const jwt=require('jsonwebtoken');
const Confession=require('../models/Confession'),Reply=require('../models/ConfessionComment'),User=require('../models/User'),Session=require('../models/Session');
const publicRoutes=require('../routes/confession-comments'),admin=require('../routes/confessions-admin');
const handler=(r,m,p)=>r.stack.find(x=>x.route?.path===p&&x.route.methods[m]).route.stack.at(-1).handle;
const response=()=>({statusCode:200,status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;},set(){return this;}});
const next=e=>{throw e;};
test('real MongoDB enforces one reply per account even on simultaneous requests, public identity is limited', {skip:process.env.RUN_REACTION_MONGO_TEST!=='1',timeout:45000}, async()=>{
 await mongoose.connect('mongodb://127.0.0.1:27017',{dbName:'confession_replies_ci_'+process.pid,serverSelectionTimeoutMS:10000});
 try{
 const c=await Confession.create({body:'Test',status:'published',publishedAt:new Date(),month:'2026-12'}),pending=await Confession.create({body:'Pending'});
 const user=await User.create({name:'CI Student',schoolClass:'CI1',email:'ci@example.invalid',passwordHash:'not-a-real-password',selfRegistered:true,avatarKey:'a'.repeat(32)});
 const id=String(c._id),req={params:{id},user,body:{body:'Hej!',publicConfirmed:true,userId:'ignored',name:'ignored'},is:()=>true,get:()=>''};
 const send=async(req)=>{const res=response();await handler(publicRoutes,'post','/:id/comments')(req,res,next);return res;};
 let res=await send({...req,params:{id:String(pending._id)}});assert.equal(res.statusCode,404);
 res=await send({...req,body:{body:'Hej',publicConfirmed:false}});assert.equal(res.statusCode,400);
 const outcomes=await Promise.all([send(req),send(req)]);assert.deepEqual(outcomes.map(x=>x.statusCode).sort(),[201,409]);assert.equal(await Reply.countDocuments({confessionId:c._id,userId:user._id}),1);
 const reply=await Reply.findOne({confessionId:c._id});
 const get=async()=>{const r=response();await handler(publicRoutes,'get','/:id/comments')({params:{id},query:{},cookies:{}},r,next);return r.body;};
 const list=await get();const {replyPreviews}=require('../utils/confession-comments');const previews=await replyPreviews([c._id,pending._id],null);assert.equal(previews[id].total,1);assert.equal(previews[id].topComment.id,String(reply._id));assert.equal(previews[String(pending._id)].total,0);assert.equal(previews[id].ownComment,null);const privatePreview=(await replyPreviews([c._id],user))[id];assert.equal(privatePreview.ownComment.own,true);assert.equal(privatePreview.canReply,false);assert.equal(list.topComment.id,String(reply._id));assert.equal(list.signedIn,false);assert.equal(list.canReply,false);assert.deepEqual(list.comments[0].author,{name:'CI Student',schoolClass:'CI1',avatarUrl:'/api/avatars/'+'a'.repeat(32)});assert.equal(list.comments[0].userId,undefined);assert.equal(list.comments[0].body,'Hej!');
 const other=await User.create({name:'Other CI Student',email:'other@example.invalid',passwordHash:'test',selfRegistered:true});const second=await Reply.create({confessionId:c._id,userId:other._id,body:'Most liked'});const reactions=require('../routes/reactions');const vote=response();await handler(reactions,'put','/vote/:type/:id')({params:{type:'confession-comment',id:String(second._id)},body:{token:'c'.repeat(32),emoji:'❤️'}},vote,next);assert.equal(vote.statusCode,200);assert.equal((await get()).topComment.id,String(second._id));const ranked=(await replyPreviews([c._id],null))[id];assert.equal(ranked.total,2);assert.equal(ranked.topComment.id,String(second._id));assert.equal(ranked.topComment.likes,1);assert.equal(ranked.topComment.reactionVotes,undefined);await Reply.deleteOne({_id:second._id});
 const moderate=response();await handler(admin,'patch','/:id/comments/:commentId')({params:{id,commentId:String(reply._id)},body:{hidden:true},is:()=>true},moderate,next);assert.equal(moderate.statusCode,200);assert.equal((await get()).comments.length,0);assert.equal((await replyPreviews([c._id],null))[id].total,0);assert.equal((await replyPreviews([c._id],user))[id].ownComment.hidden,true);assert.equal((await send(req)).statusCode,409);
 const del=response();await handler(publicRoutes,'delete','/:id/comments/:commentId')({params:{id,commentId:String(reply._id)},user:{_id:new mongoose.Types.ObjectId()}},del,next);assert.equal(del.statusCode,404);
 const own=response();await handler(publicRoutes,'delete','/:id/comments/:commentId')({params:{id,commentId:String(reply._id)},user},own,next);assert.equal(own.statusCode,200);assert.equal((await send(req)).statusCode,201);
 const removed=response();await handler(admin,'delete','/:id')({params:{id},query:{action:'remove'}},removed,next);assert.equal(removed.statusCode,200);assert.equal(await Reply.countDocuments({confessionId:c._id}),0);
 }finally{await mongoose.connection.dropDatabase();await mongoose.disconnect();}
});
