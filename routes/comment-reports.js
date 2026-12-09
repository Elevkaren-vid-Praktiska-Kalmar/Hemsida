const router=require('express').Router();
const rateLimit=require('express-rate-limit');
const {requireAuth}=require('../middleware/auth');
const {h}=require('../utils');
const Report=require('../models/CommentReport'),News=require('../models/Comment'),Reply=require('../models/ConfessionComment'),Post=require('../models/Post'),Confession=require('../models/Confession');
const {validId}=require('../utils/confession-comments');
router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Otillåten begäran.'});next();});
router.post('/',requireAuth,rateLimit({windowMs:60000,limit:8,standardHeaders:true,legacyHeaders:false}),h(async(req,res)=>{
 const {type,commentId,reason}=req.body||{};
 if(!req.is('application/json')||!['news','confession'].includes(type)||!validId(commentId)||typeof reason!=='string'||reason.trim().length<5||reason.trim().length>500)return res.status(400).json({error:'Skriv en anledning på 5–500 tecken.'});
 const Model=type==='news'?News:Reply,Parent=type==='news'?Post:Confession;
 const row=await Model.findOne({_id:commentId,hidden:false}).lean();
 if(!row||!await Parent.exists({_id:type==='news'?row.postId:row.confessionId,status:'published',publishedAt:{$lte:new Date()}}))return res.status(404).json({error:'Kommentaren är inte tillgänglig.'});
 if(String(row.userId)===String(req.user._id))return res.status(400).json({error:'Du kan inte rapportera din egen kommentar.'});
 await Report.init();
 try{await Report.create({type,commentId,reporterId:req.user._id,reason:reason.trim(),expiresAt:new Date(Date.now()+90*86400000)});}
 catch(e){if(e.code===11000)return res.status(409).json({error:'Du har redan rapporterat kommentaren.'});throw e;}
 res.status(201).json({ok:true});
}));
module.exports=router;
