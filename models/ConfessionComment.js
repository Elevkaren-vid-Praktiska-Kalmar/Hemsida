const mongoose=require('mongoose');
const schema=new mongoose.Schema({
 confessionId:{type:mongoose.Schema.Types.ObjectId,required:true},
 userId:{type:mongoose.Schema.Types.ObjectId,required:true,index:true},
 moderationCaseId:{type:String,select:false,default:undefined},
  reactionVotes:{type:Map,of:String,select:false,default:undefined},
 body:{type:String,required:true,trim:true,maxlength:1000},
 hidden:{type:Boolean,default:false}
},{timestamps:true});
schema.index({confessionId:1,userId:1},{unique:true});
schema.index({confessionId:1,hidden:1,createdAt:-1,_id:-1});
module.exports=mongoose.model('ConfessionComment',schema);
