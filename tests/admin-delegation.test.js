const test=require('node:test');
const assert=require('node:assert/strict');
const {canManageAccount,mayGrant}=require('../utils/admin-delegation');
const {hasPermission}=require('../middleware/auth');
const admin=require('../routes/admin');
const actor=(id,permissions)=>({_id:id,role:'custom',permissions});
test('separate create and manage rights, no escalation or takeover',()=>{
 const creator=actor('creator',{admin_create:true,posts:true});
 const manager=actor('manager',{admin_manage:true,posts:true});
 const editor=actor('editor',{posts:true});
 const stronger=actor('stronger',{posts:true,settings:true});
 assert.equal(mayGrant(creator,{posts:true,admin_create:true}),true);
 assert.equal(mayGrant(creator,{settings:true}),false);
 assert.equal(mayGrant(creator,{posts:'true'}),false);
 assert.equal(mayGrant(creator,{role:true}),false);
 assert.equal(canManageAccount(creator,editor),false);
 assert.equal(canManageAccount(manager,editor),true);
 assert.equal(canManageAccount(manager,stronger),false);
 assert.equal(canManageAccount(manager,manager),false);
 assert.equal(canManageAccount(manager,{_id:'root',role:'superadmin'}),false);
 assert.equal(canManageAccount(manager,{_id:'student',selfRegistered:true}),false);
 assert.equal(canManageAccount(actor('u',{users:true}),{_id:'student',selfRegistered:true}),true);
 assert.equal(hasPermission({...creator,selfRegistered:true},'admin_create'),false);
});
test('create route requires independent permission',()=>{
 const layer=admin.stack.find(x=>x.route?.path==='/users'&&x.route.methods.post).route.stack[0].handle;
 for(const [permissions,expected] of [[{users:true},false],[{admin_manage:true},false],[{admin_create:true},true]]){
 let allowed=false;const res={status(){return this},json(){return this}};
 layer({user:actor('a',permissions)},res,()=>allowed=true);assert.equal(allowed,expected);
 }
});
