const router=require('express').Router();
const rateLimit=require('express-rate-limit');
const {Types}=require('mongoose');
const Confession=require('../models/Confession'),Comment=require('../models/ConfessionComment'),User=require('../models/User');
const {getUser,requireAuth}=require('../middleware/auth');
const {h}=require('../utils');
const {validId,cleanBody,serializeComments,rankReplies,replyPreviews}=require('../utils/confession-comments');
const published=id=>({_id:id,status:'published',publishedAt:{$lte:new Date()}});
const missing=res=>res.status(404).json({error:'Inlägget eller kommentaren hittades inte.'});
const limiter=rateLimit({windowMs:60000,limit:12,standardHeaders:true,legacyHeaders:false,message:{error:'För många kommentarer. Försök igen om en stund.'}});
router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD'].includes(req.method)&&req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Otillåten begäran.'});next();});
router.get('/:id/comments',h(async(req,res)=>{
 const id=req.params.id;if(!validId(id))return missing(res);
 const [exists,account]=await Promise.all([Confession.exists(published(id)),getUser(req)]);
 if(!exists)return missing(res);
 const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
 const oid=new Types.ObjectId(id);
 if(req.query.preview==='1'){
  const preview=(await replyPreviews([oid],account))[id.toLowerCase()];
  return res.json({...preview,comments:[],hasMore:false});
 }
 // One indexed match and sort, one aggregation, one author lookup.
 const [group,own]=await Promise.all([
  Comment.aggregate([{$match:{confessionId:oid,hidden:false}},...rankReplies,{$facet:{
   top:[{$limit:1}],rows:[...(account?[{$match:{userId:{$ne:account._id}}}]:[]),{$skip:(page-1)*25},{$limit:26}],total:[{$count:'n'}]
  }}]),
  account?Comment.findOne({confessionId:id,userId:account._id}).lean():null
 ]);
 const data=group[0]||{top:[],rows:[],total:[]},rows=data.rows.slice(0,25),top=data.top[0],total=data.total[0]?.n||0;
 const serialized=await serializeComments([...rows,...(own?[own]:[]),...(top?[top]:[])],account);
 const byId=new Map(serialized.map(c=>[c.id,c]));
 const comments=rows.map(c=>byId.get(String(c._id))).filter(Boolean),ownComment=own?byId.get(String(own._id))||null:null,topComment=top?byId.get(String(top._id))||null:null;
 res.json({comments,ownComment,topComment,total,hasMore:data.rows.length>25,canReply:!!account&&!own,signedIn:!!account});
}));
router.post('/:id/comments',requireAuth,limiter,h(async(req,res)=>{
 if(require('../utils/moderation-state').blockComment(req.user,res))return;
 const id=req.params.id,body=cleanBody(req.body?.body);
 if(!req.is('application/json')||!body||req.body.publicConfirmed!==true)return res.status(400).json({error:'Skriv en kommentar och bekräfta att dina profiluppgifter visas offentligt.'});
 if(!validId(id)||!await Confession.exists(published(id)))return missing(res);
 // Wait for the database's unique index before accepting any writes.
 await Comment.init();
 let row;
 try{row=await Comment.create({confessionId:id,userId:req.user._id,body});}
 catch(e){if(e.code===11000)return res.status(409).json({error:'Du har redan kommenterat den här confessionen.'});throw e;}
 // Do not retain orphaned replies if a parent/account was removed during creation.
 if(!await Confession.exists(published(id))||!await User.exists({_id:req.user._id})){await Comment.deleteOne({_id:row._id});return missing(res);}
 res.status(201).json({id:String(row._id)});
}));
router.delete('/:id/comments/:commentId',requireAuth,h(async(req,res)=>{
 if(!validId(req.params.id)||!validId(req.params.commentId))return missing(res);
 const row=await Comment.findOneAndDelete({_id:req.params.commentId,confessionId:req.params.id,userId:req.user._id});
 if(!row)return missing(res);res.json({ok:true});
}));
module.exports=router;
