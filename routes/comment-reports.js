const router=require('express').Router();
const rateLimit=require('express-rate-limit');
const {Types}=require('mongoose');
const {reportInput,retention}=require('../utils/report-inbox');
const {h}=require('../utils');
const Report=require('../models/CommentReport'),News=require('../models/Comment'),Reply=require('../models/ConfessionComment'),Post=require('../models/Post'),Confession=require('../models/Confession');
const {validId}=require('../utils/confession-comments');
router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Otillåten begäran.'});next();});
router.post('/',rateLimit({windowMs:15*60000,limit:5,standardHeaders:true,legacyHeaders:false,message:{error:'För många rapporter. Försök igen om en stund.'}}),h(async(req,res)=>{
 const {type,commentId}=req.body||{},input=reportInput(req.body);
 if(!req.is('application/json')||!['news','confession'].includes(type)||!validId(commentId)||!input)return res.status(400).json({error:'Ange ditt namn, välj e-post eller telefonnummer, fyll i en giltig kontaktuppgift och skriv en anledning på 5–500 tecken.'});
 const Model=type==='news'?News:Reply,Parent=type==='news'?Post:Confession;
 const row=await Model.findOne({_id:commentId,hidden:false}).lean();
 if(!row||!await Parent.exists({_id:type==='news'?row.postId:row.confessionId,status:'published',publishedAt:{$lte:new Date()}}))return res.status(404).json({error:'Kommentaren är inte tillgänglig.'});
 await Report.init();
 // Use the report's own ID in the legacy unique-index slot. This retains
 // the old index and old records without associating new reports with accounts.
 const id=new Types.ObjectId();
 await Report.create({_id:id,type,commentId,reporterId:id,...input,subjectUserId:row.userId,commentSnapshot:row.body,commentCreatedAt:row.createdAt,expiresAt:retention()});
 res.status(201).json({ok:true});
}));
module.exports=router;
