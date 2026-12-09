const router=require('express').Router();
const {requirePermission,hasPermission}=require('../middleware/auth');
const {h}=require('../utils');
const Report=require('../models/CommentReport'),News=require('../models/Comment'),Reply=require('../models/ConfessionComment');
const {validId}=require('../utils/confession-comments');
router.use(requirePermission('reports'));
router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Otillåten begäran.'});next();});
router.get('/',h(async(req,res)=>{
 const status=['open','resolved','dismissed'].includes(req.query.status)?req.query.status:'open';
 const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1)),filter={status};
 const [rows,total]=await Promise.all([Report.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*30).limit(30).lean(),Report.countDocuments(filter)]);
 const items=await Promise.all(rows.map(async r=>{const c=await (r.type==='news'?News:Reply).findById(r.commentId).select('body hidden').lean();return {id:String(r._id),type:r.type,commentId:String(r.commentId),reason:r.reason,status:r.status,createdAt:r.createdAt,comment:c?{body:c.body,hidden:c.hidden}:null};}));
 res.json({items,total,page,pages:Math.max(1,Math.ceil(total/30)),canModerate:hasPermission(req.user,'comments')});
}));
router.patch('/:id',h(async(req,res)=>{
 const action=req.body?.action;if(!validId(req.params.id)||!req.is('application/json')||!['resolve','dismiss','hide'].includes(action))return res.status(400).json({error:'Ogiltig åtgärd.'});
 if(action==='hide'&&!hasPermission(req.user,'comments'))return res.status(403).json({error:'Kommentarbehörighet krävs för att dölja en kommentar.'});
 const row=await Report.findOne({_id:req.params.id,status:'open'});if(!row)return res.status(404).json({error:'Rapporten är redan behandlad eller borttagen.'});
 if(action==='hide')await (row.type==='news'?News:Reply).updateOne({_id:row.commentId},{$set:{hidden:true}});
 await Report.updateOne({_id:row._id,status:'open'},{$set:{status:action==='dismiss'?'dismissed':'resolved'}});
 res.json({ok:true});
}));
module.exports=router;
