const test=require('node:test');
const assert=require('node:assert/strict');
const Post=require('../models/Post');
const {voterKey}=require('../utils/reactions');
test('real Express route supports anonymous read and write with no identity cookie',async()=>{
 const secret=process.env.JWT_SECRET,uri=process.env.MONGODB_URI;
 process.env.JWT_SECRET='reaction-test-secret';process.env.MONGODB_URI='mongodb://unused.invalid/test';
 const db=require.resolve('../config/db'),seed=require.resolve('../config/seed');require(db);require(seed);const oldDb=require.cache[db].exports,oldSeed=require.cache[seed].exports;
 require.cache[db].exports=async()=>{};require.cache[seed].exports=async()=>{};
 const oldFind=Post.collection.find,oldUpdate=Post.collection.updateOne,oldRead=Post.collection.findOne,oldExists=Post.exists;
 const id='507f1f77bcf86cd799439011',token='a'.repeat(32),votes={};
 Post.collection.find=q=>({toArray:async()=>q.status==='published'?[{_id:id,reactionVotes:{...votes}}]:[]});
 Post.collection.updateOne=async(q,u)=>{if(String(q._id)!==id||q.status!=='published')return {matchedCount:0};for(const [k,v] of Object.entries(u.$set||{}))votes[k.split('.')[1]]=v;for(const k of Object.keys(u.$unset||{}))delete votes[k.split('.')[1]];return {matchedCount:1};};
 Post.collection.findOne=async()=>({_id:id,reactionVotes:{...votes}});
 Post.exists=async()=>true;
 let server;
 try{
 const app=require('../app')({withSite:false,compress:false});
 server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const call=(p,method,body)=>fetch(base+'/api/reactions'+p,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 let r=await call('/read','POST',{items:[{type:'post',id,token}]});assert.equal(r.status,200);assert.equal((await r.json()).items['post:'+id].total,0);
 r=await call('/vote/post/'+id,'PUT',{token,emoji:'❤️'});assert.equal(r.status,200);assert.equal((await r.json()).mine,'❤️');assert.deepEqual(votes,{[voterKey('post',id,token)]:'❤️'});
 r=await call('/read','POST',{items:[{type:'post',id}]});const result=(await r.json()).items['post:'+id];assert.equal(result.total,1);assert.equal(result.mine,null);
 r=await call('/vote/post/'+id,'PUT',{token,emoji:null});assert.equal((await r.json()).total,0);
 }finally{if(server)await new Promise(resolve=>server.close(resolve));require.cache[db].exports=oldDb;require.cache[seed].exports=oldSeed;Post.collection.find=oldFind;Post.collection.updateOne=oldUpdate;Post.collection.findOne=oldRead;Post.exists=oldExists;if(secret===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=secret;if(uri===undefined)delete process.env.MONGODB_URI;else process.env.MONGODB_URI=uri;}
});
