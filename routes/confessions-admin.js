const router=require('express').Router();
const Confession=require('../models/Confession');
const Comment=require('../models/ConfessionComment');
const {validId,serializeComments}=require('../utils/confession-comments');
const {requirePermission}=require('../middleware/auth');
const {h}=require('../utils');
const {setCommentVisibility}=require('../utils/account-moderation');
const {monthKey,validMonth,textInput,serialize}=require('../utils/confessions');
const missing=res=>res.status(404).json({error:'Texten hittades inte eller har redan behandlats.'});
router.use(requirePermission('confessions'));
router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD'].includes(req.method)&&req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Otillåten begäran.'});next();});
router.get('/',h(async(req,res)=>{
 const status=req.query.status==='published'?'published':'pending';
 const filter={status};if(status==='published'&&req.query.month){if(!validMonth(req.query.month))return res.status(400).json({error:'Ogiltig månad.'});filter.month=req.query.month;}
 const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
 const [rows,total,pending,published,months]=await Promise.all([Confession.find(filter).sort(status==='pending'?{createdAt:1,_id:1}:{publishedAt:-1,_id:-1}).skip((page-1)*25).limit(25).lean(),Confession.countDocuments(filter),Confession.countDocuments({status:'pending'}),Confession.countDocuments({status:'published'}),Confession.distinct('month',{status:'published'})]);
 res.json({items:rows.map(r=>serialize(r,true)),page,pages:Math.max(1,Math.ceil(total/25)),total,pending,published,months:months.filter(validMonth).sort().reverse()});
}));
router.patch('/:id',h(async(req,res)=>{
 if(!req.is('application/json'))return res.status(400).json({error:'Ogiltig begäran.'});
 const body=textInput(req.body?.body);
 if(!body||!['edit','approve'].includes(req.body?.action))return res.status(400).json({error:'Ogiltig text eller åtgärd.'});
 const approve=req.body.action==='approve';
 if(req.body.reviewed!==true)return res.status(400).json({error:'Bekräfta att texten granskats.'});
 const now=new Date();
 const row=await Confession.findOneAndUpdate({_id:req.params.id,status:approve?'pending':'published'},{$set:approve?{body,status:'published',publishedAt:now,month:monthKey(now)}:{body}},{new:true,runValidators:true});
 if(!row)return missing(res);res.json(serialize(row,true));
}));
router.delete('/:id',h(async(req,res)=>{
 // Rejection deletes only pending content; removal deletes only published content.
 const status=req.query.action==='reject'?'pending':req.query.action==='remove'?'published':null;
 if(!status)return res.status(400).json({error:'Ogiltig åtgärd.'});
 const row=await Confession.findOneAndDelete({_id:req.params.id,status});
 if(!row)return missing(res);if(status==='published')await Comment.deleteMany({confessionId:row._id});res.json({ok:true});
}));
router.get('/:id/comments',h(async(req,res)=>{
 if(!validId(req.params.id)||!await Confession.exists({_id:req.params.id,status:'published'}))return missing(res);
 const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1)),filter={confessionId:req.params.id};
 const [rows,total]=await Promise.all([Comment.find(filter).select('+moderationCaseId').sort({createdAt:-1,_id:-1}).skip((page-1)*25).limit(25).lean(),Comment.countDocuments(filter)]);
 res.json({items:await serializeComments(rows,null,true),page,pages:Math.max(1,Math.ceil(total/25)),total});
}));
router.patch('/:id/comments/:commentId',h(async(req,res)=>{
 if(!validId(req.params.id)||!validId(req.params.commentId)||!req.is('application/json')||typeof req.body?.hidden!=='boolean')return res.status(400).json({error:'Ogiltig åtgärd.'});
 if(!await Confession.exists({_id:req.params.id,status:'published'}))return missing(res);
 await setCommentVisibility(Comment,{_id:req.params.commentId,confessionId:req.params.id},req.user,req.body.hidden,req.body.reason,'confession');res.json({ok:true});
}));
module.exports=router;
