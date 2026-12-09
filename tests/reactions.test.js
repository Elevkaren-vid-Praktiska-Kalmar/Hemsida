const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {EMOJIS,validTarget,validToken,voterKey,summarize}=require('../utils/reactions');
const Post=require('../models/Post'),Comment=require('../models/Comment'),Confession=require('../models/Confession');
const router=require('../routes/reactions');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const id='507f1f77bcf86cd799439011',other='507f1f77bcf86cd799439012',token='a'.repeat(32),token2='b'.repeat(32);
const handler=(method,p)=>router.stack.find(x=>x.route?.path===p&&x.route.methods[method]).route.stack.at(-1).handle;
const response=()=>({statusCode:200,status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;},set(){return this;}});
const next=e=>{throw e;};
test('per-content tokens do not become cross-content identifiers and only counts are returned',()=>{
 for(const emoji of ['❤️','👍','👎','🎉','😂','😭','🤬','😱','🔥','👏'])assert.ok(EMOJIS.includes(emoji));
 assert.equal(validTarget('post',id),true);assert.equal(validTarget('user',id),false);assert.equal(validTarget('post',{$ne:null}),false);assert.equal(validToken(token),true);assert.equal(validToken('invalid'),false);
 const a=voterKey('post',id,token),b=voterKey('post',id,token2);
 assert.notEqual(a,voterKey('post',other,token));assert.notEqual(a,voterKey('comment',id,token));
 const s=summarize('post',id,{[a]:'❤️',[b]:'😂',bad:'unknown'},token);
 assert.equal(s.total,2);assert.equal(s.counts['❤️'],1);assert.equal(s.mine,'❤️');assert.equal(summarize('post',id,{[a]:'❤️'},null).mine,null);
 assert.doesNotMatch(JSON.stringify(s),new RegExp(a+'|'+token));
 for(const M of [Post,Comment,Confession])assert.equal(M.schema.path('reactionVotes').options.select,false);
});
test('vote is atomic per target/token, idempotent and can change or remove choice without login',async()=>{
 const old=Post.findOneAndUpdate,oldExists=Post.exists,votes={},calls=[];
 try{Post.findOneAndUpdate=(q,u,o)=>{calls.push({q,u,o});for(const [k,v] of Object.entries(u.$set||{}))votes[k.split('.')[1]]=v;for(const k of Object.keys(u.$unset||{}))delete votes[k.split('.')[1]];return {select(){return this;},lean:async()=>({_id:id,reactionVotes:{...votes}})};};Post.exists=async()=>true;
 const call=async(emoji,t=token)=>{const res=response();await handler('put','/vote/:type/:id')({params:{type:'post',id},body:{emoji,token:t}},res,next);return res;};
 let res=await call('❤️');assert.equal(res.body.total,1);assert.equal(res.body.mine,'❤️');assert.equal(calls[0].q.status,'published');assert.equal(calls[0].o.timestamps,false);assert.ok(calls[0].q.$or);
 res=await call('❤️');assert.equal(res.body.total,1);res=await call('👍');assert.equal(res.body.counts['❤️'],0);assert.equal(res.body.counts['👍'],1);
 res=await call('😂',token2);assert.equal(res.body.total,2);res=await call(null);assert.equal(res.body.total,1);assert.equal(res.body.mine,null);
 res=await call('🧨');assert.equal(res.statusCode,400);res=await call('❤️','x');assert.equal(res.statusCode,400);
 }finally{Post.findOneAndUpdate=old;Post.exists=oldExists;}
});
test('read excludes pending confessions, hidden comments and comments of unpublished articles',async()=>{
 const old={post:Post.find,comment:Comment.find,confession:Confession.find},queries=[];
 const chain=rows=>({select(){return this;},lean:async()=>rows});
 try{
 Post.find=q=>{queries.push(['post',q]);return chain([]);};
 Comment.find=q=>{queries.push(['comment',q]);return chain([{_id:id,postId:other,reactionVotes:{}}]);};
 Confession.find=q=>{queries.push(['confession',q]);return chain([]);};
 const res=response();await handler('post','/read')({body:{items:[{type:'post',id:other},{type:'comment',id},{type:'confession',id}]}},res,next);
 assert.deepEqual(res.body,{items:{}});assert.equal(queries.find(x=>x[0]==='comment')[1].hidden,false);assert.equal(queries.find(x=>x[0]==='confession')[1].status,'published');for(const q of queries.filter(x=>x[0]==='post'))assert.equal(q[1].status,'published');
 const invalid=response();await handler('post','/read')({body:{items:[{type:'post',id:{$ne:null}}]}},invalid,next);assert.equal(invalid.statusCode,400);
 }finally{Post.find=old.post;Comment.find=old.comment;Confession.find=old.confession;}
});
test('a comment on an unpublished article cannot be voted on',async()=>{
 const find=Comment.findOne,exists=Post.exists;
 try{Comment.findOne=()=>({select(){return this;},lean:async()=>({postId:other})});Post.exists=async()=>null;
 const res=response();await handler('put','/vote/:type/:id')({params:{type:'comment',id},body:{emoji:'❤️',token}},res,next);assert.equal(res.statusCode,404);
 }finally{Comment.findOne=find;Post.exists=exists;}
});
test('all public surfaces load shared reaction controls and every admin section uses an SVG',()=>{
 for(const p of ['js/reactions.js','js/app.js','js/comments.js','js/confessions.js','routes/reactions.js','utils/reactions.js'])assert.doesNotThrow(()=>new vm.Script(read(p),{filename:p}));
 for(const p of ['index.html','nyheter.html','nyhet.html','confessions.html'])assert.match(read(p),/src="\/js\/reactions\.js/);
 assert.match(read('js/app.js'),/data-reaction-type="post"/);assert.match(read('js/comments.js'),/reactionType='comment'/);assert.match(read('js/confessions.js'),/reactionType='confession'/);
 const nav=read('admin/index.html');const links=[...nav.matchAll(/data-nav="[^"]+" data-permission="[^"]+">([^]*?)<span>/g)];assert.equal(links.length,13);for(const l of links)assert.match(l[1],/^<svg class="admin-nav-icon"/);
 assert.match(read('js/reactions.js'),/credentials:'omit'/);assert.match(read('worker.mjs'),/acceptWebSocket\(server,\['reactions'\]\)/);assert.match(read('worker.mjs'),/getWebSockets\('reactions'\)/);assert.match(read('css/style.css'),/prefers-reduced-motion:reduce/);
});

test('Mongoose includes the private vote map explicitly in read and write projections',()=>{for(const Model of [Post,Comment,Confession]){for(const q of [Model.find({_id:id}).select({_id:1,postId:1,reactionVotes:1}),Model.findOneAndUpdate({_id:id},{$set:{['reactionVotes.'+voterKey('post',id,token)]:'❤️'}},{new:true}).select({_id:1,reactionVotes:1})]){q._applyPaths();assert.equal(q.projection().reactionVotes,1);q.cast(Model);}}});
