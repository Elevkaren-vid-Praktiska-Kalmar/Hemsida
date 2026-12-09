const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  postId:{type:mongoose.Schema.Types.ObjectId,required:true,index:true},
  userId:{type:mongoose.Schema.Types.ObjectId,required:true,index:true},
  moderationCaseId:{type:String,select:false,default:undefined},
  reactionVotes:{type:Map,of:String,select:false,default:undefined},
  body:{type:String,required:true,trim:true,maxlength:1000},
  hidden:{type:Boolean,default:false},
},{timestamps:true});
schema.index({postId:1,createdAt:-1});
module.exports=mongoose.model('Comment',schema);
