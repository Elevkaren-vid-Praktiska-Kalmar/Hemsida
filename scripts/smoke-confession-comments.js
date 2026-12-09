const assert=require('node:assert/strict');
const base=process.argv[2];(async()=>{const feed=await fetch(base+'/api/confessions').then(r=>r.json());const item=feed.items?.[0];if(!item){console.log('No published confession available for comment feed check.');return;}
const url=base+'/api/confessions/'+item.id+'/comments';
const r=await fetch(url);assert.equal(r.status,200);const data=await r.json();assert.ok(Array.isArray(data.comments));assert.equal(data.signedIn,false);assert.equal(data.canReply,false);assert.equal(data.ownComment,null);for(const c of data.comments){assert.equal(c.hidden,false);assert.equal(c.author.email,undefined);}
const denied=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({body:'CI denied test',publicConfirmed:true})});assert.equal(denied.status,401);console.log('Confession comments public read and sign-in requirement verified.');})().catch(e=>{console.error(e.message);process.exitCode=1;});
