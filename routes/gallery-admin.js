const router=require('express').Router();
const GalleryItem=require('../models/GalleryItem');
const {requirePermission}=require('../middleware/auth');
const {h}=require('../utils');
const {galleryInput,serializeGallery}=require('../utils/gallery');
const missing=res=>res.status(404).json({error:'Bilden hittades inte.'});
router.use(requirePermission('gallery'));
router.use((req,res,next)=>{res.set('Cache-Control','no-store');if(!['GET','HEAD'].includes(req.method)&&req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Otillåten begäran.'});next();});
router.get('/',h(async(req,res)=>{
 const page=Math.max(1,Math.min(1000,parseInt(req.query.page,10)||1));
 const filter=['draft','published'].includes(req.query.status)?{status:req.query.status}:{};
 const [rows,total]=await Promise.all([GalleryItem.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*24).limit(24).lean(),GalleryItem.countDocuments(filter)]);
 res.json({items:rows.map(r=>serializeGallery(r,true)),page,pages:Math.max(1,Math.ceil(total/24)),total});
}));
router.get('/:id/image',h(async(req,res)=>{const row=await GalleryItem.findById(req.params.id).select('+image');if(!row)return missing(res);res.set({'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff'});res.send(row.image);}));
router.post('/',h(async(req,res)=>{if(!req.is('application/json'))return res.status(400).json({error:'Ogiltig begäran.'});const data=galleryInput(req.body,true);if(!data)return res.status(400).json({error:'Ange titel, bildbeskrivning, giltig bild och bekräfta publiceringsrätten.'});if(data.status==='published')data.publishedAt=new Date();const row=await GalleryItem.create(data);res.status(201).json(serializeGallery(row,true));}));
router.put('/:id',h(async(req,res)=>{if(!req.is('application/json'))return res.status(400).json({error:'Ogiltig begäran.'});const data=galleryInput(req.body);if(!data)return res.status(400).json({error:'Kontrollera titel, bildbeskrivning och publiceringsrätt.'});const row=await GalleryItem.findById(req.params.id);if(!row)return missing(res);if(data.status==='published'&&row.status!=='published')data.publishedAt=new Date();if(data.status==='draft')data.publishedAt=null;const updated=await GalleryItem.findByIdAndUpdate(row._id,{$set:data},{new:true,runValidators:true});if(!updated)return missing(res);res.json(serializeGallery(updated,true));}));
router.delete('/:id',h(async(req,res)=>{const row=await GalleryItem.findByIdAndDelete(req.params.id);if(!row)return missing(res);res.json({ok:true});}));
module.exports=router;
