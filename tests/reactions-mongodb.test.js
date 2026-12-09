const test=require('node:test');
const assert=require('node:assert/strict');
const mongoose=require('mongoose');
const Post=require('../models/Post'),Comment=require('../models/Comment'),Confession=require('../models/Confession');
const router=require('../routes/reactions');
const {voterKey}=require('../utils/reactions');
const handler=(method,p)=>router.stack.find(x=>x.route?.path===p&&x.route.methods[method]).route.stack.at(-1).handle;
const response=()=>({statusCode:200,status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;},set(){return this;}});
const next=e=>{throw e;};
test('real isolated MongoDB persists reactions on all three content types',{skip:process.env.RUN_REACTION_MONGO_TEST!=='1',timeout:45000},async()=>{
 // Never use production credentials or the application database for this test.
 await mongoose.connect('mongodb://127.0.0.1:27017',{dbName:'reaction_ci_'+process.pid,serverSelectionTimeoutMS:10000});
 try{
 const post=await Post.create({title:'CI test',slug:'ci-test',status:'published',publishedAt:new Date(0)});
 const comment=await Comment.create({postId:post._id,userId:new mongoose.Types.ObjectId(),body:'CI test'});
 const conf=await Confession.create({body:'CI test',status:'published',publishedAt:new Date(0),month:'1970-01'});
 const token='a'.repeat(32),other='b'.repeat(32);
 for(const [type,doc,Model] of [['post',post,Post],['comment',comment,Comment],['confession',conf,Confession]]){
  const id=String(doc._id),key=type+':'+id;
  async function vote(emoji,t=token){const res=response();await handler('put','/vote/:type/:id')({params:{type,id},body:{emoji,token:t}},res,next);assert.equal(res.statusCode,200);return res.body;}
  async function read(t){const res=response();await handler('post','/read')({body:{items:[{type,id,token:t}]}},res,next);assert.equal(res.statusCode,200);return res.body.items[key];}
  assert.equal((await read(token)).total,0);
  assert.equal((await vote('❤️')).mine,'❤️');
  assert.equal((await read(token)).mine,'❤️');
  assert.equal((await vote('❤️')).total,1);
  assert.equal((await vote('👍')).mine,'👍');
  assert.equal((await vote('😂',other)).total,2);
  assert.equal((await read(null)).counts['👍'],1);
  const raw=await Model.collection.findOne({_id:doc._id});assert.equal(raw.reactionVotes[voterKey(type,id,token)],'👍');
  assert.equal((await Model.findById(doc._id).lean()).reactionVotes,undefined);
  assert.equal((await vote(null)).total,1);assert.equal((await read(token)).mine,null);
 }
 }finally{await mongoose.connection.dropDatabase();await mongoose.disconnect();}
});
