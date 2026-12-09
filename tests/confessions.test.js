const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Confession=require('../models/Confession');
const User=require('../models/User');
const {hasPermission}=require('../middleware/auth');
const {monthKey,validMonth,textInput,serialize}=require('../utils/confessions');
const publicRoutes=require('../routes/confessions-public');
const admin=require('../routes/confessions-admin');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const handler=(router,method,path)=>router.stack.find(x=>x.route?.path===path&&x.route.methods[method]).route.stack.at(-1).handle;
const response=()=>({statusCode:200,status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;},set(){return this;}});
const next=e=>{throw e;};
test('Stockholm publication month changes automatically at local midnight and year rollover',()=>{
 assert.equal(monthKey(new Date('2026-12-31T22:59:59Z')),'2026-12');
 assert.equal(monthKey(new Date('2026-12-31T23:00:00Z')),'2027-01');
 assert.equal(monthKey(new Date('2026-06-30T22:00:00Z')),'2026-07');
 assert.equal(validMonth('2026-12'),true);assert.equal(validMonth('2026-13'),false);assert.equal(validMonth({$ne:null}),false);
});
test('submission accepts text only and discards all submitted identity and publication fields',async()=>{
 const old=Confession.create;const rows=[];
 try{Confession.create=async data=>{rows.push(data);return {_id:'x'};};
 const req={body:{body:'En fin tanke!',confirmed:true,status:'published',name:'Test',userId:'user',email:'a@example.invalid',month:'2026-01'},is:()=>true,get:()=>''};
 let res=response();await handler(publicRoutes,'post','/')(req,res,next);
 assert.equal(res.statusCode,201);assert.deepEqual(rows,[{body:'En fin tanke!',status:'pending'}]);assert.deepEqual(res.body,{ok:true});
 for(const change of [{confirmed:false},{body:'a'.repeat(1001)},{website:'bot'},{body:{html:'test'}}]){res=response();await handler(publicRoutes,'post','/')({...req,body:{...req.body,...change}},res,next);assert.equal(res.statusCode,400);}
 for(const key of ['userId','name','email','schoolClass','ip','userAgent','cookieId'])assert.equal(Confession.schema.path(key),undefined);
 assert.equal(textInput('   '),null);
 }finally{Confession.create=old;}
});
test('public feed queries published month only, omits moderation timestamps',async()=>{
 const old={find:Confession.find,count:Confession.countDocuments,distinct:Confession.distinct};const filters=[];
 try{Confession.find=q=>{filters.push(q);return {sort(){return this;},skip(){return this;},limit(){return this;},lean:async()=>[{_id:'a',body:'Publicerad text',month:'2026-12',publishedAt:new Date(),createdAt:new Date(),status:'published'}]};};Confession.countDocuments=async q=>{filters.push(q);return 1;};Confession.distinct=async(k,q)=>{filters.push(q);return ['2026-12'];};
 const res=response();await handler(publicRoutes,'get','/')({query:{month:'2026-12'}},res,next);
 assert.equal(filters[0].status,'published');assert.equal(filters[0].month,'2026-12');assert.ok(filters[0].publishedAt.$lte instanceof Date);assert.equal(filters[2].status,'published');assert.equal(res.body.items[0].createdAt,undefined);assert.equal(res.body.items[0].status,undefined);
 }finally{Confession.find=old.find;Confession.countDocuments=old.count;Confession.distinct=old.distinct;}
});
test('approval requires review, edits retain month and rejection/removal permanently delete only matching status',async()=>{
 const Reply=require('../models/ConfessionComment'),oldReplyDelete=Reply.deleteMany;
 const oldUpdate=Confession.findOneAndUpdate,oldDelete=Confession.findOneAndDelete,calls=[];Reply.deleteMany=async()=>({deletedCount:0});
 try{Confession.findOneAndUpdate=async(q,u)=>{calls.push([q,u]);return {_id:'x',...u.$set};};Confession.findOneAndDelete=async q=>{calls.push(q);return {_id:'x'};};
 const req={params:{id:'x'},is:()=>true,body:{action:'approve',body:'Godkänd text',reviewed:false}};
 let res=response();await handler(admin,'patch','/:id')(req,res,next);assert.equal(res.statusCode,400);assert.equal(calls.length,0);
 req.body.reviewed=true;await handler(admin,'patch','/:id')(req,response(),next);assert.equal(calls[0][0].status,'pending');assert.equal(calls[0][1].$set.status,'published');assert.equal(calls[0][1].$set.month,monthKey(calls[0][1].$set.publishedAt));
 req.body.action='edit';await handler(admin,'patch','/:id')(req,response(),next);assert.equal(calls[1][0].status,'published');assert.deepEqual(calls[1][1].$set,{body:'Godkänd text'});
 await handler(admin,'delete','/:id')({params:{id:'x'},query:{action:'reject'}},response(),next);assert.deepEqual(calls[2],{_id:'x',status:'pending'});
 await handler(admin,'delete','/:id')({params:{id:'x'},query:{action:'remove'}},response(),next);assert.deepEqual(calls[3],{_id:'x',status:'published'});
 }finally{Confession.findOneAndUpdate=oldUpdate;Confession.findOneAndDelete=oldDelete;Reply.deleteMany=oldReplyDelete;}
});
test('moderation permission is independent and public accounts are denied',()=>{
 assert.ok(User.PERMISSION_KEYS.includes('confessions'));assert.equal(hasPermission({role:'custom',permissions:{confessions:true},selfRegistered:true},'confessions'),false);
 const layer=admin.stack[0].handle;for(const [permissions,expected] of [[{posts:true},false],[{confessions:true},true]]){let allowed=false;const res=response();layer({user:{role:'custom',permissions}},res,()=>allowed=true);assert.equal(allowed,expected);}
});
test('confessions page and scripts use anonymous fetch, no analytics/chat and escaped text',()=>{
 for(const p of ['js/confessions.js','js/app.js','admin/admin.js','routes/confessions-admin.js','routes/confessions-public.js','utils/confessions.js'])assert.doesNotThrow(()=>new vm.Script(read(p),{filename:p}));
 const c=read('confessions.html');assert.match(c,/Inspirerat av Elevkåren vid Jenny Nyströmskolan/);assert.match(c,/id="confession-month"/);assert.match(read('js/confessions.js'),/credentials:'omit'/);assert.match(read('js/confessions.js'),/textContent/);
 const app=read('js/app.js');for(const fn of ['loadTalkSilo','startAnalytics','sendAnalytics','makeAnalyticsId']){const i=app.indexOf('function '+fn+'(');assert.ok(i>=0);assert.ok(app.slice(i,i+160).includes("if(document.body.dataset.page==='confessions')return;"),fn);}
 assert.match(read('admin/admin.js'),/esc\(c.body\)/);assert.match(read('admin/index.html'),/data-permission="confessions"/);assert.match(read('integritet.html'),/<h3>Confessions<\/h3>/);
});
