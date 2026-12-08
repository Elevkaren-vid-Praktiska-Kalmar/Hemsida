const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const jwt=require('jsonwebtoken');
const User=require('../models/User');
const Session=require('../models/Session');
const AccountAnalytics=require('../models/AccountAnalytics');
const {profileInput,validPassword,deviceLabel,isAdmin,canManage,publicProfile}=require('../utils/accounts');
const {getUser}=require('../middleware/auth');
const auth=require('../routes/auth');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('validates profile fields and never accepts privilege fields',()=>{
  const data=profileInput({firstName:'Eva',lastName:'Test',phone:'0701234567',schoolClass:'EE26',role:'superadmin',permissions:{users:true}});
  assert.equal(data.schoolClass,'EE26');assert.equal(data.name,'Eva Test');assert.equal(data.role,undefined);assert.equal(data.permissions,undefined);
  assert.equal(profileInput({firstName:'Eva',lastName:'Test',phone:'abc',schoolClass:'EE26'}),null);
  assert.equal(profileInput({firstName:'Eva',lastName:'Test',phone:'0701234567'}),null);
  assert.equal(validPassword('abcdefghij'),true);assert.equal(validPassword('a'.repeat(73)),false);assert.equal(validPassword('😀'.repeat(20)),false);
});
test('public accounts have no administrative access and credentials are not serialized',()=>{
  const user=new User({name:'Test',email:'test@example.com',passwordHash:'secret',selfRegistered:true});
  assert.equal(isAdmin(user),false);assert.equal(user.personalAnalytics,false);
  assert.equal(publicProfile(user).passwordHash,undefined);assert.equal(publicProfile(user).authVersion,undefined);
  assert.equal(canManage({_id:'manager',role:'custom',permissions:{users:true}},{_id:'admin',role:'custom',permissions:{posts:true}}),false);
  assert.equal(canManage({_id:'manager',role:'custom',permissions:{users:true}},user),true);
  assert.equal(deviceLabel('Mozilla Windows Chrome/1.0'),'Chrome · Windows');
});
test('a session must exist and match account version; legacy tokens are rejected',async()=>{
  const secret=process.env.JWT_SECRET;process.env.JWT_SECRET='unit-test-session-secret';
  const sid='test-session',id='507f1f77bcf86cd799439011';
  const oldFind=Session.findOne,oldUser=User.findById;
  try{
    Session.findOne=async q=>{assert.equal(q.userId,id);return {sid,version:1};};
    User.findById=()=>({select:async()=>({_id:id,authVersion:1})});
    const req={cookies:{token:jwt.sign({id,sid},process.env.JWT_SECRET)}};
    assert.equal((await getUser(req))._id,id);
    User.findById=()=>({select:async()=>({_id:id,authVersion:2})});
    assert.equal(await getUser(req),null);
    assert.equal(await getUser({cookies:{token:jwt.sign({id},process.env.JWT_SECRET)}}),null);
    Session.findOne=async()=>null;
    assert.equal(await getUser(req),null);
  }finally{Session.findOne=oldFind;User.findById=oldUser;if(secret===undefined)delete process.env.JWT_SECRET;else process.env.JWT_SECRET=secret;}
});
test('deletion endpoint requires confirmation and only deletes authenticated account data',async()=>{
  const route=auth.stack.find(x=>x.route?.path==='/analytics'&&x.route.methods.delete).route;
  const handler=route.stack.at(-1).handle;
  const oldUpdate=User.updateOne,oldDelete=AccountAnalytics.deleteMany;
  const calls=[];
  const res={statusCode:200,status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};
  try{
    User.updateOne=async(q,v)=>calls.push(['update',q,v]);
    AccountAnalytics.deleteMany=async q=>calls.push(['delete',q]);
    const req={user:{_id:'owner'},body:{userId:'other'}};
    await handler(req,res,e=>{throw e;});assert.equal(res.statusCode,400);assert.equal(calls.length,0);
    req.body.confirmation='RADERA MIN STATISTIK';await handler(req,res,e=>{throw e;});
    assert.equal(calls[0][1]._id,'owner');assert.equal(calls[0][2].$set.personalAnalytics,false);assert.deepEqual(calls[1],['delete',{userId:'owner'}]);
  }finally{User.updateOne=oldUpdate;AccountAnalytics.deleteMany=oldDelete;}
});
test('registration sets explicit low privileges and bootstrap cannot select a public account',()=>{
  const source=read('routes/auth.js'),seed=read('config/seed.js');
  assert.match(source,/role:'custom',permissions:\{\},selfRegistered:true,personalAnalytics:false/);
  assert.match(seed,/selfRegistered: \{ \$ne: true \}/);
  assert.doesNotMatch(seed,/User\.findOne\(\)\.sort/);
});
test('all account scripts parse and built public assets include account pages',()=>{
  for(const name of ['js/login.js','js/profile.js','js/app.js','admin/admin.js','routes/auth.js','routes/admin.js','routes/public.js','models/Session.js','models/AccountAnalytics.js','utils/accounts.js'])assert.doesNotThrow(()=>new vm.Script(read(name),{filename:name}));
  assert.match(read('profil.html'),/id="stats-delete"/);assert.match(read('login.html'),/id="register-form"/);
});
test('personal analytics bypasses anonymous aggregates and requires explicit opt-in',()=>{
  const code=read('routes/public.js');
  const start=code.indexOf('const account = await getUser(req)'),end=code.indexOf('const visitorHash',start);
  assert.ok(start>0&&end>start);const section=code.slice(start,end);
  assert.match(section,/account.personalAnalytics === true/);assert.match(section,/AccountAnalytics.updateOne/);assert.match(section,/return res.status\(204\).end\(\)/);
  assert.match(read('js/profile.js'),/RADERA MIN STATISTIK/);
});
