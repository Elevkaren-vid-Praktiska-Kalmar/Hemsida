const router=require('express').Router();
const rateLimit=require('express-rate-limit');
const {Types}=require('mongoose');
const oid=id=>new Types.ObjectId(id);
const Post=require('../models/Post'),Comment=require('../models/Comment'),Confession=require('../models/Confession');
const {h}=require('../utils');
const {EMOJIS,TYPES,validToken,validTarget,keyFor,voterKey,summarize}=require('../utils/reactions');
const Reply=require('../models/ConfessionComment');
const MODELS={post:Post,comment:Comment,confession:Confession,'confession-comment':Reply};
const MAX_VOTERS=5000;
const published=()=>({status:'published',publishedAt:{$lte:new Date()}});
const visibility=type=>(type==='comment'||type==='confession-comment')?{hidden:false}:published();
const notFound=res=>res.status(404).json({error:'Innehållet är inte längre tillgängligt.'});
router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD'].includes(req.method)&&(!req.is('application/json')||req.get('sec-fetch-site')==='cross-site'))return res.status(400).json({error:'Ogiltig begäran.'});next();});
router.get('/',(req,res)=>res.json({ok:true,emojis:EMOJIS}));
const readLimiter=rateLimit({windowMs:60000,limit:600,standardHeaders:true,legacyHeaders:false,message:{error:'För många uppdateringar. Försök igen senare.'}});
const voteLimiter=rateLimit({windowMs:60000,limit:120,standardHeaders:true,legacyHeaders:false,message:{error:'För många reaktioner. Försök igen om en stund.'}});
router.post('/read',readLimiter,h(async(req,res)=>{
 const items=req.body?.items;
 if(!Array.isArray(items)||items.length>40||items.some(x=>!x||!validTarget(x.type,x.id)||(x.token!=null&&!validToken(x.token))))return res.status(400).json({error:'Ogiltigt urval.'});
 const byKey=new Map(items.map(x=>[keyFor(x.type,x.id),x]));
 const result={};
 for(const type of TYPES){
  const wanted=[...byKey.values()].filter(x=>x.type===type);if(!wanted.length)continue;
  const cursor=await MODELS[type].collection.find({_id:{$in:wanted.map(x=>oid(x.id))},...visibility(type)},{projection:{_id:1,postId:1,confessionId:1,reactionVotes:1}});
  const rows=await cursor.toArray();
  let parents=null;
  const parentField=type==='comment'?'postId':type==='confession-comment'?'confessionId':null;
  if(parentField){
   const ids=[...new Set(rows.map(r=>String(r[parentField])))];
   parents=new Set((await (type==='comment'?Post:Confession).find({_id:{$in:ids},...published()}).select('_id').lean()).map(p=>String(p._id)));
  }
  for(const row of rows){
   if(parents&&!parents.has(String(row[parentField])))continue;
   const id=String(row._id),key=keyFor(type,id);
   result[key]=summarize(type,id,row.reactionVotes,byKey.get(key)?.token);
  }
 }
 res.json({items:result});
}));
router.put('/vote/:type/:id',voteLimiter,h(async(req,res)=>{
 const {type,id}=req.params,{token,emoji}=req.body||{};
 if(!validTarget(type,id)||!validToken(token)||!(emoji===null||(type==='confession-comment'?emoji==='❤️':EMOJIS.includes(emoji))))return res.status(400).json({error:'Ogiltig reaktion.'});
 const Model=MODELS[type],filter={_id:oid(id),...visibility(type)};
 if(type==='comment'||type==='confession-comment'){
  const field=type==='comment'?'postId':'confessionId';
  const comment=await Model.findOne(filter).select(field).lean();
  if(!comment||!await (type==='comment'?Post:Confession).exists({_id:comment[field],...published()}))return notFound(res);
 }
 const path='reactionVotes.'+voterKey(type,id,token);
 // Bounded per-target storage. Existing voters may always change/remove their vote.
 if(emoji!==null)filter.$or=[{[path]:{$exists:true}},{$expr:{$lt:[{$size:{$objectToArray:{$ifNull:['$reactionVotes',{}]}}},MAX_VOTERS]}}];
 const update=emoji===null?{$unset:{[path]:1}}:{$set:{[path]:emoji}};
 // Use the native collection for validated, hashed map keys. This avoids
 // Mongoose's map casting/projection layer while preserving existing votes.
 const written=await Model.collection.updateOne(filter,update);
 if(!written.matchedCount){if(emoji!==null&&await Model.exists({_id:id,...visibility(type)}))return res.status(409).json({error:'Inlägget har nått gränsen för reaktioner.'});return notFound(res);}
 const row=await Model.collection.findOne({_id:oid(id),...visibility(type)},{projection:{_id:1,reactionVotes:1}});
 if(!row)return notFound(res);
 const result=summarize(type,id,row.reactionVotes,token);
 if(result.mine!==emoji)return res.status(409).json({error:'Reaktionen kunde inte bekräftas. Försök igen.'});
 res.json(result);
}));
module.exports=router;
