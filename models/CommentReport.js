const mongoose=require('mongoose');
const schema=new mongoose.Schema({
 type:{type:String,enum:['news','confession'],required:true},
 commentId:{type:mongoose.Schema.Types.ObjectId,required:true},
 subjectUserId:{type:mongoose.Schema.Types.ObjectId,select:false},
 commentSnapshot:{type:String,maxlength:1000,select:false},
 commentCreatedAt:{type:Date,select:false},
 // Legacy unique-index slot: old reports use account IDs; guest reports use their own report ID, never an account ID.
 reporterId:{type:mongoose.Schema.Types.ObjectId,required:true,select:false},
 reason:{type:String,required:true,trim:true,maxlength:500},
 // Legacy reports may lack a name; all new public submissions require one.
 reporterName:{type:String,trim:true,maxlength:120,select:false},
 contactKind:{type:String,enum:['name','email','phone'],default:undefined},
 contactValue:{type:String,trim:true,maxlength:200,select:false},
 status:{type:String,enum:['open','resolved','dismissed','new','in_progress','answered','closed'],default:'new'},
 priority:{type:String,enum:['normal','high','urgent'],default:'normal'},
 read:{type:Boolean,default:false},
 trashedAt:{type:Date,default:null},
 purgeAt:{type:Date},
 expiresAt:{type:Date,required:true}
},{timestamps:true});
schema.index({type:1,commentId:1,reporterId:1},{unique:true});
schema.index({status:1,createdAt:-1});
schema.index({trashedAt:1,createdAt:-1});
schema.index({expiresAt:1},{expireAfterSeconds:0});
module.exports=mongoose.model('CommentReport',schema);
