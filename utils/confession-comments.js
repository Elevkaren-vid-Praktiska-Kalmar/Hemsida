const User=require('../models/User');
const {avatarUrl}=require('./accounts');
const validId=id=>typeof id==='string'&&/^[a-f0-9]{24}$/i.test(id);
const cleanBody=body=>typeof body==='string'&&body.trim().length>0&&body.trim().length<=1000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body)?body.trim():null;
async function serializeComments(rows,account,admin=false){
 const authors=await User.find({_id:{$in:rows.map(c=>c.userId)}}).select('name schoolClass avatarKey').lean();
 const people=new Map(authors.map(a=>[String(a._id),a]));
 return rows.filter(c=>admin||people.has(String(c.userId))).map(c=>{
  const a=people.get(String(c.userId));
  return {id:String(c._id),body:c.body,likes:Number(c.likes)||0,createdAt:c.createdAt,hidden:c.hidden===true,own:!!account&&String(account._id)===String(c.userId),author:{name:a?.name||'Borttaget konto',schoolClass:a?.schoolClass||'',avatarUrl:avatarUrl(a)}};
 });
}
module.exports={validId,cleanBody,serializeComments};
