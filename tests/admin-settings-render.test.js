const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../admin/admin.js'),'utf8');
test('membership and settings render with their own data and bind their controls',async()=>{
  for(const name of ['membership','settings']){
    const start=source.indexOf('  routes.'+name+' = async () => {');
    const end=source.indexOf('  };',start);
    // Extract the entire route by its next top-level route marker.
    const next=source.indexOf('  routes.',start+5);
    const code=source.slice(start,next);
    const view={innerHTML:'',onclick:null};
    const nodes=new Map();
    const routes={};
    const $=(selector)=>{if(selector.startsWith('#')&&!view.innerHTML.includes('id="'+selector.slice(1)+'"'))return null;if(!nodes.has(selector))nodes.set(selector,{});return nodes.get(selector);};
    vm.runInNewContext(code,{routes,view,$,api:async()=>({websiteRegistrationEnabled:true,heroImages:[],noticePages:['home']}),esc:v=>String(v??''),modal:()=>{},toast:()=>{}});
    await routes[name]();
    if(name==='membership'){assert.ok(view.innerHTML.includes('membership-settings'));assert.ok(!view.innerHTML.includes('notice-preview'));}
    else{assert.ok(view.innerHTML.includes('notice-preview'));assert.equal(typeof nodes.get('#notice-preview').onclick,'function');}
  }
});
