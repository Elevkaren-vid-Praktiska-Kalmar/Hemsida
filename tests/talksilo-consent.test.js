const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','js/app.js'),'utf8');
function harness(consent,page='board'){
 const cookies=new Map(consent===undefined?[]:[['site_consent',consent]]),scripts=[],events={},docEvents={};let reloads=0,interval;
 const document={body:{dataset:{page},appendChild(s){scripts.push(s);}},hidden:false,
  get cookie(){return [...cookies].map(([k,v])=>k+'='+v).join('; ');},
  set cookie(value){const [pair,...opts]=value.split(';'),i=pair.indexOf('='),key=pair.slice(0,i);if(opts.some(x=>x.trim()==='Max-Age=0'))cookies.delete(key);else cookies.set(key,pair.slice(i+1));},
  createElement:()=>({dataset:{}}),querySelector:()=>scripts[0]||null,
  querySelectorAll:()=>scripts.map(s=>({remove(){const i=scripts.indexOf(s);if(i>=0)scripts.splice(i,1);}})),
  addEventListener:(name,fn)=>{docEvents[name]=fn;}
 };
 const code=source.slice(source.indexOf('  function cookie('),source.indexOf('  function sendAnalytics('));
 const ctx={document,location:{protocol:'https:',reload(){reloads++;}},addEventListener:(n,fn)=>{events[n]=fn;},setInterval:fn=>{interval=fn;}};
 const api=vm.runInNewContext('let analyticsActive=true;'+code+';({loadTalkSilo,unloadTalkSilo,cookie})',ctx);
 return {api,cookies,scripts,events,docEvents,get reloads(){return reloads;},tick:()=>interval?.()};
}
test('TalkSilo fails closed on a fresh page or reload unless explicit all consent exists',()=>{
 for(const consent of [undefined,'essential','rejected','reject','ALL','invalid','%E0%A4%A']){
  const h=harness(consent);h.api.loadTalkSilo();assert.equal(h.scripts.length,0,String(consent));
 }
 const h=harness('all');h.api.loadTalkSilo();h.api.loadTalkSilo();assert.equal(h.scripts.length,1);assert.equal(h.scripts[0].src,'https://talksilo.com/widget.js');
 assert.equal(h.scripts[0].dataset.talksiloConsent,'true');
});
test('Confessions never loads chat, including with all consent',()=>{const h=harness('all','confessions');h.api.loadTalkSilo();assert.equal(h.scripts.length,0);});
test('revocation removes widget and reloads at most once to terminate third-party code',()=>{
 const h=harness('all');h.api.loadTalkSilo();h.cookies.set('site_consent','essential');h.api.unloadTalkSilo();assert.equal(h.scripts.length,0);assert.equal(h.reloads,1);
 h.api.unloadTalkSilo();h.api.loadTalkSilo();assert.equal(h.reloads,1);assert.equal(h.scripts.length,0);
 const fresh=harness('essential');fresh.api.unloadTalkSilo();assert.equal(fresh.reloads,0);
});
test('revocation in another tab or restored page stops already running chat',()=>{
 for(const action of ['focus','pageshow','visibilitychange','tick']){
  const h=harness('all');h.api.loadTalkSilo();h.cookies.set('site_analytics_id','test');h.cookies.delete('site_consent');
  if(action==='tick')h.tick();else if(action==='visibilitychange')h.docEvents[action]();else h.events[action]();
  assert.equal(h.reloads,1,action);assert.equal(h.scripts.length,0);assert.equal(h.cookies.has('site_analytics_id'),false);
 }
});
test('initial load and consent buttons use guarded loader, not a direct widget',()=>{
 const init=source.slice(source.indexOf('  function initCookieConsent('),source.indexOf('  function initSiteNotice('));
 assert.match(init,/if \(current === 'all'\) \{[\s\S]*?loadTalkSilo\(\)/);
 assert.match(init,/if \(choice === 'all' && cookie\('site_consent'\) === 'all'\) \{[\s\S]*?loadTalkSilo\(\)/);
 assert.match(init,/deleteCookie\('site_analytics_id'\);\s*unloadTalkSilo\(\)/);
});
