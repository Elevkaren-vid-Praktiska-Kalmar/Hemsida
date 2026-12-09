const test=require('node:test');
const assert=require('node:assert/strict');
const jwt=require('jsonwebtoken');
const Confession=require('../models/Confession');
const User=require('../models/User');
const Session=require('../models/Session');
test('real Express application mounts confession endpoints with isolated permissions',async()=>{
 const secret=process.env.JWT_SECRET,uri=process.env.MONGODB_URI;
 process.env.JWT_SECRET='confession-test-secret';process.env.MONGODB_URI='mongodb://unused.invalid/test';
 // Only the database startup and database model operations are substituted.
 const db=require.resolve('../config/db'),seed=require.resolve('../config/seed');
 require(db);require(seed);const oldDb=require.cache[db].exports,oldSeed=require.cache[seed].exports;
 require.cache[db].exports=async()=>{};require.cache[seed].exports=async()=>{};
 const original={find:Confession.find,count:Confession.countDocuments,distinct:Confession.distinct,create:Confession.create,session:Session.findOne,user:User.findById};
 const userId='507f1f77bcf86cd799439011';
 let records=[];
 Confession.find=q=>({sort(){return this;},skip(){return this;},limit(){return this;},lean:async()=>records.filter(r=>r.status===q.status&&(!q.month||r.month===q.month))});
 Confession.countDocuments=async q=>records.filter(r=>r.status===q.status&&(!q.month||r.month===q.month)).length;
 Confession.distinct=async()=>[];
 Confession.create=async data=>{const row={...data,_id:'507f1f77bcf86cd799439012',createdAt:new Date(),publishedAt:null,month:null};records.push(row);return row;};
 Session.findOne=async q=>({version:0,sid:q.sid});
 User.findById=()=>({select:async()=>({_id:userId,role:'custom',permissions:{confessions:true},selfRegistered:false,authVersion:0})});
 let server;
 try{
  const app=require('../app')({withSite:false,compress:false});
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const get=(p,headers={})=>fetch(base+p,{headers});
  let r=await get('/api/confessions');assert.equal(r.status,200);assert.deepEqual((await r.json()).items,[]);
  r=await fetch(base+'/api/confessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:'En testtext',confirmed:true,userId:'ignored'})});assert.equal(r.status,201);assert.equal(records[0].status,'pending');assert.equal(records[0].userId,undefined);
  r=await get('/api/confessions');assert.equal(r.status,200);assert.deepEqual((await r.json()).items,[]);
  r=await get('/api/admin/confessions');assert.equal(r.status,401);
  const token=jwt.sign({id:userId,sid:'test'},process.env.JWT_SECRET,{algorithm:'HS256'});
  r=await get('/api/admin/confessions',{Cookie:'token='+token});assert.equal(r.status,200);assert.equal((await r.json()).items[0].body,'En testtext');
  User.findById=()=>({select:async()=>({_id:userId,role:'custom',permissions:{confessions:true},selfRegistered:true,authVersion:0})});
  r=await get('/api/admin/confessions',{Cookie:'token='+token});assert.equal(r.status,403);
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  require.cache[db].exports=oldDb;require.cache[seed].exports=oldSeed;Confession.find=original.find;Confession.countDocuments=original.count;Confession.distinct=original.distinct;Confession.create=original.create;Session.findOne=original.session;User.findById=original.user;
  if(secret===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=secret;if(uri===undefined)delete process.env.MONGODB_URI;else process.env.MONGODB_URI=uri;
 }
});
