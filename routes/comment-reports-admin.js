const router=require('express').Router();
const {requirePermission,hasPermission}=require('../middleware/auth');
const {h}=require('../utils');
const Report=require('../models/CommentReport'),News=require('../models/Comment'),Reply=require('../models/ConfessionComment'),User=require('../models/User');
const {avatarUrl}=require('../utils/accounts');
const {canDisciplineAccount}=require('../utils/account-moderation');
const {validId}=require('../utils/confession-comments');
const {statuses,priorities,activeReports,trashReports,retention,reportTrashDates,normalizedStatus,statusFilter}=require('../utils/report-inbox');
const missing=res=>res.status(404).json({error:'Rapporten hittades inte.'});
router.use(requirePermission('reports'));
router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Otillåten begäran.'});next();});
router.get('/',h(async(req,res)=>{
 const trash=req.query.folder==='trash',page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
 const filter=trash?trashReports():activeReports();
 if(statuses.includes(req.query.status))filter.status=statusFilter(req.query.status);
 if(priorities.includes(req.query.priority))filter.priority=req.query.priority==='normal'?{$in:['normal',null]}:req.query.priority;
 const [rows,total,inboxCount,trashCount]=await Promise.all([Report.find(filter).select('+reporterName +contactValue +subjectUserId +commentSnapshot +commentCreatedAt').sort(trash?{purgeAt:1,_id:1}:{createdAt:-1,_id:-1}).skip((page-1)*50).limit(50).lean(),Report.countDocuments(filter),Report.countDocuments(activeReports()),Report.countDocuments(trashReports())]);
 const [news,replies]=await Promise.all([News.find({_id:{$in:rows.filter(r=>r.type==='news').map(r=>r.commentId)}}).select('body hidden userId createdAt +moderationCaseId').lean(),Reply.find({_id:{$in:rows.filter(r=>r.type==='confession').map(r=>r.commentId)}}).select('body hidden userId createdAt +moderationCaseId').lean()]);
 const comments=new Map([...news.map(c=>['news:'+c._id,c]),...replies.map(c=>['confession:'+c._id,c])]);
 const canDiscipline=hasPermission(req.user,'moderation');
 const people=await User.find({_id:{$in:rows.map(r=>comments.get(r.type+':'+r.commentId)?.userId||r.subjectUserId).filter(Boolean)}}).select('name schoolClass email role permissions selfRegistered avatarKey moderationState').lean();
 const authors=new Map(people.map(u=>[String(u._id),{name:u.name,schoolClass:u.schoolClass,avatarUrl:avatarUrl(u)}]));
 const byId=new Map(people.filter(u=>canDiscipline&&canDisciplineAccount(req.user,u)).map(u=>[String(u._id),{id:String(u._id),name:u.name,schoolClass:u.schoolClass,email:u.email,avatarUrl:avatarUrl(u),state:u.moderationState||{}}]));
 const items=rows.map(r=>{const c=comments.get(r.type+':'+r.commentId);return {id:String(r._id),type:r.type,commentId:String(r.commentId),reason:r.reason,status:normalizedStatus(r.status),priority:r.priority||'normal',read:r.read===true,reporterName:r.reporterName||(r.contactKind==='name'?r.contactValue:'')||'',contactKind:r.contactKind||null,contactValue:r.contactValue||'',createdAt:r.createdAt,trashedAt:r.trashedAt,purgeAt:r.purgeAt,expiresAt:r.expiresAt,author:authors.get(String(c?.userId||r.subjectUserId))||null,commentCreatedAt:c?.createdAt||r.commentCreatedAt||null,subject:byId.get(String(c?.userId||r.subjectUserId))||null,hasSubject:!!(c?.userId||r.subjectUserId),comment:c?{body:c.body,hidden:c.hidden,decisionRemoval:!!c.moderationCaseId}:r.commentSnapshot?{body:r.commentSnapshot,hidden:true,removed:true}:null};});
 res.json({items,total,page,pages:Math.max(1,Math.ceil(total/50)),inboxCount,trashCount,canModerate:hasPermission(req.user,'comments'),canDiscipline});
}));
router.patch('/:id',h(async(req,res)=>{
 if(!validId(req.params.id)||!req.is('application/json'))return res.status(400).json({error:'Ogiltig åtgärd.'});
 const body=req.body||{},update={};
 if(typeof body.read==='boolean')update.read=body.read;
 if(statuses.includes(body.status))update.status=body.status;
 if(priorities.includes(body.priority))update.priority=body.priority;
 if(body.action==='resolve'||body.action==='dismiss')update.status='closed';
 if(body.action==='hide'){
  if(!hasPermission(req.user,'comments'))return res.status(403).json({error:'Kommentarbehörighet krävs för att dölja en kommentar.'});
  const row=await Report.findOne({_id:req.params.id,...activeReports()}).lean();
  if(!row)return missing(res);
  await (row.type==='news'?News:Reply).updateOne({_id:row.commentId},{$set:{hidden:true}});
  update.status='closed';update.read=true;
 }
 if(!Object.keys(update).length)return res.status(400).json({error:'Ogiltig åtgärd.'});
 const row=await Report.findOneAndUpdate({_id:req.params.id,...activeReports()},{$set:update},{new:true,runValidators:true});
 if(!row)return missing(res);res.json({ok:true});
}));
router.delete('/:id',h(async(req,res)=>{
 if(!validId(req.params.id))return missing(res);
 await Report.init();
 const row=await Report.findOneAndUpdate({_id:req.params.id,...activeReports()},{$set:reportTrashDates()},{new:true});
 if(!row)return missing(res);res.json({ok:true,purgeAt:row.purgeAt});
}));
router.post('/:id/restore',h(async(req,res)=>{
 if(!validId(req.params.id))return missing(res);
 const row=await Report.findOneAndUpdate({_id:req.params.id,...trashReports()},{$set:{trashedAt:null,expiresAt:retention()},$unset:{purgeAt:1}},{new:true});
 if(!row)return missing(res);res.json({ok:true});
}));
module.exports=router;
