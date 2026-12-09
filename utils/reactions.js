'use strict';
const crypto=require('node:crypto');
const EMOJIS=Object.freeze(['❤️','👍','👎','🎉','😂','😭','🤬','😱','🔥','👏']);
const TYPES=Object.freeze(['post','comment','confession','confession-comment']);
const validId=id=>typeof id==='string'&&/^[a-f0-9]{24}$/.test(id);
const validToken=t=>typeof t==='string'&&/^[a-f0-9]{32}$/.test(t);
const validTarget=(type,id)=>TYPES.includes(type)&&validId(id);
const keyFor=(type,id)=>type+':'+id;
// Independent random token per target, not a site-wide ID. Never store the raw token.
const voterKey=(type,id,token)=>crypto.createHash('sha256').update(keyFor(type,id)+':'+token).digest('hex');
function summarize(type,id,votes,token){
 const entries=votes instanceof Map?Object.fromEntries(votes):votes||{};
 const counts=Object.fromEntries(EMOJIS.map(e=>[e,0]));
 for(const v of Object.values(entries))if(EMOJIS.includes(v))counts[v]++;
 const own=validToken(token)?entries[voterKey(type,id,token)]:null;
 return {key:keyFor(type,id),counts,mine:EMOJIS.includes(own)?own:null,total:Object.values(counts).reduce((a,b)=>a+b,0)};
}
module.exports={EMOJIS,TYPES,validId,validToken,validTarget,keyFor,voterKey,summarize};
