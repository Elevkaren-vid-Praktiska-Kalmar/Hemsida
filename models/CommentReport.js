const mongoose=require('mongoose');
const schema=new mongoose.Schema({
 type:{type:String,enum:['news','confession'],required:true},
 commentId:{type:mongoose.Schema.Types.ObjectId,required:true},
 reporterId:{type:mongoose.Schema.Types.ObjectId,required:true,select:false},
 reason:{type:String,required:true,trim:true,maxlength:500},
 status:{type:String,enum:['open','resolved','dismissed'],default:'open'},
 expiresAt:{type:Date,required:true}
},{timestamps:true});
schema.index({type:1,commentId:1,reporterId:1},{unique:true});
schema.index({status:1,createdAt:-1});
schema.index({expiresAt:1},{expireAfterSeconds:0});
module.exports=mongoose.model('CommentReport',schema);
