'use strict';
// A single temporary vote on an existing public item, removed in finally.
// No new post/comment/confession is created and no other votes are modified.
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const base=process.argv[2]||'https://praktiskaelevkaren.se';
async function request(path,method='GET',body){
 const res=await fetch(base+path,{method,headers:{Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});
 const raw=(await res.text()).replace(/^\uFEFF/,'').trim();let data;
 try{data=JSON.parse(raw);}catch{throw Error(method+' '+path+' returned non-JSON, HTTP '+res.status);}
 if(!res.ok)throw Error(method+' '+path+' HTTP '+res.status+': '+String(data.error||'').slice(0,200));
 return data;
}
(async()=>{
 const news=await request('/api/posts?limit=1');
 const conf=await request('/api/confessions');
 const candidates=[];
 if(news.posts?.[0]?._id){
  candidates.push({type:'post',id:news.posts[0]._id});
  const comments=await request('/api/posts/'+encodeURIComponent(news.posts[0].slug)+'/comments');
  if(comments.comments?.[0]?.id)candidates.push({type:'comment',id:comments.comments[0].id});
 }
 if(conf.items?.[0]?.id)candidates.push({type:'confession',id:conf.items[0].id});
 if(!candidates.length){console.log('No public content available for a reversible vote test.');return;}
 for(const item of candidates){
  const token=crypto.randomBytes(16).toString('hex'),key=item.type+':'+item.id,path='/api/reactions/vote/'+item.type+'/'+item.id;
  const read=async own=>(await request('/api/reactions/read','POST',{items:[{...item,...(own?{token}:{})}]})).items[key];
  const before=await read(true);assert.ok(before,'Public content must be readable');assert.equal(before.mine,null);
  try{
   const added=await request(path,'PUT',{token,emoji:'❤️'});assert.equal(added.mine,'❤️','Vote write response must confirm the new choice');assert.ok(added.counts['❤️']>=1);
   const fresh=await read(true);assert.equal(fresh.mine,'❤️','Vote must persist in database after a separate read');assert.ok(fresh.counts['❤️']>=1);
   const anonymous=await read(false);assert.equal(anonymous.mine,null);assert.ok(anonymous.counts['❤️']>=1);
   const changed=await request(path,'PUT',{token,emoji:'👍'});assert.equal(changed.mine,'👍','Changed vote response must confirm the new choice');
   assert.equal((await read(true)).mine,'👍','Changed vote must persist');
   console.log('Verified persistent anonymous '+item.type+' vote and independent reader.');
  }finally{
   const removed=await request(path,'PUT',{token,emoji:null});assert.equal(removed.mine,null);assert.equal((await read(true)).mine,null);console.log('Temporary '+item.type+' vote removed.');
  }
 }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
