const {decodeAvatar}=require('./profile-image');
const {str}=require('../utils');
function galleryInput(body={},creating=false){
 if(!body||typeof body.title!=='string'||typeof body.description!=='string'||typeof body.alt!=='string'||!['draft','published'].includes(body.status))return null;
 const title=str(body.title,120),description=str(body.description,1500),alt=str(body.alt,200);
 if(!title||!alt)return null;
 const data={title,description,alt,status:body.status};
 if(body.status==='published'&&body.confirmRights!==true)return null;
 if(creating||body.image!==undefined){const image=decodeAvatar(body.image,{maxBytes:600000,maxDimension:1600});if(!image)return null;data.image=image;}
 return data;
}
function serializeGallery(row,admin=false){const id=String(row._id);return {id,title:row.title,description:row.description,alt:row.alt,status:row.status,publishedAt:row.publishedAt,imageUrl:(admin?'/api/admin/gallery/':'/api/gallery/')+id+'/image'};}
module.exports={galleryInput,serializeGallery};
