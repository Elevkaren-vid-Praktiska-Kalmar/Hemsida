const router=require('express').Router();
const rateLimit=require('express-rate-limit');
const Confession=require('../models/Confession');
const {h}=require('../utils');
const {monthKey,validMonth,textInput,serialize}=require('../utils/confessions');
router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
const published=()=>({status:'published',publishedAt:{$lte:new Date()}});
router.get('/',h(async(req,res)=>{
 const currentMonth=monthKey(),month=req.query.month||currentMonth;
 if(!validMonth(month))return res.status(400).json({error:'Ogiltig månad.'});
 const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
 const filter={...published(),month};
 const [rows,total,months]=await Promise.all([Confession.find(filter).sort({publishedAt:-1,_id:-1}).skip((page-1)*20).limit(20).lean(),Confession.countDocuments(filter),Confession.distinct('month',published())]);
 res.json({items:rows.map(r=>serialize(r)),month,currentMonth,months:[...new Set([currentMonth,...months.filter(validMonth)])].sort().reverse(),total,page,pages:Math.max(1,Math.ceil(total/20))});
}));
const limiter=rateLimit({windowMs:15*60000,limit:5,standardHeaders:true,legacyHeaders:false,message:{error:'För många inskickade texter. Försök igen om en stund.'}});
router.post('/',limiter,h(async(req,res)=>{
 if(!req.is('application/json')||req.get('sec-fetch-site')==='cross-site')return res.status(400).json({error:'Ogiltig begäran.'});
 const body=textInput(req.body?.body);
 if(!body||req.body?.confirmed!==true)return res.status(400).json({error:'Skriv 5–1000 tecken och bekräfta reglerna.'});
 if(req.body.website)return res.status(400).json({error:'Något gick fel.'});
 await Confession.create({body,status:'pending'});
 res.status(201).json({ok:true});
}));
router.use(require('./confession-comments'));
module.exports=router;
