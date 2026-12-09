const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Message=require('../models/Message');
const User=require('../models/User');
const Comment=require('../models/Comment');
const Post=require('../models/Post');
const {trashDates,activeMessages,liveTrash}=require('../utils/message-trash');
const {decodeAvatar}=require('../utils/profile-image');
const {avatarUrl,publicProfile}=require('../utils/accounts');
const {hasPermission,requirePermission}=require('../middleware/auth');
const admin=require('../routes/admin');
const publicRoutes=require('../routes/public');
const auth=require('../routes/auth');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const handler=(router,method,path)=>router.stack.find(x=>x.route?.path===path&&x.route.methods[method]).route.stack.at(-1).handle;
function response(){return {statusCode:200,status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;},set(){return this;},end(){return this;}};}
const next=error=>{throw error;};
test('two calendar months clamps end of month and defines a MongoDB TTL index',()=>{
  const jan=new Date('2026-01-31T12:15:00Z');
  assert.equal(trashDates(jan).purgeAt.toISOString(),'2026-03-31T12:15:00.000Z');
  assert.equal(trashDates(new Date('2026-12-31T12:00:00Z')).purgeAt.toISOString(),'2027-02-28T12:00:00.000Z');
  assert.equal(trashDates(new Date('2027-12-31T12:00:00Z')).purgeAt.toISOString(),'2028-02-29T12:00:00.000Z');
  assert.deepEqual(activeMessages(),{trashedAt:null});
  assert.deepEqual(liveTrash(jan),{trashedAt:{$ne:null},purgeAt:{$gt:jan}});
  assert.ok(Message.schema.indexes().some(([key,opt])=>key.purgeAt===1&&opt.expireAfterSeconds===0));
});
test('move and restore update only live records; no permanent message delete route',async()=>{
  const old=Message.findOneAndUpdate,oldInit=Message.init;
  const calls=[];
  try{Message.init=async()=>{};Message.findOneAndUpdate=async(q,u)=>{calls.push([q,u]);return {purgeAt:new Date()};};
    let res=response();await handler(admin,'delete','/messages/:id')({params:{id:'m'}},res,next);
    assert.equal(res.body.ok,true);assert.equal(calls[0][0].trashedAt,null);assert.ok(calls[0][1].$set.purgeAt instanceof Date);
    res=response();await handler(admin,'post','/messages/:id/restore')({params:{id:'m'}},res,next);
    assert.equal(res.body.ok,true);assert.ok(calls[1][0].purgeAt.$gt instanceof Date);assert.deepEqual(calls[1][1].$unset,{purgeAt:1});assert.equal(calls[1][1].$set.trashedAt,null);
    assert.doesNotMatch(read('routes/admin.js'),/Message\.(findByIdAndDelete|deleteMany|deleteOne|findOneAndDelete)/);
  }finally{Message.findOneAndUpdate=old;Message.init=oldInit;}
});
test('JPEG avatar strips metadata and rejects SVG, oversized or trailing files',()=>{
  const prefix='data:image/jpeg;base64,';
  // Minimal structural sample: SOI, APP1, SOF0, SOS, entropy, EOI.
  const bytes=Buffer.from('ffd8ffe1000641424344ffc0000b080180018001011100ffda0008010100003f0001ff00ffd9','hex');
  const data=decodeAvatar(prefix+bytes.toString('base64'));
  assert.ok(data);assert.equal(data.includes(Buffer.from('ABCD')),false);assert.equal(data[0],255);
  assert.equal(decodeAvatar('data:image/svg+xml;base64,PHN2Zz4='),null);
  const large=Buffer.from(bytes);large.writeUInt16BE(600,15);
  assert.equal(decodeAvatar(prefix+large.toString('base64')),null);
  assert.equal(decodeAvatar(prefix+Buffer.concat([bytes,Buffer.from('extra')]).toString('base64')),null);
  const user={_id:'a',name:'Test',avatarKey:'a'.repeat(32),avatarData:Buffer.from('secret'),passwordHash:'secret'};
  assert.equal(avatarUrl(user),'/api/avatars/'+'a'.repeat(32));
  assert.equal(publicProfile(user).avatarData,undefined);assert.equal(publicProfile(user).avatarKey,undefined);
});
test('comment create ignores submitted author, delete is scoped to authenticated owner',async()=>{
  const oldPost=Post.findOne,oldCreate=Comment.create,oldDelete=Comment.findOneAndDelete;
  const calls=[];
  try{
    Post.findOne=q=>({select:()=>({lean:async()=>({_id:'article'})})});
    Comment.create=async data=>{calls.push(data);return {_id:'comment'};};
    Comment.findOneAndDelete=async query=>{calls.push(query);return query.userId==='owner'?{_id:'comment'}:null;};
    const request={params:{slug:'news'},user:{_id:'owner'},body:{body:'Hej!',publicConfirmed:true,userId:'other',hidden:true},is:()=>true,get:()=>''};
    let res=response();await handler(publicRoutes,'post','/posts/:slug/comments')(request,res,next);
    assert.equal(res.statusCode,201);assert.deepEqual(calls[0],{postId:'article',userId:'owner',body:'Hej!'});
    res=response();await handler(publicRoutes,'post','/posts/:slug/comments')({...request,body:{body:'Hej!',publicConfirmed:false}},res,next);assert.equal(res.statusCode,400);
    res=response();await handler(publicRoutes,'delete','/comments/:id')({params:{id:'comment'},user:{_id:'other'},get:()=>''},res,next);
    assert.equal(res.statusCode,404);assert.deepEqual(calls[1],{_id:'comment',userId:'other'});
    res=response();await handler(publicRoutes,'delete','/comments/:id')({params:{id:'comment'},user:{_id:'owner'},get:()=>''},res,next);
    assert.equal(res.body.ok,true);assert.deepEqual(calls[2],{_id:'comment',userId:'owner'});
  }finally{Post.findOne=oldPost;Comment.create=oldCreate;Comment.findOneAndDelete=oldDelete;}
});
test('three new permissions are independently checked and self-registration grants none',()=>{
  for(const key of ['comments','avatars','sessions']){
    assert.ok(User.PERMISSION_KEYS.includes(key));
    assert.equal(hasPermission({role:'custom',permissions:{[key]:true},selfRegistered:true},key),false);
    assert.equal(hasPermission({role:'custom',permissions:{[key]:true}},key),true);
    let allowed=false;const res=response();
    requirePermission(key)({user:{role:'custom',permissions:{}}},res,()=>allowed=true);
    assert.equal(allowed,false);assert.equal(res.statusCode,403);
    assert.match(read('admin/index.html'),new RegExp('data-permission="'+key+'"'));
  }
  for(const [method,route,permission] of [['get','/comments','comments'],['patch','/comments/:id','comments'],['get','/avatars','avatars'],['delete','/avatars/:id','avatars'],['get','/sessions','sessions'],['delete','/sessions/:id','sessions']]){
    const stack=admin.stack.find(x=>x.route?.path===route&&x.route.methods[method]).route.stack;
    let allowed=false;let res=response();stack[0].handle({user:{role:'custom',permissions:{}}},res,()=>allowed=true);assert.equal(res.statusCode,403);assert.equal(allowed,false);
    stack[0].handle({user:{role:'custom',permissions:{[permission]:true}}},response(),()=>allowed=true);assert.equal(allowed,true);
  }
  assert.doesNotMatch(read('routes/admin.js'),/router\.delete\('\/comments/);
});
test('changed scripts parse and key UI actions exist',()=>{
  for(const f of ['admin/admin.js','js/profile.js','js/comments.js','js/app.js','routes/admin.js','routes/auth.js','routes/public.js','utils/profile-image.js','utils/message-trash.js','models/Comment.js'])assert.doesNotThrow(()=>new vm.Script(read(f),{filename:f}));
  assert.match(read('admin/admin.js'),/id="restore-message"/);assert.match(read('admin/admin.js'),/id="trash-message"/);
  assert.match(read('profil.html'),/id="avatar-file"/);assert.doesNotMatch(read('profil.html'),/name="avatarColor"/);
  assert.match(read('js/comments.js'),/Du måste vara inloggad/);assert.match(read('js/comments.js'),/if\(c.own\)remove\(\)/);
  assert.match(read('nyhet.html'),/id="comments-section"/);assert.match(read('profil.html'),/id="own-comments"/);
});
test('inbox and trash views render different folders without missing DOM controls',async()=>{
  const source=read('admin/admin.js'),start=source.indexOf('  routes.messages = async (arg) => {'),end=source.indexOf('  function pageLinks',start);
  const routes={},view={innerHTML:'',onclick:null};
  const nodes=new Map();
  const $=(selector)=>{if(!nodes.has(selector))nodes.set(selector,{addEventListener(){}});return nodes.get(selector);};
  vm.runInNewContext(source.slice(start,end),{routes,view,$,$$:()=>[],api:async()=>({items:[],total:0,page:1,pages:1,inboxCount:0,trashCount:0}),esc:v=>String(v??''),fmt:()=>''});
  await routes.messages('inbox:1');assert.match(view.innerHTML,/Inkorgen är tom/);
  await routes.messages('trash:1');assert.match(view.innerHTML,/Papperskorgen är tom/);assert.match(view.innerHTML,/två kalendermånader/);
});
