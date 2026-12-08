const router=require('express').Router();
const GalleryItem=require('../models/GalleryItem');
const {h}=require('../utils');
const {serializeGallery}=require('../utils/gallery');
const published=()=>({status:'published',publishedAt:{$lte:new Date()}});
router.get('/',h(async(req,res)=>{const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1)),filter=published();const [rows,total]=await Promise.all([GalleryItem.find(filter).sort({publishedAt:-1,_id:-1}).skip((page-1)*12).limit(12).lean(),GalleryItem.countDocuments(filter)]);res.set('Cache-Control','no-store');res.json({items:rows.map(r=>serializeGallery(r)),page,pages:Math.max(1,Math.ceil(total/12)),total});}));
router.get('/:id/image',h(async(req,res)=>{const row=await GalleryItem.findOne({_id:req.params.id,...published()}).select('+image');if(!row)return res.status(404).end();res.set({'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.send(row.image);}));
module.exports=router;
