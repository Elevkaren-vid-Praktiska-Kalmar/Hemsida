const test=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const cookieParser=require('cookie-parser');
const bcrypt=require('bcryptjs');
const User=require('../models/User');
const Session=require('../models/Session');
const auth=require('../routes/auth');
const admin=require('../routes/admin');
const {isAdmin,isProtectedAccount,canManage}=require('../utils/accounts');
const {hasPermission}=require('../middleware/auth');
const {readAccountResponse}=require('../js/account-api');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
test('public account flags never grant administrator access, root cannot be managed',()=>{
  const root={_id:'root',role:'superadmin',permissions:{}};
  const publicUser={_id:'student',role:'custom',selfRegistered:true,permissions:{users:true}};
  assert.equal(isAdmin(publicUser),false);assert.equal(hasPermission(publicUser,'users'),false);
  assert.equal(isProtectedAccount(root),true);assert.equal(canManage(root,root),false);
  assert.equal(canManage(root,publicUser),true);
});
test('HTTP signup, login, signed session cookie, profile and admin rejection',async()=>{
  const original={findOne:User.findOne,findById:User.findById,exists:User.exists,create:User.create,sessionCreate:Session.create,sessionFind:Session.findOne,sessionDelete:Session.deleteOne};
  const oldSecret=process.env.JWT_SECRET,oldAdmin=process.env.ADMIN_EMAIL,oldSecure=process.env.COOKIE_SECURE;
  process.env.JWT_SECRET='integration-test-secret-not-production';
  process.env.ADMIN_EMAIL='protected@example.invalid';process.env.COOKIE_SECURE='true';
  const userId='507f1f77bcf86cd799439011';
  const root={_id:'507f1f77bcf86cd799439012',email:process.env.ADMIN_EMAIL,role:'superadmin',passwordHash:await bcrypt.hash('test-root-password',4)};
  let user;const sessions=new Map();
  User.findOne=async({email})=>email===root.email?root:user?.email===email?user:null;
  User.exists=async({email})=>email===root.email||user?.email===email;
  User.create=async data=>user={...data,_id:userId,authVersion:0};
  User.findById=id=>({select:async()=>id===userId&&user?{...user,passwordHash:undefined}:null});
  Session.create=async d=>{const row={...d,_id:'session-'+d.sid};sessions.set(d.sid,row);return row;};
  Session.findOne=async q=>{const row=sessions.get(q.sid);return row&&String(row.userId)===q.userId?row:null;};
  Session.deleteOne=async q=>{for(const [sid,row] of sessions)if(row._id===q._id)sessions.delete(sid);};
  const app=express();app.use(express.json(),cookieParser());app.use('/api/auth',auth);app.use('/api/admin',admin);
  app.use((err,req,res,next)=>res.status(500).json({error:err.message}));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const post=(route,body,cookie)=>fetch(url+route,{method:'POST',headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)});
  const data={firstName:'Test',lastName:'Elev',email:'student@example.invalid',phone:'0701234567',schoolClass:'EE26',password:'test-student-password',acceptTerms:true,role:'superadmin',permissions:{users:true}};
  try{
    const reserved=await post('/api/auth/register',{...data,email:root.email});assert.equal(reserved.status,409);assert.equal((await reserved.json()).error,'Något gick fel.');
    const signup=await post('/api/auth/register',data);assert.equal(signup.status,200);const signed=await signup.json();assert.equal(signed.user.isAdmin,false);assert.equal(signed.user.passwordHash,undefined);
    let cookie=signup.headers.get('set-cookie');assert.match(cookie,/HttpOnly/i);assert.match(cookie,/Secure/i);assert.match(cookie,/SameSite=Strict/i);cookie=cookie.split(';')[0];
    const me=await fetch(url+'/api/auth/me',{headers:{Cookie:cookie}});assert.equal(me.status,200);assert.equal((await me.json()).schoolClass,'EE26');
    const denied=await fetch(url+'/api/admin/users',{headers:{Cookie:cookie}});assert.equal(denied.status,403);
    const logout=await post('/api/auth/logout',{},cookie);assert.equal(logout.status,200);assert.equal((await fetch(url+'/api/auth/me',{headers:{Cookie:cookie}})).status,401);
    const login=await post('/api/auth/login',{email:data.email,password:data.password});assert.equal(login.status,200);assert.equal((await login.json()).user.isAdmin,false);
    cookie=login.headers.get('set-cookie').split(';')[0];assert.equal((await fetch(url+'/api/auth/me',{headers:{Cookie:cookie}})).status,200);
    const failures=[];for(const email of [root.email,data.email,'missing@example.invalid']){const res=await post('/api/auth/login',{email,password:'wrong-password'});assert.equal(res.status,401);failures.push((await res.json()).error);}
    assert.deepEqual(failures,Array(3).fill('E-postadress eller lösenord är felaktigt.'));
  }finally{await new Promise(resolve=>server.close(resolve));User.findOne=original.findOne;User.findById=original.findById;User.exists=original.exists;User.create=original.create;Session.create=original.sessionCreate;Session.findOne=original.sessionFind;Session.deleteOne=original.sessionDelete;for(const [k,v] of [['JWT_SECRET',oldSecret],['ADMIN_EMAIL',oldAdmin],['COOKIE_SECURE',oldSecure]])if(v===undefined)delete process.env[k];else process.env[k]=v;}
});
test('client parser handles BOM, reports non-JSON, preserves auth errors',async()=>{
  assert.deepEqual(await readAccountResponse({ok:true,status:200,text:async()=> '\uFEFF {"ok":true} '}),{ok:true});
  await assert.rejects(readAccountResponse({ok:false,status:401,text:async()=>'{"error":"Fel uppgifter"}'}),e=>e.status===401&&e.message==='Fel uppgifter');
  await assert.rejects(readAccountResponse({ok:false,status:502,text:async()=>'<html>error</html>'}),/HTTP 502/);
});
test('both account tabs render and search actually iterates a list',async()=>{
  const code=fs.readFileSync(path.join(__dirname,'../admin/admin.js'),'utf8');
  const start=code.indexOf('  routes.users = async (arg) => {'),end=code.indexOf('  routes.analytics =',start);
  const routes={},view={innerHTML:'',onclick:null},nodes=new Map(),row={dataset:{id:'u'},hidden:false};
  const $=selector=>{if(!view.innerHTML.includes('id="'+selector.slice(1)+'"'))return null;if(!nodes.has(selector))nodes.set(selector,{});return nodes.get(selector);};
  const ctx={routes,view,$,$$:()=>[row],me:{role:'superadmin',id:'root'},api:async url=>{assert.match(url,/kind=(user|admin)/);return [{_id:'u',name:'Eva Test',email:'eva@example.invalid',schoolClass:'EE26'}];},esc:v=>String(v??''),fmt:()=>'',permissionBadges:()=>'',hasPermission:()=>true};
  vm.runInNewContext(code.slice(start,end),ctx);
  await routes.users('user');assert.ok(view.innerHTML.includes('Vanliga användare'));assert.ok(!view.innerHTML.includes('id="add"'));nodes.get('#user-search').oninput({target:{value:'EE26'}});assert.equal(row.hidden,false);nodes.get('#user-search').oninput({target:{value:'notfound'}});assert.equal(row.hidden,true);
  await routes.users('admin');assert.ok(view.innerHTML.includes('Skapa administratör'));assert.equal(typeof nodes.get('#add').onclick,'function');
});
