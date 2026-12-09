const mongoose=require('mongoose');
// Intentionally no userId, email, class, IP, cookie ID or user agent.
const schema=new mongoose.Schema({
 reactionVotes:{type:Map,of:String,select:false,default:undefined},
 body:{type:String,required:true,trim:true,maxlength:1000},
 status:{type:String,enum:['pending','published'],default:'pending',required:true},
 publishedAt:{type:Date,default:null},
 month:{type:String,default:null,match:/^\d{4}-(0[1-9]|1[0-2])$/},
},{timestamps:true});
schema.index({status:1,createdAt:-1});
schema.index({status:1,month:1,publishedAt:-1,_id:-1});
module.exports=mongoose.model('Confession',schema);
